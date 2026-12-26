// Resimden PDF
import {
  el, dugme, alan, bolmeli, kart, aracIskeleti, bosAlan, dosyaSec, boyutYaz, kok, pdfAdi,
  calistir, sonucGoster, hataBildir, bildir, onay,
} from './ui.js';
import { motor } from './motor.js';
import { Duzen } from './duzen.js';
import { resimHazirla, resimKucuk } from './resim-oku.js';

export const resimMi = (f) => f.type.startsWith('image/') || /\.(jpe?g|png|hei[cf]|webp|gif|bmp|tiff?|avif)$/i.test(f.name);

export function resimKur() {
  let no = 0;
  let boyut = 'a4';
  let adDokunuldu = false;
  let basladi = false;

  const duzen = new Duzen({
    ad: 'Resimler',
    ipucu: 'Her resim bir sayfa olur. Sıralamak için basılı tutup ya da noktalı tutamaçtan sürükleyin.',
    ciz: (o, en) => resimKucuk(o.dosya, en),
    oran: (o) => o.oran,
    altyazi: (o, i) => ({ alt: o.ad, etiket: `Resim ${i + 1}` }),
    ozet: (o, n) => [`${o.length} resim`, `${boyutYaz(o.reduce((t, x) => t + x.dosya.size, 0))}${n ? ` · ${n} seçili` : ''}`],
    degisti: () => tazele(),
  });
  duzen.kok.hidden = true;

  const sec = () => dosyaSec('image/*,.heic,.heif', true).then((f) => f.length && ekle(f));
  const bos = bosAlan({
    ikonAdi: 'resim', baslik: 'Resimleri seçin', dugmeAdi: 'Resim seç', sec,
    metin: "JPG, PNG ya da HEIC. Seçtiğiniz bütün resimler sırayla tek PDF'e konur.",
  });

  const boyutNot = el('p.not');
  const adGirdi = el('input', { type: 'text', autocomplete: 'off', spellcheck: false, oninput: () => { adDokunuldu = true; } });
  const kaydetBtn = dugme('Kaydet', 'resim', () => kaydet().catch(hataBildir), 'ana genis');
  const ekleBtn = dugme('Resim ekle', 'arti', sec);
  const bastan = dugme('Baştan başla', 'cop', async () => {
    if (!await onay('Baştan başlansın mı?', 'Eklenen resimler listeden kaldırılır. Asıl dosyalar değişmez.', 'Kaldır', true)) return;
    iskelet.cekmece(false);
    basladi = false;
    adDokunuldu = false;
    duzen.sifirla();
  });
  const iskelet = aracIskeleti({
    id: 'resim', ad: 'Resimden PDF', aciklama: "Fotoğraf ve ekran görüntülerini tek PDF'te toplayın.",
    ust: [ekleBtn], alan: el('.alan-kap', {}, bos, duzen.kok),
    panel: [
      kart('Sayfa boyutu', bolmeli('Sayfa boyutu', [['a4', "A4'e sığdır"], ['resim', 'Resim boyutu']], 'a4', (d) => { boyut = d; tazele(); }), boyutNot),
      kart(null, alan('Dosya adı', adGirdi), bastan)],
    dok: [kaydetBtn],
  });

  function tazele() {
    const o = duzen.ogeler;
    iskelet.classList.toggle('bosta', !basladi);
    bos.hidden = basladi;
    duzen.kok.hidden = !basladi;
    ekleBtn.hidden = !basladi;
    boyutNot.textContent = boyut === 'a4'
      ? 'Kenarlarda 1 cm boşluk kalır; yatay resim yatay sayfaya konur.'
      : 'Sayfa, resmin kendi ölçüsünde olur; kenar boşluğu kalmaz.';
    kaydetBtn.disabled = !o.length;
    kaydetBtn.querySelector('.yazi').textContent = o.length ? `${o.length} resmi PDF yap` : 'Resim kalmadı';
    if (!adDokunuldu && o.length) adGirdi.value = pdfAdi(kok(o[0].ad));
  }

  async function ekle(dosyalar) {
    const yeni = [];
    const hatalar = [];
    if (dosyalar.length > 3) bildir(`${dosyalar.length} resim okunuyor`);
    for (const f of dosyalar) {
      try {
        const r = await resimHazirla(f);
        yeni.push({ id: `r${(no += 1)}`, dosya: r.dosya, ad: f.name.normalize('NFC'), don: 0, oran: r.w / r.h });
      } catch (e) {
        if (!e.tur) { hataBildir(e); return; }
        hatalar.push(`${f.name}: ${e.message}`);
      }
    }
    if (yeni.length) {
      basladi = true;
      tazele();
      duzen.ekle(yeni);
    }
    bildir(hatalar.join('\n'), 'hata');
  }

  async function kaydet() {
    iskelet.cekmece(false);
    const resimler = duzen.ogeler.map(({ dosya, don, ad }) => ({ dosya, don, ad }));
    const veri = await calistir('PDF hazırlanıyor', (s) => motor.istek('resim', { boyut, resimler }, s));
    sonucGoster({ dosyalar: [{ ad: pdfAdi(adGirdi.value, 'resimler'), veri }], aciklama: `${resimler.length} sayfa` });
  }

  tazele();
  return {
    kok: iskelet,
    dosyalar(f) {
      const r = f.filter(resimMi);
      if (r.length) ekle(r);
      else bildir('Bu bölüm yalnız resim açar.', 'hata');
    },
    isVar: () => basladi,
  };
}
