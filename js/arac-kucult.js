// Küçült: resimleri yeniden sıkıştırır; metin ve çizim aynen kalır.
import {
  el, dugme, alan, kart, aracIskeleti, bosAlan, dosyaSec, boyutYaz, kok, pdfAdi, pdfBul, yeniId,
  calistir, sonucGoster, hataBildir, bildir,
} from './ui.js';
import { motor, belgeOku, belgeBirak, kimlik } from './motor.js';
import { dosyaKarti } from './dosya-karti.js';

const DUZEY = [
  ['yuksek', 'Yüksek', 'Resimler 200 dpi. Baskı için uygundur.'],
  ['dengeli', 'Dengeli', 'Resimler 150 dpi. Ekranda okumak ve paylaşmak için uygundur.'],
  ['dusuk', 'En küçük', 'Resimler 96 dpi. Resimlerde kalite kaybı görülebilir.'],
];

export function kucultKur() {
  let belge = null;
  let duzey = 'dengeli';
  const gorunum = dosyaKarti();
  const sec = () => dosyaSec('application/pdf,.pdf').then(([f]) => f && ac(f));
  const bos = bosAlan({
    ikonAdi: 'kucult', baslik: 'Bir PDF seçin', dugmeAdi: 'PDF seç', sec,
    metin: 'Resimler yeniden sıkıştırılır. Yazılar ve çizimler aynı kalır, yazılar seçilebilir kalır.',
  });
  const isim = yeniId('r');
  const secenekler = el('fieldset.secenekler', { 'aria-label': 'Kalite' }, DUZEY.map(([d, ad, aciklama]) => el('label', {},
    el('input', { type: 'radio', name: isim, value: d, checked: d === duzey, 'aria-label': ad, onchange: () => { duzey = d; sonuc.hidden = true; } }),
    el('span', {}, el('b', {}, ad), el('small', {}, aciklama)))));
  const sonuc = el('p.not', { role: 'status', hidden: true });
  const adGirdi = el('input', { type: 'text', autocomplete: 'off', spellcheck: false });
  const kaydetBtn = dugme('Küçült', 'kucult', () => kaydet().catch(hataBildir), 'ana genis');
  const baskaBtn = dugme('Başka PDF aç', 'klasor', sec, 'dar-simge');
  const iskelet = aracIskeleti({
    id: 'kucult', ad: 'Küçült', aciklama: 'PDF’in dosya boyutunu düşürün.', tur: 'akis',
    ust: [baskaBtn], alan: el('.alan-kap', {}, bos, gorunum.kok),
    panel: [kart('Kalite', secenekler, sonuc), kart(null, alan('Dosya adı', adGirdi))], dok: [kaydetBtn],
  });
  const tazele = () => { iskelet.classList.toggle('bosta', !belge); baskaBtn.hidden = !belge; bos.hidden = !!belge; };

  async function ac(dosya) {
    try {
      const yeni = await belgeOku(dosya);
      belgeBirak(belge);
      belge = yeni;
      adGirdi.value = pdfAdi(`${kok(belge.ad)}_kucuk`);
      sonuc.hidden = true;
      bildir('');
      tazele();
      await gorunum.goster({ belge, isim: belge.ad, boyut: belge.boyut, sayfa: belge.sayfa });
    } catch (e) { hataBildir(e, `${dosya.name}: `); }
  }

  async function kaydet() {
    const { boyut } = belge;
    const { veri } = await calistir('PDF küçültülüyor', (o) => motor.istek('kucult', { belge: kimlik(belge), boyut, duzey }, o));
    sonuc.hidden = false;
    if (!veri) {
      sonuc.textContent = 'Bu dosya seçilen kalitede küçülmüyor; büyük olasılıkla zaten sıkıştırılmış. Yeni dosya oluşturulmadı.';
      bildir(sonuc.textContent);
      return;
    }
    const ozet = `${boyutYaz(boyut)} → ${boyutYaz(veri.length)} (%${Math.max(1, Math.round((1 - veri.length / boyut) * 100))} küçüldü)`;
    sonuc.textContent = `Son sonuç: ${ozet}`;
    sonucGoster({ baslik: 'PDF küçüldü', dosyalar: [{ ad: pdfAdi(adGirdi.value, 'kucuk'), veri }], ozet });
  }

  tazele();
  return { kok: iskelet, dosyalar: (f) => pdfBul(f, ac), isVar: () => !!belge };
}
