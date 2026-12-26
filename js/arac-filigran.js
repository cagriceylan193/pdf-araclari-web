// Filigran: metin ya da logo, canlı önizleme.
import {
  el, dugme, simgeDugme, alan, bolmeli, kart, aracIskeleti, bosAlan, dosyaSec, boyutYaz, kok, pdfAdi, pdfBul,
  calistir, sonucGoster, hataBildir, bildir, tuvaleBas,
} from './ui.js';
import { ikon } from './ikonlar.js';
import { motor, belgeOku, belgeBirak, kimlik } from './motor.js';
import { logoHazirla } from './resim-oku.js';

const ANAHTAR = 'pdf-araclari.filigran';
const RENKLER = [['#808080', 'Gri'], ['#c62828', 'Kırmızı'], ['#1f4fd8', 'Mavi'], ['#1b7f3b', 'Yeşil'], ['#000000', 'Siyah']];
const sinirla = (v, a, b, y) => (typeof v === 'number' && v >= a && v <= b ? v : y);

function ayarOku() {
  let k = {};
  try { k = JSON.parse(localStorage.getItem(ANAHTAR)) || {}; } catch { /* varsayılan */ }
  return {
    metin: typeof k.metin === 'string' ? k.metin : '',
    boyut: sinirla(k.boyut, 8, 200, 64),
    renk: /^#[0-9a-f]{6}$/i.test(k.renk) ? k.renk : '#808080',
    opaklik: sinirla(k.opaklik, 0.05, 1, 0.25),
    aci: sinirla(k.aci, -90, 90, 45),
    mod: k.mod === 'doseme' ? 'doseme' : 'tek',
    logoOran: sinirla(k.logoOran, 0.05, 1, 0.4),
  };
}

export function filigranKur() {
  const ayar = { tur: 'metin', logo: null, ...ayarOku() };
  let belge = null;
  let sayfa = 1;
  const bosMu = () => (ayar.tur === 'logo' ? !ayar.logo : !ayar.metin.trim());

  // ---- önizleme ----
  const taban = el('canvas.taban', { role: 'img', 'aria-label': 'Sayfa önizlemesi' });
  const ust = el('canvas.katman', { 'aria-hidden': 'true' });
  const cerceve = el('.cerceve', {}, taban, ust);
  const sahne = el('.sahne', {}, cerceve);
  const ad = el('b.kirp');
  const bilgi = el('span.soluk');
  const geri = simgeDugme('Önceki sayfa', 'sola', () => git(sayfa - 1));
  const ileri = simgeDugme('Sonraki sayfa', 'saga', () => git(sayfa + 1));
  const sayfaYazi = el('span.sayfa-no', { role: 'status' });
  const dolu = el('.alan', { hidden: true },
    el('.arac-cubuk', {}, el('.dosya-bilgi', {}, ikon('pdf', 24), el('div', {}, ad, bilgi)), el('.dugme-grup', {}, geri, sayfaYazi, ileri)),
    sahne);
  const sec = () => dosyaSec('application/pdf,.pdf').then(([f]) => f && ac(f));
  const bos = bosAlan({
    ikonAdi: 'damla', baslik: 'Bir PDF seçin', dugmeAdi: 'PDF seç', sec,
    metin: 'Filigran bütün sayfalara basılır; sayfadaki yazılar seçilebilir kalır.',
  });

  let olcu = null;
  function yerles() {
    if (!belge) return;
    const [w, h] = belge.boyutlar[sayfa - 1];
    const o = Math.min((sahne.clientWidth - 32) / w, (sahne.clientHeight - 32) / h);
    if (!(o > 0)) return;
    olcu = { w, h, en: Math.max(1, Math.round(w * o)) };
    cerceve.style.width = `${olcu.en}px`;
    cerceve.style.height = `${Math.max(1, Math.round(h * o))}px`;
  }
  const px = () => Math.round(olcu.en * Math.min(devicePixelRatio || 1, 2));

  let tabanNo = 0;
  async function tabanCiz() {
    yerles();
    if (!olcu) return;
    const no = (tabanNo += 1);
    try {
      const g = await motor.istek('goruntu', { belge: kimlik(belge), sayfa, en: px() });
      if (no === tabanNo) tuvaleBas(taban, g);
    } catch (e) { if (no === tabanNo) hataBildir(e); }
  }

  // Kaydırıcı çekilirken ara değerler atlanır, yalnız son ayar çizilir.
  let mesgul = false;
  let yeniden = false;
  async function katmanCiz() {
    if (!belge || !olcu) return;
    if (mesgul) { yeniden = true; return; }
    mesgul = true;
    try {
      if (bosMu()) ust.width = 0;
      else tuvaleBas(ust, await motor.istek('filigranKatmani', { w: olcu.w, h: olcu.h, ayar: { ...ayar }, en: px() }));
      uyar('');
    } catch (e) {
      ust.width = 0;
      if (e.tur) uyar(e.message);
      else hataBildir(e);
    }
    mesgul = false;
    if (yeniden) { yeniden = false; katmanCiz(); }
  }

  let boyZaman;
  new ResizeObserver(() => {
    clearTimeout(boyZaman);
    yerles();
    boyZaman = setTimeout(() => { if (belge && sahne.clientWidth) { tabanCiz(); katmanCiz(); } }, 150);
  }).observe(sahne);

  function git(s) {
    if (s < 1 || s > belge.sayfa) return;
    sayfa = s;
    tazele();
    tabanCiz();
    katmanCiz();
  }

  // ---- seçenekler ----
  let hataliMetin = false;
  const metinNot = el('p.not.hata', { role: 'status', hidden: true });
  function uyar(m) {
    hataliMetin = !!m;
    metinNot.textContent = m;
    metinNot.hidden = !m;
    metin.setAttribute('aria-invalid', String(!!m));
    tazele();
  }
  function degisti() {
    const { tur, logo, ...saklanan } = ayar;
    try { localStorage.setItem(ANAHTAR, JSON.stringify(saklanan)); } catch { /* özel sekme */ }
    tazele();
    katmanCiz();
  }
  const metin = el('input', {
    type: 'text', value: ayar.metin, placeholder: 'TASLAK', autocomplete: 'off', maxLength: 120, enterKeyHint: 'done',
    oninput: () => { ayar.metin = metin.value; degisti(); },
  });
  const metinAlan = alan('Metin', metin, metinNot);
  const logoResim = el('img.logo-kucuk', { alt: 'Seçilen logo', hidden: true });
  const logoAlan = el('.satir', { hidden: true }, dugme('Logo seç', 'resim', async () => {
    const [f] = await dosyaSec('image/*,.heic,.heif');
    if (!f) return;
    try {
      ayar.logo = await logoHazirla(f);
      if (logoResim.src) URL.revokeObjectURL(logoResim.src);
      logoResim.src = URL.createObjectURL(new Blob([ayar.logo], { type: 'image/png' }));
      degisti();
    } catch (e) { hataBildir(e); }
  }), logoResim);

  const kaydirici = (etiket, k, min, max, yaz, carpan = 1) => {
    const cikis = el('output');
    const g = el('input', { type: 'range', min, max, step: 1, value: Math.round(ayar[k] * carpan), 'aria-label': etiket });
    const t = () => {
      cikis.textContent = yaz(g.value);
      g.setAttribute('aria-valuetext', yaz(g.value));
      g.style.setProperty('--dolu', `${((g.value - min) / (max - min)) * 100}%`);
    };
    g.addEventListener('input', () => { ayar[k] = Number(g.value) / carpan; t(); degisti(); });
    t();
    return el('.kaydirici', {}, el('span', {}, etiket), g, cikis);
  };
  const yuzde = (v) => `%${v}`;
  const boyutK = kaydirici('Boyut', 'boyut', 8, 200, (v) => `${v} pt`);
  const oranK = kaydirici('Genişlik', 'logoOran', 5, 100, yuzde, 100);

  const renkAyarla = (r) => { ayar.renk = r; renkGirdi.value = r; degisti(); };
  const renkGirdi = el('input', { type: 'color', value: ayar.renk, 'aria-label': 'Başka renk', oninput: () => renkAyarla(renkGirdi.value) });
  const ozelRenk = el('label.renk.ozel', {}, ikon('arti', 18), renkGirdi);
  const renkDugmeleri = RENKLER.map(([r, y]) => {
    const d = el('button.renk', { type: 'button', 'aria-label': y, onclick: () => renkAyarla(r) });
    d.style.setProperty('--renk', r);
    d.dataset.renk = r;
    return d;
  });
  const renkAlan = el('.alan-g', {}, el('span.etiket', {}, 'Renk'), el('.renkler', { role: 'group', 'aria-label': 'Renk' }, renkDugmeleri, ozelRenk));

  const adGirdi = el('input', { type: 'text', autocomplete: 'off', spellcheck: false });
  const kaydetBtn = dugme('Filigranı ekle', 'damla', () => kaydet().catch(hataBildir), 'ana genis');
  const baskaBtn = dugme('Başka PDF aç', 'klasor', sec, 'dar-simge');
  const iskelet = aracIskeleti({
    id: 'filigran', ad: 'Filigran', aciklama: 'PDF sayfalarına metin ya da logo filigranı ekleyin.', tur: 'akis',
    ust: [baskaBtn], alan: el('.alan-kap', {}, bos, dolu),
    panel: [
      kart('İçerik', bolmeli('Filigran türü', [['metin', 'Metin'], ['logo', 'Logo']], 'metin', (d) => { ayar.tur = d; uyar(''); degisti(); }), metinAlan, logoAlan),
      kart('Görünüm', bolmeli('Yerleşim', [['tek', 'Ortada tek'], ['doseme', 'Döşeme']], ayar.mod, (d) => { ayar.mod = d; degisti(); }), renkAlan, boyutK, oranK,
        kaydirici('Opaklık', 'opaklik', 5, 100, yuzde, 100), kaydirici('Açı', 'aci', -90, 90, (v) => `${v}°`)),
      kart(null, alan('Dosya adı', adGirdi))],
    dok: [kaydetBtn],
  });

  function tazele() {
    const logo = ayar.tur === 'logo';
    iskelet.classList.toggle('bosta', !belge);
    baskaBtn.hidden = !belge;
    metinAlan.hidden = logo;
    logoAlan.hidden = !logo;
    logoResim.hidden = !ayar.logo;
    renkAlan.hidden = logo;
    boyutK.hidden = logo;
    oranK.hidden = !logo;
    for (const d of renkDugmeleri) d.setAttribute('aria-pressed', String(d.dataset.renk === ayar.renk));
    const hazir = RENKLER.some(([r]) => r === ayar.renk);
    ozelRenk.classList.toggle('secili', !hazir);
    ozelRenk.style.setProperty('--renk', hazir ? 'transparent' : ayar.renk);
    kaydetBtn.disabled = !belge || bosMu() || hataliMetin;
    kaydetBtn.querySelector('.yazi').textContent = !bosMu() ? 'Filigranı ekle' : logo ? 'Logo seçin' : 'Metin yazın';
    if (!belge) return;
    ad.textContent = belge.ad;
    bilgi.textContent = `${belge.sayfa} sayfa · ${boyutYaz(belge.boyut)}`;
    sayfaYazi.textContent = `${sayfa} / ${belge.sayfa}`;
    geri.disabled = sayfa === 1;
    ileri.disabled = sayfa === belge.sayfa;
  }

  async function ac(dosya) {
    try {
      const yeni = await belgeOku(dosya);
      belgeBirak(belge);
      belge = yeni;
      sayfa = 1;
      adGirdi.value = pdfAdi(`${kok(belge.ad)}_filigranli`);
      bos.hidden = true;
      dolu.hidden = false;
      bildir('');
      tazele();
      await tabanCiz();
      katmanCiz();
    } catch (e) { hataBildir(e, `${dosya.name}: `); }
  }

  async function kaydet() {
    const n = belge.sayfa;
    const veri = await calistir('Filigran ekleniyor', (s) => motor.istek('filigran', { belge: kimlik(belge), ayar: { ...ayar } }, s));
    sonucGoster({ dosyalar: [{ ad: pdfAdi(adGirdi.value, 'filigranli'), veri }], aciklama: `${n} sayfa` });
  }

  tazele();
  return { kok: iskelet, dosyalar: (f) => pdfBul(f, ac), isVar: () => !!belge };
}
