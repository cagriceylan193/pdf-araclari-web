// Makale Getir'in ağ kullanmayan kısmı: DOI ayıklama, künye, sürüm seçimi, dosya adı, BibTeX.

const DOI = /^10\.\d{4,9}\/\S+$/;
const ARXIV = /^(\d{2}(?:0[1-9]|1[0-2])\.\d{4,5}|[a-z][a-z-]+(?:\.[a-z]{2})?\/\d{7})(v\d+)?$/i;
const YENI = String.raw`https?:\/\/|doi:|arxiv:|10\.\d{4,9}\/|\d{4}\.\d{4,5}(?:v\d+)?(?:[,;]|$)`;
const say = (s, k) => s.split(k).length - 1;

/** Sondaki noktalama ve dengesiz parantez: “(bkz. 10.1/x).” → 10.1/x */
function uclariAt(s) {
  let t = s.replace(/^[\s"'“”‘’«»(<[{]+/, '');
  for (;;) {
    const k = t.at(-1);
    if (!k) return t;
    const cift = { ')': '(', ']': '[', '}': '{', '>': '<' }[k];
    if (/[.,;:!?'"“”‘’«»…]/.test(k) || (cift && say(t, k) > say(t, cift))) t = t.slice(0, -1);
    else return t;
  }
}
const coz = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

const arxivOgesi = (s) => {
  const m = ARXIV.exec(s);
  if (!m) return null;
  const no = m[1].toLowerCase();
  return { tur: 'arxiv', deger: no + (m[2] || '').toLowerCase(), anahtar: `arxiv:${no}` };
};
/** Tek parça → { tur: 'doi'|'arxiv', deger, anahtar } ya da null */
export function kimlikCoz(ham) {
  let s = uclariAt(ham).replace(/^(?:doi|arxiv)\s*[:=]\s*/i, '');
  const url = /^(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})\/(.+)$/i.exec(s);
  if (url && !DOI.test(s)) {
    const [, kok, yol] = url;
    const sade = coz(yol.replace(/[?#].*$/, ''));
    if (/(^|\.)arxiv\.org$/i.test(kok)) return arxivOgesi(sade.replace(/^(?:abs|pdf|html|format|ps)\//i, '').replace(/\.pdf$/i, '').replace(/\/$/, ''));
    const m = /10\.\d{4,9}\/\S+/.exec(sade);
    if (!m) return null;
    s = /(^|\.)doi\.org$/i.test(kok) ? m[0] : m[0].replace(/\/(?:full|fulltext|abstract|pdf|epdf|meta|html)$|\.pdf$/i, '');
    s = uclariAt(s);
  }
  if (!DOI.test(s)) return arxivOgesi(s);
  const a = /^10\.48550\/arxiv\.(.+)$/i.exec(s);
  if (a) return arxivOgesi(a[1]);
  return { tur: 'doi', deger: s, anahtar: `doi:${s.toLowerCase()}` };
}

/** Yapıştırılan metin → { ogeler, gecersiz: [yazı], yinelenen: sayı } */
export function ayristir(metin) {
  const ogeler = new Map();
  const gecersiz = [];
  let yinelenen = 0;
  const parcalar = metin.normalize('NFC').replace(/[\u200b-\u200d\ufeff\u00ad]/g, '').split(/\s+/)
    .flatMap((p) => p.split(new RegExp(`[,;]+(?=${YENI})`, 'i')));
  for (const p of parcalar) {
    const s = uclariAt(p);
    // “doi:” ile numara arasında boşluk; “arXiv:1602.03837 [gr-qc]”
    if (!s || /^(?:doi|arxiv)[:=]?$/i.test(s) || /^\[[a-z-]+(?:\.[a-z-]+)?\][.,;]?$/i.test(p)) continue;
    const o = kimlikCoz(s);
    if (!o) gecersiz.push(s);
    else if (ogeler.has(o.anahtar)) yinelenen += 1;
    else ogeler.set(o.anahtar, o);
  }
  return { ogeler: [...ogeler.values()], gecersiz, yinelenen };
}

// ---------------------------------------------------------------------------
// Künye
// ---------------------------------------------------------------------------
const VARLIK = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Başlıktaki HTML/MathML işaretlerini atar. Sonuç yine de yalnız textContent ile yazılır. */
export function duzYazi(s) {
  if (typeof s !== 'string') return '';
  return s
    .replace(/<((?:\w+:)?annotation(?:-xml)?)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?[a-z][\w:-]*(?:\s[^<>]*)?\/?>/gi, '')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (h, d, x, a) => {
      if (a) return VARLIK[a.toLowerCase()] ?? h;
      const k = d ? Number(d) : parseInt(x, 16);
      return k > 31 && k < 0x110000 && (k < 0xd800 || k > 0xdfff) ? String.fromCodePoint(k) : '';
    })
    // eslint-disable-next-line no-control-regex
    .replace(/[\s\u0000-\u001f]+/g, ' ')
    .trim();
}
/** Yalnız https; başka her şey null */
export function guvenliUrl(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && !x.username && !x.password ? x.href : null;
  } catch { return null; }
}
export const doiUrl = (doi) => `https://doi.org/${encodeURIComponent(doi).replace(/%2F/gi, '/')}`;
const dizi = (x) => (Array.isArray(x) ? x : []);
const yil = (x) => (Number.isInteger(x) && x > 1000 && x < 3000 ? x : null);
const kisi = (soyad, ad) => ({ soyad: duzYazi(soyad), ad: duzYazi(ad) });
const adBol = (tam) => {
  const s = duzYazi(tam);
  if (s.includes(',')) { const [a, ...b] = s.split(','); return kisi(a, b.join(',')); }
  const p = s.split(' ');
  return p.length > 1 ? kisi(p.at(-1), p.slice(0, -1).join(' ')) : kisi(s, '');
};
const kurum = (ad) => ({ soyad: duzYazi(ad), ad: '', kurum: true });
const dolu = (l) => l.filter((y) => y.soyad);

export function crossrefKunye(m) {
  if (!m || typeof m !== 'object') return null;
  const baslik = duzYazi([dizi(m.title)[0], dizi(m.subtitle)[0]].filter(Boolean).join(': '));
  return {
    doi: typeof m.DOI === 'string' ? m.DOI : '',
    baslik,
    yazarlar: dolu(dizi(m.author).map((y) => (y?.family ? kisi(y.family, y.given) : kurum(y?.name)))),
    dergi: duzYazi(dizi(m['container-title'])[0]) || duzYazi(m.institution?.[0]?.name),
    dergiKisa: duzYazi(dizi(m['short-container-title'])[0]),
    yil: yil(m.issued?.['date-parts']?.[0]?.[0]) || yil(m.published?.['date-parts']?.[0]?.[0]),
    cilt: duzYazi(m.volume), sayi: duzYazi(m.issue), sayfa: duzYazi(m.page) || duzYazi(m['article-number']),
    yayinci: duzYazi(m.publisher),
    tur: { 'journal-article': 'article', 'proceedings-article': 'inproceedings', 'book-chapter': 'incollection', book: 'book', monograph: 'book' }[m.type] || 'misc',
  };
}
export function openalexKunye(m) {
  if (!m || typeof m !== 'object') return null;
  const b = m.biblio || {};
  return {
    doi: String(m.doi || '').replace(/^https?:\/\/doi\.org\//i, ''),
    baslik: duzYazi(m.title),
    yazarlar: dolu(dizi(m.authorships).map((y) => adBol(y?.author?.display_name))),
    dergi: duzYazi(m.primary_location?.source?.display_name), dergiKisa: '',
    yil: yil(m.publication_year),
    cilt: duzYazi(b.volume), sayi: duzYazi(b.issue), sayfa: duzYazi([b.first_page, b.last_page].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).join('-')),
    yayinci: '',
    tur: m.primary_location?.source?.type === 'journal' ? 'article' : 'misc',
  };
}
export function dataciteKunye(a) {
  if (!a || typeof a !== 'object') return null;
  const arxivMi = /^10\.48550\/arxiv\./i.test(a.doi || '');
  return {
    doi: String(a.doi || ''),
    baslik: duzYazi(dizi(a.titles)[0]?.title),
    yazarlar: dolu(dizi(a.creators).map((y) => (y?.familyName ? kisi(y.familyName, y.givenName) : y?.nameType === 'Organizational' ? kurum(y.name) : adBol(y?.name)))),
    dergi: arxivMi ? 'arXiv' : duzYazi(a.container?.title) || duzYazi(typeof a.publisher === 'string' ? a.publisher : a.publisher?.name),
    dergiKisa: '', yil: yil(a.publicationYear), cilt: '', sayi: '', sayfa: '',
    yayinci: arxivMi ? '' : duzYazi(typeof a.publisher === 'string' ? a.publisher : a.publisher?.name),
    tur: 'misc',
    // arXiv kaydının dergideki karşılığı
    dergiDoi: dizi(a.relatedIdentifiers).find((r) => r?.relatedIdentifierType === 'DOI' && r.relationType === 'IsVersionOf' && DOI.test(r.relatedIdentifier || ''))?.relatedIdentifier || '',
  };
}

// ---------------------------------------------------------------------------
// Açık sürümler
// ---------------------------------------------------------------------------
const YASAK = /(^|\.)(?:sci-?hub|scihub|libgen|library\.lol|annas-archive|z-?lib(?:rary)?|b-ok)\./i;
const SIRA = { yayin: 0, kabul: 1, on: 2 };
const SURUM = { publishedVersion: 'yayin', acceptedVersion: 'kabul', submittedVersion: 'on' };
const arxivNo = (u) => {
  const m = /^https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf)\/([^?#]+)/i.exec(u || '');
  return m ? arxivOgesi(m[1].replace(/\.pdf$/i, ''))?.deger || '' : '';
};
export const arxivPdf = (no) => `https://arxiv.org/pdf/${no}`;

/** OpenAlex kaydındaki arXiv numarası */
export const arxivBul = (oa) => dizi(oa?.locations).map((l) => arxivNo(l?.pdf_url) || arxivNo(l?.landing_page_url)).find(Boolean) || '';

/**
 * Uygulama dışında açılacak yasal açık sürümler, iyiden kötüye: [{ tur: 'yayin'|'kabul'|'on', url, yer, sayfa }]
 * sayfa: doğrudan PDF değil, tanıtım sayfası. Sürümü belirtilmemiş kayıtlar (rastgele yüklemeler) alınmaz.
 */
export function disSurumler(oa) {
  const l = [];
  for (const k of dizi(oa?.locations)) {
    const tur = SURUM[k?.version];
    if (!k?.is_oa || !tur || arxivNo(k.pdf_url) || arxivNo(k.landing_page_url)) continue;
    const pdf = guvenliUrl(k.pdf_url);
    const url = pdf || guvenliUrl(k.landing_page_url);
    if (!url || YASAK.test(new URL(url).hostname)) continue;
    l.push({ tur, url, yer: duzYazi(k.source?.display_name) || new URL(url).hostname, sayfa: !pdf });
  }
  return l.map((s, i) => [s, i]).sort(([a, i], [b, j]) => a.sayfa - b.sayfa || SIRA[a.tur] - SIRA[b.tur] || i - j).map(([s]) => s);
}

// ---------------------------------------------------------------------------
// Dosya adı ve BibTeX
// ---------------------------------------------------------------------------
const TR = { ı: 'i', İ: 'I', ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ß: 'ss', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE' };
const sadeHarf = (s) => s.replace(/[ıİøØłŁđĐßæÆœŒ]/g, (k) => TR[k]).normalize('NFD').replace(/\p{M}/gu, '');
const sozcukler = (s) => s.match(/[\p{L}\p{N}]+/gu) || [];

/** Yazar_Yıl_Kısa-Başlık.pdf; eksik parça atlanır. Harfler olduğu gibi kalır. */
export function makaleAdi(k) {
  const y = k.yazarlar[0];
  const yazar = sozcukler(y?.soyad || '').slice(0, y?.kurum ? 3 : 2).join('-').slice(0, 40);
  let baslik = '';
  for (const s of sozcukler(k.baslik).slice(0, 6)) {
    if (baslik && baslik.length + s.length > 48) break;
    baslik += (baslik ? '-' : '') + s.slice(0, 48);
  }
  return `${[yazar, k.yil, baslik].filter(Boolean).join('_') || 'makale'}.pdf`;
}

const TEX = { '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' };
const tex = (s) => s.replace(/[{}]/g, '').replace(/[\\~^&%$#_]/g, (k) => TEX[k] || `\\${k}`);
/** kullanilan: aynı listede yinelenmeyen anahtar için Set */
export function bibtex(k, arxiv = '', kullanilan = new Set()) {
  const anahtarKok = [sozcukler(sadeHarf(k.yazarlar[0]?.soyad || 'makale')).join(''), k.yil || '', sadeHarf(sozcukler(k.baslik).find((s) => s.length > 3) || '')].join('').replace(/[^A-Za-z0-9]/g, '') || 'makale';
  let anahtar = anahtarKok;
  for (let i = 0; kullanilan.has(anahtar); i += 1) anahtar = anahtarKok + (i < 26 ? String.fromCharCode(97 + i) : i);
  kullanilan.add(anahtar);
  const yazar = k.yazarlar.slice(0, 50).map((y) => (y.kurum ? `{${tex(y.soyad)}}` : [tex(y.soyad), tex(y.ad)].filter(Boolean).join(', ')));
  if (k.yazarlar.length > 50) yazar.push('others');
  const yerAlani = { article: 'journal', inproceedings: 'booktitle', incollection: 'booktitle' }[k.tur];
  const alanlar = [
    ['title', k.baslik && `{${tex(k.baslik)}}`], ['author', yazar.join(' and ')], [yerAlani, tex(k.dergi)], ['year', k.yil],
    ['volume', tex(k.cilt)], ['number', tex(k.sayi)], ['pages', tex(k.sayfa).replace(/(\d)\s*[-–]\s*(?=\w)/g, '$1--')], ['publisher', tex(k.yayinci)],
    ['doi', k.doi.replace(/[{}]/g, '')], ['eprint', arxiv.replace(/v\d+$/, '')], ['archivePrefix', arxiv && 'arXiv'],
  ].filter(([a, d]) => a && d);
  return `@${k.tur}{${anahtar},\n${alanlar.map(([a, d]) => `  ${a} = {${d}}`).join(',\n')}\n}\n`;
}
