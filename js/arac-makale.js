// Makale Getir: DOI ya da arXiv numarasından künye ve yasal açık sürüm bulur; arXiv PDF'ini uygulamada açar.
import {
  el, dugme, aracIskeleti, alan, calistir, sonucGoster, boyutYaz, bildir, hataBildir,
} from './ui.js';
import { ikon } from './ikonlar.js';
import { ayristir, makaleAdi, bibtex, doiUrl, arxivPdf } from './makale-oku.js';
import { makaleBul, pdfIndir } from './makale-ag.js';

const EN_COK = 30;
const AYNI_ANDA = 3;
const SAKLA = 150 * 1048576; // indirilen PDF'ler bellekte en çok bu kadar tutulur
const DIS_AD = { yayin: 'Yayımlanan sürüm', kabul: 'Kabul edilmiş yazar sürümü', on: 'Ön baskı', belirsiz: 'Sürümü belirtilmemiş kopya' };
const KISA_AD = { ...DIS_AD, kabul: 'Yazar sürümü' };

const bag = (href, yazi, ikonAdi = 'dis', sinif = '') => el(`a.btn${sinif ? `.${sinif}` : ''}`, { href, target: '_blank', rel: 'noopener noreferrer' }, ikon(ikonAdi), el('span.yazi', {}, yazi));

/** notAl(dosya): PDF'i Not Al bölümünde açar */
export function makaleKur({ notAl }) {
  let liste = []; // { oge, m, hata, durum: 'bekliyor'|'araniyor'|'bitti', pdf, engel, li }
  let iptal = null;
  let indiriliyor = false;

  // ---- giriş ----
  const girdi = el('textarea', {
    rows: 3, spellcheck: false, autocapitalize: 'off', autocomplete: 'off', placeholder: '10.1103/PhysRevLett.116.061102',
    onkeydown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); bul(); } },
  });
  girdi.setAttribute('autocorrect', 'off');
  const bulB = dugme('Bul', 'bul', () => bul(), 'ana');
  const iptalB = dugme('İptal', 'kapat', () => iptal?.abort());
  const durum = el('p.not.makale-durum', { role: 'status' });
  const sonuclar = el('ul.makaleler', { 'aria-label': 'Makaleler' });
  const kap = el('.alan-kap', {}, el('.makale-kap', {},
    el('section.kutu.makale-giris', {},
      alan('DOI ya da arXiv numarası', girdi, el('p.not', {}, 'Birden çok makale için araya boşluk, virgül ya da yeni satır koyun. doi.org ve arXiv bağlantıları da olur.')),
      el('.satir', {}, bulB, iptalB, durum),
      el('p.not', {}, '“Bul”a basınca yalnız bu numaralar Crossref, OpenAlex, DataCite ve Semantic Scholar’a gönderilir; PDF arXiv’den iner. Dosyalarınız ve notlarınız cihazdan çıkmaz.')),
    sonuclar));
  const bibKopya = dugme('BibTeX kopyala', 'kopya', () => kopyala(hepsiBib()));
  const bibKaydet = dugme('BibTeX kaydet', 'indir', () => {
    sonucGoster({ baslik: 'BibTeX hazır', dosyalar: [{ ad: 'makaleler.bib', veri: hepsiBib(), tur: 'text/plain' }], aciklama: `${bulunan().length} makale` });
  });
  const iskelet = aracIskeleti({
    id: 'makale', ad: 'Makale Getir', aciklama: 'DOI’den künye ve açık erişimli PDF bulun.', tur: 'tam', ust: [bibKopya, bibKaydet], alan: kap,
  });

  const bulunan = () => liste.filter((x) => x.m);
  const hepsiBib = () => { const k = new Set(); return bulunan().map((x) => bibtex(x.m.kunye, x.m.arxiv, k)).join('\n'); };
  async function kopyala(yazi) {
    try {
      await navigator.clipboard.writeText(yazi);
      bildir('BibTeX kopyalandı.', 'tamam');
    } catch { bildir('Kopyalanamadı. “BibTeX kaydet”i kullanın.', 'hata'); }
  }

  function tazele() {
    iskelet.classList.toggle('bosta', !liste.length);
    bulB.hidden = !!iptal;
    iptalB.hidden = !iptal;
    for (const b of [bibKopya, bibKaydet]) b.hidden = !bulunan().length;
  }

  // ---- arama ----
  async function bul() {
    if (iptal) return;
    const { ogeler, gecersiz, yinelenen } = ayristir(girdi.value);
    const notlar = [];
    if (gecersiz.length) notlar.push(`Tanınmayan: ${gecersiz.slice(0, 3).map((g) => `“${g.length > 40 ? `${g.slice(0, 40)}…` : g}”`).join(', ')}${gecersiz.length > 3 ? ` ve ${gecersiz.length - 3} parça daha` : ''}.`);
    if (yinelenen) notlar.push(`${yinelenen} yinelenen atlandı.`);
    if (ogeler.length > EN_COK) notlar.push(`Bir kerede en çok ${EN_COK} makale aranır; ilk ${EN_COK} alındı.`);
    girdi.setAttribute('aria-invalid', String(!ogeler.length));
    if (!ogeler.length) {
      durum.textContent = [girdi.value.trim() ? 'Geçerli bir DOI ya da arXiv numarası yok.' : 'Önce bir DOI yazın ya da yapıştırın.', ...notlar].join(' ');
      girdi.focus();
      return;
    }
    // Önceden bulunan makale (ve inen PDF'i) yeniden istenmez
    const eski = new Map(liste.filter((x) => x.m && !x.m.eksik && x.durum === 'bitti').map((x) => [x.oge.anahtar, x]));
    liste = ogeler.slice(0, EN_COK).map((oge) => eski.get(oge.anahtar) || { oge, durum: 'bekliyor', li: el('li.kutu.makale') });
    sonuclar.replaceChildren(...liste.map((x) => x.li));
    for (const x of liste) kartCiz(x);
    await ara(liste.filter((x) => x.durum === 'bekliyor'), notlar);
  }

  async function ara(isler, notlar = []) {
    if (iptal) return;
    iptal = new AbortController();
    const { signal: sinyal } = iptal;
    durum.textContent = 'Aranıyor.';
    tazele();
    const sira = [...isler];
    const isci = async () => {
      for (let x = sira.shift(); x; x = sira.shift()) {
        x.hata = null;
        x.durum = 'araniyor';
        kartCiz(x);
        try {
          x.m = await makaleBul(x.oge, { sinyal, guncelle: (m) => { x.m = m; kartCiz(x); tazele(); } });
        } catch (e) {
          if (!e.tur) console.error(e);
          if (x.m) x.m = { ...x.m, durum: 'tamam' }; // künye geldi, arXiv araması yarım kaldı (eksik doludur)
          else x.hata = e.tur ? e : { tur: 'ag', message: 'Beklenmeyen bir hata oldu.' };
        }
        x.durum = 'bitti';
        kartCiz(x);
        tazele();
      }
    };
    await Promise.all(Array.from({ length: AYNI_ANDA }, isci));
    iptal = null;
    const n = bulunan().length;
    const yok = liste.filter((x) => x.hata?.tur === 'yok').length;
    const alinamadi = liste.length - n - yok;
    const sayim = [`${n} makale bulundu`, yok && `${yok} makale bulunamadı`, alinamadi && `${alinamadi} makale sorulamadı`].filter(Boolean).join(', ');
    durum.textContent = [sinyal.aborted && 'İptal edildi.', `${sayim}.`, ...notlar].filter(Boolean).join(' ');
    for (const x of liste) if (x.hata || x.m?.eksik) kartCiz(x); // “Yeniden dene” arama bitince görünür
    tazele();
  }

  // ---- PDF ----
  async function pdfAl(x) {
    if (!x.pdf) {
      indiriliyor = true;
      try {
        x.pdf = await calistir('PDF indiriliyor', ({ sinyal, ilerleme }) => pdfIndir(x.m.arxiv, { sinyal, ilerleme: (a, t) => ilerleme(t ? Math.min(1, a / t) : 0, t ? `${boyutYaz(a)} / ${boyutYaz(t)}` : boyutYaz(a)) }));
      } catch (e) {
        if (e.tur === 'iptal') return null;
        x.engel = e.tur !== 'cevrimdisi';
        kartCiz(x);
        throw e;
      } finally { indiriliyor = false; }
      let toplam = 0; // eski indirilenler bellekten bırakılır
      for (const y of [x, ...liste.filter((z) => z !== x && z.pdf).reverse()]) { toplam += y.pdf.size; if (toplam > SAKLA && y !== x) y.pdf = null; }
    }
    // Tarih sabit: aynı makale yeniden açılınca Not Al önceki taslağı tanır
    return new File([x.pdf], makaleAdi(x.m.kunye), { type: 'application/pdf', lastModified: Date.UTC(x.m.kunye.yil || 2000, 0, 1) });
  }
  async function kaydet(x) {
    const f = await pdfAl(x);
    if (f) sonucGoster({ baslik: 'PDF indi', dosyalar: [{ ad: f.name, veri: f }] });
  }
  async function nottaAc(x) {
    const f = await pdfAl(x);
    if (!f) return;
    try { await notAl(f); } catch (e) {
      if (e.tur !== 'bozuk') throw e;
      x.pdf = null; // bozuk kopya bir daha verilmesin
      x.engel = true;
      kartCiz(x);
      bildir('İnen PDF açılamadı; dosya eksik ya da bozuk. Yeniden deneyin ya da tarayıcıda açın.', 'hata');
    }
  }

  // ---- kart (dış veri yalnız metin düğümü olarak yazılır) ----
  const yazarYaz = (l) => (l.length ? l.slice(0, 3).map((y) => [y.ad, y.soyad].filter(Boolean).join(' ')).join(', ') + (l.length > 3 ? ` ve ${l.length - 3} yazar daha` : '') : 'Yazar bilgisi yok');
  function kartCiz(x) {
    const { li, oge, m, hata } = x;
    const odak = li.contains(document.activeElement);
    const yeniden = () => dugme('Yeniden dene', 'yinele', () => ara([x]));
    if (!m) {
      li.replaceChildren(el('h2', {}, oge.deger),
        hata ? el('p.makale-not.hatali', {}, ikon('uyari', 18), hata.tur === 'yok' ? 'Bu numarayla kayıt bulunamadı. Yazımı denetleyin.' : hata.message) : el('p.soluk', {}, x.durum === 'araniyor' ? 'Aranıyor' : 'Sırada'),
        !iptal && hata && hata.tur !== 'yok' && el('.satir', {}, yeniden()) || '');
      return;
    }
    const k = m.kunye;
    const arayan = m.durum === 'araniyor';
    const [ilk, ...digerleri] = m.dis;
    const etiket = (tur, yazi) => el(`p.makale-not.${tur}`, {}, ikon(tur === 'acik' ? 'tamam' : tur === 'hatali' ? 'uyari' : 'bilgi', 18), el('span', {}, yazi));
    const icerik = [el('h2', {}, k.baslik || `arXiv:${m.arxiv}`), el('p', {}, yazarYaz(k.yazarlar)),
      el('p.soluk', {}, [k.dergi, k.cilt && `cilt ${k.cilt}`, k.yil].filter(Boolean).join(' · ') || k.doi)];
    if (m.geriCekildi) icerik.push(etiket('hatali', 'Bu makale geri çekilmiş.'));
    const dugmeler = [];
    if (m.arxiv) {
      icerik.push(etiket('acik', oge.tur === 'arxiv' ? `arXiv sürümü (${m.arxiv})${m.dergiDoi ? '. Dergide de yayımlanmış; metin farklı olabilir.' : '.'}` : `arXiv sürümü bulundu (${m.arxiv}). Dergideki metinden farklı olabilir.`));
      if (x.engel) {
        dugmeler.push(bag(arxivPdf(m.arxiv), 'arXiv PDF’ini tarayıcıda aç', 'dis', 'ana'), dugme('Yeniden dene', 'yinele', () => { x.engel = false; kartCiz(x); kaydet(x).catch(hataBildir); }));
      } else dugmeler.push(dugme('Not Al’da aç', 'kalem', () => nottaAc(x).catch(hataBildir), 'ana'), dugme('Kaydet / Paylaş', 'paylas', () => kaydet(x).catch(hataBildir)));
      if (ilk && ilk.tur !== 'belirsiz') dugmeler.push(bag(ilk.url, `${KISA_AD[ilk.tur]}${ilk.sayfa ? '' : ' (PDF)'}`));
    } else if (ilk?.tur === 'belirsiz') {
      icerik.push(etiket('kapali', `Sürümü belirtilmemiş bir açık kopya var: ${ilk.yer}. Yayımlanan metinle aynı olmayabilir.`));
      dugmeler.push(bag(ilk.url, ilk.sayfa ? 'Kopyanın sayfası' : 'Kopyayı tarayıcıda aç'));
    } else if (ilk) {
      icerik.push(etiket('acik', `${DIS_AD[ilk.tur]} açık erişimde: ${ilk.yer}.`));
      dugmeler.push(bag(ilk.url, ilk.sayfa ? 'Açık sürümün sayfası' : 'PDF’i tarayıcıda aç', 'dis', 'ana'));
      const y = digerleri.find((d) => d.yer !== ilk.yer && d.tur !== 'belirsiz');
      if (y) dugmeler.push(bag(y.url, `Diğer kaynak: ${y.yer.length > 28 ? `${y.yer.slice(0, 28)}…` : y.yer}`));
    } else if (!arayan && m.dis.atlanan) icerik.push(etiket('kapali', 'Açık kopya bildirilmiş, ama bağlantısı kullanılamıyor. Yayıncı sayfasına bakın.'));
    else if (!arayan && !m.eksik) icerik.push(etiket('kapali', 'Açık sürüm bulunamadı.'));
    if (arayan) icerik.push(etiket('kapali', 'arXiv sürümü aranıyor.'));
    if (!arayan && m.eksik === 'hepsi') icerik.push(etiket('hatali', 'Açık sürüm olup olmadığı öğrenilemedi; kaynaklar yanıt vermedi.'));
    if (!arayan && m.eksik === 'arxiv') icerik.push(etiket('hatali', 'arXiv sürümü olup olmadığı öğrenilemedi.'));
    if (m.eksik === 'kunye') icerik.push(etiket('hatali', 'Künye alınamadı; kaynaklar yanıt vermedi.'));
    if ((ilk && !m.arxiv) || x.engel) {
      icerik.push(el('p.not', {}, `${x.engel ? 'PDF uygulamaya alınamadı. Yeniden deneyin ya da tarayıcıda' : 'Bu PDF uygulamanın içine inemiyor. Tarayıcıda'} açın, Paylaş > Dosyalar’a Kaydet’i seçin, sonra Not Al bölümünde “PDF seç” ile açın.`));
    }
    if (!arayan && m.eksik && !iptal) dugmeler.push(yeniden());
    const dergi = m.dergiDoi || (oge.tur === 'doi' ? k.doi : '');
    if (dergi) dugmeler.push(bag(doiUrl(dergi), 'Yayıncı sayfası'));
    dugmeler.push(dugme('BibTeX', 'kopya', () => kopyala(bibtex(k, m.arxiv))));
    dugmeler.at(-1).setAttribute('aria-label', `BibTeX kopyala: ${k.baslik.slice(0, 60)}`);
    li.replaceChildren(...icerik, el('.satir.makale-dugme', {}, dugmeler));
    if (odak) li.querySelector('button, a')?.focus({ preventScroll: true }); // arXiv sonucu gelince klavye yeri kaybolmasın
  }

  tazele();
  return {
    kok: iskelet,
    dosyalar: () => bildir('Bu bölüm dosya açmaz. PDF’i Not Al ya da başka bir bölüme bırakın.', 'hata'),
    isVar: () => indiriliyor,
  };
}
