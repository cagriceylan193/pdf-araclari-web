// Makale Getir'in ağ kısmı. Yalnız bu dosya dışarıya istek yapar ve yalnız DOI ya da arXiv numarası gönderir:
// çerez, sayfa adresi (referrer) ve kullanıcı bilgisi gitmez. İzinli kökenler index.html'deki CSP'de tek tek yazılıdır.
import {
  crossrefKunye, openalexKunye, dataciteKunye, arxivBul, disSurumler, arxivPdf, kimlikCoz,
} from './makale-oku.js';

export const EN_BUYUK = 100 * 1048576; // iPad belleği için indirme sınırı

export class MakaleHatasi extends Error {
  /** tur: yok | cevrimdisi | zaman | sinir | ag | bicim | eksik | buyuk | iptal */
  constructor(tur, mesaj) { super(mesaj); this.tur = tur; }
}
const MESAJ = {
  cevrimdisi: 'İnternet bağlantısı yok. Bağlanınca yeniden deneyin.', zaman: 'Yanıt gelmedi. Biraz sonra yeniden deneyin.',
  sinir: 'Kaynak şu an çok yoğun. Biraz sonra yeniden deneyin.', ag: 'Kaynağa ulaşılamadı.', bicim: 'Kaynaktan bozuk yanıt geldi.', yok: 'Kayıt bulunamadı.', eksik: 'PDF eksik indi. Yeniden deneyin.', iptal: 'İptal edildi.',
};
const hata = (tur) => new MakaleHatasi(tur, MESAJ[tur]);

const bekle = (ms, sinyal) => new Promise((coz, ret) => {
  const dur = () => { clearTimeout(z); ret(hata('iptal')); };
  const z = setTimeout(() => { sinyal?.removeEventListener('abort', dur); coz(); }, ms);
  if (sinyal?.aborted) dur();
  else sinyal?.addEventListener('abort', dur, { once: true });
});

/** İptal ve zaman aşımını birleştirir. yenile(): süreyi baştan başlatır (indirmede veri geldikçe). */
function sureli(sinyal, ms) {
  const c = new AbortController();
  let z;
  let doldu = false;
  const yenile = () => { clearTimeout(z); z = setTimeout(() => { doldu = true; c.abort(); }, ms); };
  const dur = () => c.abort();
  if (sinyal?.aborted) dur();
  sinyal?.addEventListener('abort', dur, { once: true });
  yenile();
  return { sinyal: c.signal, yenile, kes: dur, bitir: () => { clearTimeout(z); sinyal?.removeEventListener('abort', dur); }, tur: () => (doldu ? 'zaman' : sinyal?.aborted ? 'iptal' : navigator.onLine === false ? 'cevrimdisi' : 'ag') };
}
const AYAR = { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'follow' };

/** 429, 5xx ve ağ hatasında en çok tekrar kez daha dener. (Sınırlanan yanıtta CORS başlığı olmayabilir; tarayıcı bunu ağ hatası sayar.) */
async function json(url, { sinyal, sure = 15000, tekrar = 2 }) {
  for (let i = 0; ; i += 1) {
    if (navigator.onLine === false) throw hata('cevrimdisi');
    const s = sureli(sinyal, sure);
    let tur;
    let ara = 800 * 3 ** i;
    try {
      const y = await fetch(url, { ...AYAR, signal: s.sinyal, headers: { Accept: 'application/json' } });
      if (y.ok) {
        const v = await y.text();
        try { return JSON.parse(v); } catch { throw hata('bicim'); }
      }
      if (y.status === 404 || y.status === 410) throw hata('yok');
      if (y.status !== 429 && y.status < 500) throw hata('ag');
      tur = 'sinir';
      const r = Number(y.headers.get('retry-after'));
      if (r > 0) ara = Math.min(r * 1000, 8000);
    } catch (e) {
      if (e instanceof MakaleHatasi) throw e;
      tur = s.tur();
      if (tur !== 'ag') throw hata(tur);
    } finally { s.bitir(); }
    if (i >= tekrar) throw hata(tur);
    await bekle(ara, sinyal);
  }
}

const kod = encodeURIComponent;
const crossref = (doi, o) => json(`https://api.crossref.org/works/${kod(doi)}`, o).then((v) => crossrefKunye(v?.message));
const openalex = (doi, o) => json(`https://api.openalex.org/works/doi:${kod(doi)}?select=doi,title,publication_year,authorships,primary_location,locations,biblio,is_retracted`, o);
const datacite = (doi, o) => json(`https://api.datacite.org/dois/${kod(doi)}`, o).then((v) => dataciteKunye(v?.data?.attributes));

/** Dergi makalesinin arXiv sürümü: iki kaynağa birden sorulur, ilk bulan yeter. → { no, denetlendi } */
async function arxivAra(doi, sinyal) {
  const c = new AbortController();
  const dur = () => c.abort();
  if (sinyal?.aborted) dur();
  sinyal?.addEventListener('abort', dur, { once: true });
  const o = { sinyal: c.signal, sure: 25000, tekrar: 1 };
  const bul = (s) => (typeof s === 'string' && kimlikCoz(s)?.tur === 'arxiv' ? kimlikCoz(s).deger : '');
  const sorgular = [
    json(`https://api.semanticscholar.org/graph/v1/paper/DOI:${kod(doi)}?fields=externalIds`, o).then((v) => bul(v?.externalIds?.ArXiv)),
    json(`https://api.datacite.org/dois?client-id=arxiv.content&page[size]=1&query=${kod(`relatedIdentifiers.relatedIdentifier:"${doi.replace(/["\\]/g, '')}"`)}`, o)
      .then((v) => {
        const a = v?.data?.[0]?.attributes;
        return dataciteKunye(a)?.dergiDoi.toLowerCase() === doi.toLowerCase() ? bul(a.doi) : ''; // benzer DOI'nin arXiv kaydı alınmaz
      }),
  ];
  try {
    const no = await Promise.any(sorgular.map((p) => p.then((x) => { if (!x) throw hata('yok'); return x; })));
    return { no, denetlendi: true };
  } catch (e) {
    if (sinyal?.aborted) throw hata('iptal');
    // Birinin “yok” demesi yetmez: DataCite yalnız dergi DOI'si bildirilmiş arXiv kayıtlarını bilir
    return { no: '', denetlendi: e.errors?.length === sorgular.length && e.errors.every((x) => x.tur === 'yok') };
  } finally {
    c.abort();
    sinyal?.removeEventListener('abort', dur);
  }
}

const BOS = (doi) => ({ doi, baslik: '', yazarlar: [], dergi: '', dergiKisa: '', yil: null, cilt: '', sayi: '', sayfa: '', yayinci: '', tur: 'misc' });
const bekleHepsi = async (...l) => (await Promise.allSettled(l)).map((r) => (r.status === 'fulfilled' ? { v: r.value } : { e: r.reason }));

/**
 * → { kunye, arxiv, dis: [sürüm], geriCekildi, durum: 'tamam' | 'araniyor', eksik }
 * eksik: OpenAlex yanıt vermedi, açık sürüm bilinmiyor ('hepsi') ya da arXiv kaynaklarından biri yanıt vermedi ('arxiv').
 * guncelle: arXiv araması sürerken ilk sonuç.
 */
export async function makaleBul(oge, { sinyal, guncelle } = {}) {
  const o = { sinyal };
  if (oge.tur === 'arxiv') {
    const doi = `10.48550/arXiv.${oge.deger.replace(/v\d+$/, '')}`;
    const [d, a] = await bekleHepsi(datacite(doi, o), openalex(doi, o));
    if (sinyal?.aborted) throw hata('iptal');
    if (d.e?.tur === 'cevrimdisi') throw d.e;
    if (d.e?.tur === 'yok' && a.e) throw d.e;
    const k = d.v?.baslik ? d.v : openalexKunye(a.v);
    return { kunye: { ...BOS(doi), ...k, doi, dergi: 'arXiv' }, dergiDoi: d.v?.dergiDoi || '', arxiv: oge.deger, dis: [], geriCekildi: a.v?.is_retracted === true, durum: 'tamam', eksik: k?.baslik ? '' : 'kunye' };
  }
  const doi = oge.deger;
  const [c, a] = await bekleHepsi(crossref(doi, o).catch((e) => { if (e.tur === 'yok') return datacite(doi, o); throw e; }), openalex(doi, o));
  if (sinyal?.aborted) throw hata('iptal');
  const kunye = c.v?.baslik ? c.v : openalexKunye(a.v)?.baslik ? openalexKunye(a.v) : null;
  if (!kunye) throw [c.e, a.e].find((e) => e && e.tur !== 'yok') || hata('yok');
  const m = { kunye: { ...BOS(doi), ...kunye, doi: kunye.doi || doi }, dergiDoi: '', arxiv: arxivBul(a.v), dis: disSurumler(a.v), geriCekildi: a.v?.is_retracted === true, durum: 'tamam', eksik: '' };
  if (m.arxiv) return m;
  const oaYok = !!a.e && a.e.tur !== 'yok';
  guncelle?.({ ...m, durum: 'araniyor', eksik: oaYok ? 'hepsi' : 'arxiv' });
  const { no, denetlendi } = await arxivAra(doi, sinyal);
  return { ...m, arxiv: no, eksik: no ? '' : oaYok ? 'hepsi' : denetlendi ? '' : 'arxiv' };
}

/** arXiv PDF'ini indirir → Blob. ilerleme(alınan, toplam|0) */
export async function pdfIndir(no, { sinyal, ilerleme } = {}) {
  if (navigator.onLine === false) throw hata('cevrimdisi');
  const buyuk = () => new MakaleHatasi('buyuk', `Dosya çok büyük (en çok ${EN_BUYUK / 1048576} MB iner). Tarayıcıda açıp kaydedin.`);
  const s = sureli(sinyal, 30000);
  try {
    const y = await fetch(arxivPdf(no), { ...AYAR, signal: s.sinyal });
    if (y.status === 429 || y.status >= 500) throw hata('sinir');
    if (!y.ok) throw hata(y.status === 404 ? 'yok' : 'ag');
    const toplam = Number(y.headers.get('content-length')) || 0;
    if (toplam > EN_BUYUK) throw buyuk();
    const parca = [];
    let alinan = 0;
    const oku = y.body.getReader();
    for (;;) {
      const { done, value } = await oku.read();
      if (done) break;
      s.yenile();
      alinan += value.length;
      if (alinan > EN_BUYUK) throw buyuk();
      parca.push(value);
      ilerleme?.(alinan, toplam);
    }
    const b = new Blob(parca, { type: 'application/pdf' });
    const bas = new TextDecoder('latin1').decode(await b.slice(0, 1024).arrayBuffer());
    if (!bas.includes('%PDF-')) throw new MakaleHatasi('bicim', 'Gelen dosya PDF değil.');
    // Yarım dosya: sonu yok ya da bildirilen boydan kısa. Sıkıştırılmış yanıtta boy karşılaştırılamaz;
    // sıkıştırma başlığı CORS'ta gizli olabildiği için sonu yerinde olan dosyada küçük fark sayılmaz.
    const son = new TextDecoder('latin1').decode(await b.slice(-4096).arrayBuffer());
    const sikisik = !/^(identity)?$/i.test(y.headers.get('content-encoding') || '');
    if (!son.includes('%%EOF') || (!sikisik && alinan < toplam - 1024 - toplam / 1000)) throw hata('eksik');
    return b;
  } catch (e) {
    throw e instanceof MakaleHatasi ? e : hata(s.tur()); // finally'deki kesme bundan sonra
  } finally { s.bitir(); s.kes(); }
}
