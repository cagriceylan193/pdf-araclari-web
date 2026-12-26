// Ortak arayüz parçaları.
import { ikon } from './ikonlar.js';
import { Iptal } from './motor.js';

/** el('button.ana', { onclick, 'aria-label': … }, 'metin', düğüm…) */
export function el(ad, ozellik = {}, ...cocuk) {
  const [tur, ...sinif] = ad.split('.');
  const e = document.createElement(tur || 'div');
  if (sinif.length) e.className = sinif.join(' ');
  for (const [k, v] of Object.entries(ozellik)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && !k.includes('-') && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...cocuk.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return e;
}

/** İkonlu düğme. Yazısı dar görünümde yalnız gözden gizlenir; ekran okuyucu yine okur. */
export function dugme(ad, ikonAdi, onclick, sinif = '') {
  return el(`button.btn${sinif ? `.${sinif.split(' ').join('.')}` : ''}`, { type: 'button', onclick }, ikonAdi && ikon(ikonAdi), el('span.yazi', {}, ad));
}
export function simgeDugme(ad, ikonAdi, onclick) {
  return el('button.btn.simge', { type: 'button', onclick, 'aria-label': ad, title: ad }, ikon(ikonAdi));
}

let sayac = 0;
export const yeniId = (on) => `${on}${(sayac += 1)}`;

export function alan(baslik, girdi, ...ek) {
  girdi.id ||= yeniId('g');
  return el('.alan-g', {}, el('label', { htmlFor: girdi.id }, baslik), girdi, ...ek);
}

/** Bölmeli seçim (radyo). secenekler: [[deger, ad]] */
export function bolmeli(ad, secenekler, deger, degisti) {
  const isim = yeniId('r');
  const kok = el('fieldset.bolmeli', { 'aria-label': ad }, secenekler.map(([d, y]) => el('label', {},
    el('input', { type: 'radio', name: isim, value: d, checked: d === deger, onchange: () => degisti(d) }), el('span', {}, y))));
  kok.ayarla = (d) => { for (const g of kok.querySelectorAll('input')) g.checked = g.value === d; };
  return kok;
}

export function anahtar(baslik, aciklama, acik, degisti) {
  const g = el('input', { type: 'checkbox', role: 'switch', checked: acik, onchange: () => degisti(g.checked) });
  return el('label.anahtar', {}, el('span', {}, el('b', {}, baslik), aciklama && el('small', {}, aciklama)), g, el('i', { 'aria-hidden': 'true' }));
}

/** Sayı alanı: boş ya da geçersizse NaN. */
export function sayiGirdi(ad, deger, onceki = {}) {
  return el('input.sayi', { type: 'text', inputMode: 'numeric', autocomplete: 'off', value: String(deger), 'aria-label': ad, ...onceki });
}
export const sayiOku = (g) => (/^\s*\d+\s*$/.test(g.value) ? Number(g.value) : NaN);

// ---------------------------------------------------------------------------
export function boyutYaz(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB`;
}
export const kok = (ad) => ad.replace(/\.[^.]{1,5}$/, '') || 'belge';
/** Dosya adında sorun çıkaran işaretleri temizler, .pdf ekler. */
export function pdfAdi(ad, yedek = 'belge') {
  // eslint-disable-next-line no-control-regex
  const t = ad.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\.pdf$/i, '').trim().replace(/^\.+/, '').slice(0, 120);
  return `${t || yedek}.pdf`;
}

export function dosyaSec(kabul, coklu) {
  return new Promise((coz) => {
    const g = el('input', { type: 'file', accept: kabul, multiple: coklu, hidden: true });
    g.addEventListener('change', () => { coz([...g.files]); g.remove(); });
    g.addEventListener('cancel', () => { coz([]); g.remove(); });
    document.body.append(g);
    g.click();
  });
}

/** Seçilen ya da bırakılan dosyalardan ilk PDF'i açar. */
export function pdfBul(dosyalar, ac) {
  const p = dosyalar.find((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  if (p) ac(p);
  else bildir('Bu bölüm yalnız PDF açar.', 'hata');
}

export function tuvaleBas(t, g) {
  t.width = g.w;
  t.height = g.h;
  t.getContext('2d').putImageData(new ImageData(g.piksel, g.w, g.h), 0, 0);
}

// ---------------------------------------------------------------------------
// Bildirim
// ---------------------------------------------------------------------------
let kutu;
let zaman;
export function bildir(mesaj, tur = 'bilgi') {
  kutu ||= document.body.appendChild(el('.bildirim', { role: 'status', 'aria-live': 'polite' }));
  clearTimeout(zaman);
  if (!mesaj) { kutu.classList.remove('acik'); return; }
  kutu.className = `bildirim acik ${tur}`;
  kutu.replaceChildren(ikon(tur === 'hata' ? 'uyari' : tur === 'tamam' ? 'tamam' : 'bilgi'), el('p', {}, mesaj), simgeDugme('Bildirimi kapat', 'kapat', () => bildir('')));
  if (tur !== 'hata') zaman = setTimeout(() => bildir(''), 6000);
}
export function hataBildir(e, on = '') {
  if (e instanceof Iptal) return;
  if (!e.tur) console.error(e);
  bildir(on + (e.tur ? e.message : 'Beklenmeyen bir hata oldu. Yeniden deneyin.'), 'hata');
}

// ---------------------------------------------------------------------------
// Pencereler (<dialog>: odak hapsi ve Esc tarayıcıdan gelir)
// ---------------------------------------------------------------------------
export function pencere(sinif, baslik, ...icerik) {
  const id = yeniId('p');
  const d = el(`dialog.pencere.${sinif}`, { 'aria-labelledby': id }, el('h2', { id }, baslik), ...icerik);
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  return d;
}

export function onay(baslik, metin, evet, tehlikeli = false) {
  return new Promise((coz) => {
    const d = pencere('onay', baslik, el('p', {}, metin), el('.dugmeler', {},
      dugme('Vazgeç', null, () => d.close()),
      dugme(evet, null, () => { d.returnValue = 'evet'; d.close('evet'); }, tehlikeli ? 'tehlike' : 'ana')));
    d.addEventListener('close', () => coz(d.returnValue === 'evet'));
    d.showModal();
  });
}

/** İşi ilerleme penceresiyle çalıştırır. is({ ilerleme, sinyal }) */
export async function calistir(baslik, is) {
  const iptal = new AbortController();
  const cubuk = el('progress', { max: 1, 'aria-label': baslik });
  const yazi = el('p.soluk', {}, 'Hazırlanıyor');
  const d = pencere('ilerleme', baslik, cubuk, yazi, el('.dugmeler', {}, dugme('İptal', null, () => iptal.abort())));
  d.addEventListener('cancel', (e) => { e.preventDefault(); iptal.abort(); });
  d.showModal();
  try {
    return await is({ sinyal: iptal.signal, ilerleme: (oran, y) => { cubuk.value = oran; if (y) yazi.textContent = y; } });
  } finally {
    d.close();
  }
}

const indir = (blob, ad) => {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: ad, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

const dokunmatik = () => navigator.maxTouchPoints > 1;

/**
 * Biten dosyaları gösterir. Paylaşım sayfası yalnız kullanıcı dokunuşuyla açılabildiği için
 * kaydetme ayrı adımdır. dosyalar: [{ ad, veri, tur (yoksa PDF) }]
 */
export function sonucGoster({ baslik = 'PDF hazır', dosyalar, aciklama, ozet, zipAdi }) {
  const f = dosyalar.map(({ ad, veri, tur }) => new File([veri], ad, { type: tur || 'application/pdf' }));
  dosyalar.length = 0;
  const toplam = f.reduce((t, x) => t + x.size, 0);
  const durum = el('p.durum', { role: 'status' });
  let paylasilir = false;
  try { paylasilir = !!navigator.canShare?.({ files: f }); } catch { /* desteklenmiyor */ }

  const paylas = async () => {
    try {
      await navigator.share({ files: f });
      durum.textContent = 'Paylaşım tamamlandı.';
    } catch (e) {
      if (e.name === 'AbortError') return;
      durum.textContent = 'Paylaşım açılamadı. “İndir” ile kaydedin.';
    }
  };
  const indirHepsi = async () => {
    if (f.length === 1) indir(f[0], f[0].name);
    else {
      const { zipYap } = await import('./zip.js');
      const d = [];
      for (const x of f) d.push({ ad: x.name, veri: new Uint8Array(await x.arrayBuffer()) });
      indir(new Blob(zipYap(d), { type: 'application/zip' }), zipAdi);
    }
    durum.textContent = 'İndirildi. Dosya, tarayıcının İndirilenler bölümünde.';
  };
  const indirYazi = f.length > 1 ? 'ZIP olarak indir' : 'İndir';
  const once = paylasilir && dokunmatik();
  const d = pencere(
    'sonuc',
    baslik,
    el('.sonuc-ozet', {}, ikon('tamam', 28), el('div', {},
      el('b', {}, f.length === 1 ? f[0].name : `${f.length} dosya`),
      el('span.soluk', {}, ozet || (aciklama ? `${aciklama} · ${boyutYaz(toplam)}` : boyutYaz(toplam))))),
    f.length > 1 && el('ul.dosya-liste', { tabIndex: 0, 'aria-label': 'Dosyalar' }, f.map((x) => el('li', {}, el('span', {}, x.name), el('small', {}, boyutYaz(x.size))))),
    el('.dugmeler', {},
      dugme('Kapat', null, () => d.close()),
      dugme(indirYazi, 'indir', indirHepsi, once ? '' : 'ana'),
      paylasilir && dugme('Kaydet / Paylaş', 'paylas', paylas, once ? 'ana' : '')),
    durum,
    once && el('p.soluk.kucuk', {}, 'Paylaşım sayfasında “Dosyalar’a Kaydet”i seçerek klasöre kaydedebilirsiniz.'),
  );
  d.showModal();
  d.querySelector('.ana')?.focus();
  return d;
}

// ---------------------------------------------------------------------------
// Araç ekranı iskeleti
// ---------------------------------------------------------------------------
/**
 * ust: başlık yanındaki düğmeler; alan: çalışma alanı; panel: seçenekler; dok: ana düğme(ler).
 * tur 'cekmece': dar görünümde seçenekler alttan açılır; 'akis': alanın altında durur.
 */
export function aracIskeleti({ id, ad, aciklama, ust = [], alan: a, panel = [], dok = [], tur = 'cekmece' }) {
  const ic = el('.panel-ic', {}, ...panel);
  const dokme = el('.dok', {}, ...dok);
  const kokEl = el(`section.arac.${tur}`, { id: `arac-${id}`, 'aria-labelledby': `b-${id}`, hidden: true },
    el('header.ust', {}, el('div', {}, el('h1', { id: `b-${id}`, tabIndex: -1 }, ad), el('p', {}, aciklama)), el('.ust-dugme', {}, ...ust)),
    el('.govde', {}, a, el('aside.panel', { 'aria-label': 'Seçenekler' }, ic, dokme)));
  if (tur === 'cekmece') {
    const perde = el('.perde', { onclick: () => ac(false) });
    const acDugme = dugme('Seçenekler', 'ayar', () => ac(true), 'cekmece-ac');
    const tepe = el('.cekmece-ust', {}, el('b', {}, 'Seçenekler'), dugme('Bitti', null, () => ac(false), 'ana'));
    ic.prepend(tepe);
    dokme.prepend(acDugme);
    kokEl.append(perde);
    const digerleri = () => [kokEl.querySelector('.ust'), a, dokme, document.querySelector('.yan'), document.querySelector('.mobil-ust')];
    const ac = (acik) => {
      kokEl.classList.toggle('panel-acik', acik);
      for (const x of digerleri()) if (x) x.inert = acik;
      (acik ? tepe.querySelector('button') : acDugme).focus({ preventScroll: true });
    };
    kokEl.cekmece = (acik) => { if (kokEl.classList.contains('panel-acik') !== acik) ac(acik); };
    kokEl.addEventListener('keydown', (e) => { if (e.key === 'Escape' && kokEl.classList.contains('panel-acik')) ac(false); });
    // Geniş görünüme dönünce çekmece kapalı sayılır
    matchMedia('(min-width: 1000px)').addEventListener('change', () => kokEl.cekmece(false));
  }
  return kokEl;
}

export function bosAlan({ ikonAdi, baslik, metin, dugmeAdi, sec }) {
  return el('.bos', {}, ikon(ikonAdi, 40), el('h2', {}, baslik), el('p', {}, metin), dugme(dugmeAdi, 'klasor', sec, 'ana'));
}
export const kart = (baslik, ...icerik) => el('section.kutu', {}, baslik && el('h2', {}, baslik), ...icerik);
