// Uygulama kabuğu: gezinme, dosya bırakma, güncelleme.
import { el, dugme, pencere, onay, bildir } from './ui.js';
import { ikon } from './ikonlar.js';
import { kesKur } from './arac-kes.js';
import { duzenKur } from './arac-duzen.js';
import { notKur } from './arac-not.js';
import { makaleKur } from './arac-makale.js';
import { resimKur } from './arac-resim.js';
import { ocrKurulum } from './arac-ocr.js';
import { kucultKur } from './arac-kucult.js';
import { sifreKur } from './arac-sifre.js';
import { filigranKur } from './arac-filigran.js';
import { SURUM } from './surum.js';

const KAYNAK = 'https://github.com/cagriceylan193/pdf-araclari-web';

const GRUPLAR = [
  ['Sayfalar', [
    { id: 'kes', ad: 'PDF Kes', ikon: 'makas', kur: kesKur },
    { id: 'duzen', ad: 'Birleştir ve Düzenle', ikon: 'katman', kur: duzenKur },
  ]],
  ['Not', [
    { id: 'not', ad: 'Not Al', ikon: 'kalem', kur: notKur },
    { id: 'makale', ad: 'Makale Getir', ikon: 'makale', kur: () => makaleKur({ notAl: notaVer }) },
  ]],
  ['Dönüştür', [
    { id: 'resim', ad: 'Resimden PDF', ikon: 'resim', kur: resimKur },
    { id: 'ocr', ad: 'Metin Tanıma (OCR)', ikon: 'tara', kur: ocrKurulum },
    { id: 'kucult', ad: 'Küçült', ikon: 'kucult', kur: kucultKur },
  ]],
  ['Koru', [
    { id: 'sifre', ad: 'PDF Şifrele', ikon: 'kilit', kur: sifreKur },
    { id: 'filigran', ad: 'Filigran', ikon: 'damla', kur: filigranKur },
  ]],
];
const ARACLAR = GRUPLAR.flatMap(([, a]) => a);

const ana = document.getElementById('ana');
const yan = document.getElementById('yan');
const gezinti = document.getElementById('gezinti');
const kurulu = new Map();
let etkin = null;

for (const [ad, araclar] of GRUPLAR) {
  gezinti.append(el('h2', {}, ad), ...araclar.map((a) => el('a', { href: `#${a.id}`, onclick: () => menu(false) }, ikon(a.ikon), a.ad)));
}

// ---- dar görünümde araç menüsü ----
const perde = el('.menu-perde', { hidden: true, onclick: () => menu(false) });
const menuDugme = dugme('Araçlar', 'menu', () => menu(!yan.classList.contains('acik')));
menuDugme.setAttribute('aria-expanded', 'false');
menuDugme.setAttribute('aria-controls', 'yan');
const mobilUst = el('.mobil-ust', {}, menuDugme);
document.body.append(perde);
ana.replaceChildren(mobilUst);

function menu(acik) {
  if (acik === yan.classList.contains('acik')) return;
  yan.classList.toggle('acik', acik);
  perde.hidden = !acik;
  menuDugme.setAttribute('aria-expanded', String(acik));
  if (acik) gezinti.querySelector('[aria-current]')?.focus();
  else menuDugme.focus({ preventScroll: true });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu(false); });
matchMedia('(min-width: 1000px)').addEventListener('change', () => menu(false));

// ---- gezinme ----
function aracAl(a) {
  if (!kurulu.has(a.id)) {
    const k = a.kur();
    k.kok.hidden = true;
    kurulu.set(a.id, k);
    ana.append(k.kok);
  }
  return kurulu.get(a.id);
}
/** İndirilen makaleyi Not Al'da açar; kullanıcı vazgeçerse bulunduğu bölümde kalır. */
async function notaVer(dosya) {
  if (await aracAl(ARACLAR.find((a) => a.id === 'not')).disaridan(dosya)) location.hash = 'not';
}
function goster(id, odakla = true) {
  const arac = ARACLAR.find((a) => a.id === id) || ARACLAR[0];
  if (etkin?.id === arac.id) return;
  aracAl(arac);
  etkin?.arac.kok.cekmece?.(false);
  etkin?.arac.gizlen?.();
  for (const [i, k] of kurulu) k.kok.hidden = i !== arac.id;
  etkin = { id: arac.id, arac: kurulu.get(arac.id) };
  etkin.arac.gorunur?.();
  for (const a of gezinti.querySelectorAll('a')) {
    if (a.hash === `#${arac.id}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  menuDugme.querySelector('.yazi').textContent = arac.ad;
  menuDugme.setAttribute('aria-label', `Araçlar menüsü, açık olan: ${arac.ad}`);
  document.title = `${arac.ad} – PDF Araçları`;
  if (odakla) etkin.arac.kok.querySelector('h1').focus({ preventScroll: true });
}
window.addEventListener('hashchange', () => goster(location.hash.slice(1)));
goster(location.hash.slice(1), false);

// ---- dosya bırakma (Dosyalar uygulamasından sürükleme dahil) ----
let derin = 0;
const dosyaMi = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
const birakma = (acik) => document.body.classList.toggle('birakiliyor', acik);
document.addEventListener('dragenter', (e) => { if (dosyaMi(e)) { derin += 1; birakma(true); } });
document.addEventListener('dragleave', (e) => { if (dosyaMi(e)) { derin = Math.max(0, derin - 1); if (!derin) birakma(false); } });
document.addEventListener('dragover', (e) => { if (dosyaMi(e)) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  if (!dosyaMi(e)) return;
  e.preventDefault();
  derin = 0;
  birakma(false);
  const f = [...e.dataTransfer.files];
  if (f.length && !document.querySelector('dialog[open]')) etkin.arac.dosyalar(f);
});

// ---- ekran klavyesi açıkken alttaki çekmece görünür kalsın ----
const vv = window.visualViewport;
vv?.addEventListener('resize', () => {
  const k = vv.scale > 1.01 ? 0 : Math.max(0, innerHeight - vv.height - vv.offsetTop);
  document.documentElement.style.setProperty('--klavye', `${Math.round(k)}px`);
});

// ---- hakkında ----
const bag = (href, yazi) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, yazi);
document.getElementById('yan-alt').append(dugme('Hakkında ve lisans', null, () => {
  menu(false);
  const d = pencere('hakkinda', 'PDF Araçları hakkında',
    el('.icerik', { tabIndex: 0 },
      el('p', {}, `Sürüm ${SURUM}. Dosyalarınız hiçbir yere gönderilmez; bütün işlemler bu cihazda yapılır. İnternet, uygulamanın kendisini yüklemek ve güncellemek için gerekir.`),
      el('p', {}, 'Tek istisna Makale Getir bölümüdür: orada “Bul”a basınca yazdığınız DOI ya da arXiv numarası Crossref, OpenAlex, DataCite ve Semantic Scholar’a sorulur, PDF arXiv’den iner. Ad, e-posta ya da dosya gönderilmez; bu siteler her site gibi IP adresinizi görür.'),
      el('h3', {}, 'Lisans'),
      el('p', {}, 'Bu uygulama özgür yazılımdır ve GNU Affero Genel Kamu Lisansı (AGPL) 3 ya da sonraki sürümüyle dağıtılır. Garantisi yoktur. Kaynak kodunu alabilir, değiştirebilir ve aynı lisansla dağıtabilirsiniz.'),
      el('p', {}, bag(KAYNAK, 'Kaynak kod'), ' · ', bag('LICENSE', 'Lisans metni')),
      el('h3', {}, 'Kullanılan bileşenler'),
      el('ul', { id: 'bilesenler' },
        el('li', {}, 'MuPDF.js 1.28.6, Artifex Software (AGPL 3): ', bag('https://github.com/ArtifexSoftware/mupdf', 'kaynak'), ', ', bag('vendor/mupdf/LICENSE.txt', 'lisans')),
        el('li', {}, 'Tesseract 5 ve Leptonica, tesseract.js-core 6.1.2 derlemesi (Apache 2.0, BSD 2): ', bag('https://github.com/naptha/tesseract.js-core', 'kaynak'), ', ', bag('vendor/tesseract/LICENSE.txt', 'lisans')),
        el('li', {}, 'Türkçe ve İngilizce dil verisi, tesseract-ocr/tessdata_fast (Apache 2.0): ', bag('https://github.com/tesseract-ocr/tessdata_fast', 'kaynak'), ', ', bag('vendor/tesseract/LICENSE-tessdata.txt', 'lisans')),
        el('li', {}, 'Noto Sans, The Noto Project Authors (SIL OFL 1.1): ', bag('fonts/OFL.txt', 'lisans')))),
    el('.dugmeler', {}, dugme('Kapat', null, () => d.close(), 'ana')));
  d.showModal();
  d.querySelector('.ana').focus();
}, 'yalin'));

// ---- çevrimdışı ve güncelleme ----
const isVar = () => [...kurulu.values()].some((k) => k.isVar());
window.addEventListener('beforeunload', (e) => { if (isVar()) e.preventDefault(); });

if ('serviceWorker' in navigator) {
  let yenile = false;
  let ilk = !navigator.serviceWorker.controller; // ilk kurulum güncelleme sayılmaz
  let cubuk = null;
  const sor = (bekleyen) => {
    if (cubuk) return;
    cubuk = el('.guncelleme', { role: 'status' }, el('span', {}, 'Yeni sürüm hazır.'),
      dugme('Sonra', null, () => { cubuk.remove(); cubuk = null; }, 'yalin'),
      dugme('Güncelle', null, async () => {
        if (isVar() && !await onay('Açık işiniz var', 'Güncelleyince açık dosyalar ve yaptığınız seçimler kapanır. Önce işinizi kaydedebilirsiniz; yeni sürüm uygulamayı bir sonraki açışınızda da kendiliğinden gelir.', 'Yine de güncelle')) return;
        yenile = true;
        if (bekleyen.state === 'activated') location.reload();
        else bekleyen.postMessage('etkinles');
      }, 'ana'));
    document.body.append(cubuk);
  };
  // Yalnız kullanıcı isteyince yenilenir; açık iş kendiliğinden silinmez.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (yenile) location.reload(); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((k) => {
    const izle = (w) => {
      if (!w) return;
      const sayma = ilk;
      ilk = false;
      if (!sayma) w.addEventListener('statechange', () => { if (w.state === 'installed') sor(w); });
    };
    if (k.waiting && !ilk) sor(k.waiting);
    if (k.active && !k.installing) ilk = false;
    const goruldu = k.installing;
    izle(goruldu);
    k.addEventListener('updatefound', () => { if (k.installing !== goruldu) izle(k.installing); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) k.update().catch(() => {}); });
  }).catch((e) => console.warn('Çevrimdışı kullanım açılamadı:', e));
}

window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  bildir('Beklenmeyen bir hata oldu. Yeniden deneyin.', 'hata');
});
