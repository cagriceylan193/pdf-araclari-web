// PDF Şifrele: açılış şifresi koyma ve bilinen şifreyle kaldırma. Şifre yalnız bu alanlarda ve işlem
// süresince bellekte durur; depolamaya ya da günlüğe yazılmaz.
import {
  el, dugme, alan, anahtar, kart, bolmeli, aracIskeleti, bosAlan, dosyaSec, kok, pdfAdi, pdfBul,
  calistir, sonucGoster, hataBildir, bildir,
} from './ui.js';
import { motor, belgeBirak, kimlik } from './motor.js';
import { dosyaKarti } from './dosya-karti.js';

let no = 0;
export function sifreKur() {
  let belge = null; // { id, dosya, ad, boyut, durum, sayfa }
  let mod = 'koy';
  let hata = '';
  const gorunum = dosyaKarti();
  const sec = () => dosyaSec('application/pdf,.pdf').then(([f]) => f && ac(f));
  const bos = bosAlan({
    ikonAdi: 'kilit', baslik: 'Bir PDF seçin', dugmeAdi: 'PDF seç', sec,
    metin: 'PDF’e şifre koyun ya da şifresini bildiğiniz bir PDF’in şifresini kaldırın.',
  });

  const sifreGirdi = (enter) => el('input', {
    type: 'password', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: false, enterKeyHint: enter, maxLength: 200,
    oninput: () => { hata = ''; tazele(); },
    onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault(); // yoksa aynı basış, açılan ilerleme penceresindeki “İptal”e de gider
      if (!kaydetBtn.disabled) kaydetBtn.click();
    },
  });
  const s1 = sifreGirdi('next');
  const s2 = sifreGirdi('done');
  const s3 = sifreGirdi('done');
  const not1 = el('p.not', { role: 'status' });
  const not3 = el('p.not', { role: 'status' });
  const gosterler = [0, 1].map(() => anahtar('Şifreyi göster', null, false, (a) => {
    for (const g of [s1, s2, s3]) g.type = a ? 'text' : 'password';
    for (const k of gosterler) k.querySelector('input').checked = a;
  }));
  const koyKart = kart('Yeni şifre', alan('Şifre', s1), alan('Şifre (yeniden)', s2), not1, gosterler[0]);
  const kaldirKart = kart('Dosyanın şifresi', alan('Mevcut şifre', s3), not3, gosterler[1]);
  const uyari = el('p.uyari-kutu', {}, 'Şifreyi unutursanız dosya açılamaz. Uygulama şifreyi saklamaz ve geri getiremez. Şifresiz asıl dosyayı saklayın.');

  const modSec = bolmeli('İşlem', [['koy', 'Şifre koy'], ['kaldir', 'Şifre kaldır']], mod, (d) => { mod = d; temizle(); });
  const adGirdi = el('input', { type: 'text', autocomplete: 'off', spellcheck: false });
  const kaydetBtn = dugme('Şifrele', 'kilit', () => kaydet().catch(hataBildir), 'ana genis');
  const baskaBtn = dugme('Başka PDF aç', 'klasor', sec, 'dar-simge');
  const iskelet = aracIskeleti({
    id: 'sifre', ad: 'PDF Şifrele', aciklama: 'PDF’i AES-256 ile şifreleyin ya da bildiğiniz şifreyi kaldırın.', tur: 'akis',
    ust: [baskaBtn], alan: el('.alan-kap', {}, bos, gorunum.kok),
    panel: [el('.ic-ayar', {}, modSec, koyKart, kaldirKart), el('.ic-ayar', {}, uyari, kart(null, alan('Dosya adı', adGirdi)))], dok: [kaydetBtn],
  });

  function temizle() {
    for (const g of [s1, s2, s3]) g.value = '';
    hata = '';
    if (belge) adGirdi.value = pdfAdi(`${kok(belge.ad)}_${mod === 'koy' ? 'sifreli' : 'sifresiz'}`);
    tazele();
  }

  function koyTazele(yazi) {
    const uzun = [...s1.value.normalize('NFC')].length;
    const uyumsuz = !!s2.value && !s1.value.startsWith(s2.value);
    const zaten = belge.durum !== 'yok';
    not1.textContent = hata || (zaten ? 'Bu PDF zaten şifreli. Yeni şifre için önce mevcut şifreyi kaldırın.'
      : uyumsuz ? 'Şifreler aynı değil.'
        : s1.value && uzun < 8 ? 'Kısa şifre kolay tahmin edilir. En az 8 karakter önerilir.' : 'En az 8 karakter önerilir.');
    not1.classList.toggle('hata', !!hata || zaten || uyumsuz);
    s1.setAttribute('aria-invalid', String(!!hata));
    s2.setAttribute('aria-invalid', String(uyumsuz));
    s1.disabled = zaten;
    s2.disabled = zaten;
    kaydetBtn.disabled = zaten || !s1.value.trim() || s1.value !== s2.value;
    yazi.textContent = !zaten && s1.value && s2.value !== s1.value ? 'Şifreyi yeniden yazın' : 'Şifrele';
  }

  function kaldirTazele(yazi) {
    const sifresiz = belge.durum === 'yok';
    not3.textContent = hata || (sifresiz ? 'Bu PDF şifreli değil.'
      : belge.durum === 'kisit' ? 'Dosya şifresiz açılıyor, ama sahibi kısıtlama koymuş. Kaldırmak için sahip (izin) şifresi gerekir.'
        : 'Dosyayı açarken yazdığınız şifre. Uygulama şifre tahmin etmez.');
    not3.classList.toggle('hata', !!hata);
    s3.setAttribute('aria-invalid', String(!!hata));
    s3.disabled = sifresiz;
    kaydetBtn.disabled = sifresiz || !s3.value;
    yazi.textContent = 'Şifreyi kaldır';
  }

  function tazele() {
    const koy = mod === 'koy';
    iskelet.classList.toggle('bosta', !belge);
    baskaBtn.hidden = !belge;
    bos.hidden = !!belge;
    koyKart.hidden = !koy;
    uyari.hidden = !koy;
    kaldirKart.hidden = koy;
    if (belge) (koy ? koyTazele : kaldirTazele)(kaydetBtn.querySelector('.yazi'));
  }

  async function ac(dosya) {
    try {
      const b = { id: `s${(no += 1)}`, dosya };
      const bilgi = await motor.istek('sifreBilgi', { belge: b });
      belgeBirak(belge);
      belge = { ...b, ad: dosya.name.normalize('NFC'), boyut: dosya.size, ...bilgi };
      mod = belge.durum === 'yok' ? 'koy' : 'kaldir';
      modSec.ayarla(mod);
      temizle();
      bildir('');
      await gorunum.goster({
        belge, isim: belge.ad, boyut: belge.boyut, sayfa: belge.sayfa, kilitli: belge.durum !== 'yok',
        yazi: { yok: 'Şifresiz', acilis: 'Şifreli', kisit: 'Kısıtlı' }[belge.durum],
      });
    } catch (e) { hataBildir(e, `${dosya.name}: `); }
  }

  async function kaydet() {
    const koy = mod === 'koy';
    const sifre = koy ? s1.value : s3.value;
    let veri;
    try {
      veri = await calistir(koy ? 'PDF şifreleniyor' : 'Şifre kaldırılıyor', (o) => motor.istek(koy ? 'sifrele' : 'sifreKaldir', { belge: kimlik(belge), sifre }, o));
    } catch (e) {
      if (e.tur !== 'sifre') throw e;
      hata = e.message;
      tazele();
      const g = koy ? s1 : s3;
      g.focus();
      g.select();
      return;
    }
    const ad = pdfAdi(adGirdi.value, koy ? 'sifreli' : 'sifresiz');
    temizle();
    sonucGoster({ baslik: koy ? 'PDF şifrelendi' : 'Şifre kaldırıldı', dosyalar: [{ ad, veri }], aciklama: koy ? 'AES-256' : '' });
  }

  tazele();
  return { kok: iskelet, dosyalar: (f) => pdfBul(f, ac), isVar: () => !!belge };
}
