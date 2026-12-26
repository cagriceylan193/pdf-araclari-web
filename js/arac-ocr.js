// Metin Tanıma (OCR): taranmış sayfalara görünmez metin katmanı ekler. Sayfalar tek tek okunur.
import {
  el, dugme, alan, bolmeli, anahtar, kart, aracIskeleti, bosAlan, dosyaSec, boyutYaz, kok, pdfAdi, pdfBul,
  calistir, sonucGoster, hataBildir, bildir,
} from './ui.js';
import { ikon } from './ikonlar.js';
import { motor, ocrMotor, belgeOku, belgeBirak, kimlik, Hata } from './motor.js';
import { Izgara } from './izgara.js';
import { ifadeCoz, ozet } from './sayfa-ifadesi.js';

export function ocrKurulum() {
  let belge = null;
  let metinli = null; // Set; inceleme bitene dek null
  let dil = 'tur+eng';
  let atla = true;
  let ifadeHatasi = '';
  let dokunuldu = false; // kullanıcı seçimi değiştirdiyse inceleme sonucu üstüne yazılmaz

  const izgara = new Izgara({
    ad: 'Sayfalar',
    ipucu: 'Okunacak sayfaları seçin. Zaten metni olan sayfaların altında “Metin var” yazar.',
    ciz: (o, en) => motor.istek('goruntu', { belge: kimlik(belge), sayfa: o.sayfa, en }),
    oran: (o) => o.oran,
    altyazi: (o) => (metinli?.has(o.sayfa) ? { alt: 'Metin var' } : {}),
    secimDegisti() {
      dokunuldu = true;
      ifadeHatasi = '';
      ifade.value = ozet(secilen());
      tazele();
    },
  });
  const secilen = () => izgara.sirayla().map((o) => o.sayfa);
  const okunacak = () => secilen().filter((s) => !(atla && metinli?.has(s)));
  const ad = el('b.kirp');
  const bilgi = el('span.soluk');
  const dolu = el('.alan', { hidden: true },
    el('.arac-cubuk', {},
      el('.dosya-bilgi', { role: 'status' }, ikon('pdf', 24), el('div', {}, ad, bilgi)),
      el('.dugme-grup', {}, izgara.aralikDugme, izgara.tumuDugme, izgara.temizleDugme, izgara.kucukDugme, izgara.buyukDugme)),
    izgara.kaydir, izgara.ipucu);
  const sec = () => dosyaSec('application/pdf,.pdf').then(([f]) => f && ac(f));
  const bos = bosAlan({
    ikonAdi: 'tara', baslik: 'Taranmış bir PDF seçin', dugmeAdi: 'PDF seç', sec,
    metin: 'Resim olarak duran yazılar okunur; sayfanın görünümü değişmeden metin aranabilir ve kopyalanabilir olur.',
  });

  const ifadeNot = el('p.not', { id: 'ocr-ifade-not', role: 'status' });
  const ifade = el('input', {
    type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: '1-10, 15', enterKeyHint: 'done', 'aria-describedby': 'ocr-ifade-not',
    oninput: () => {
      ifadeHatasi = '';
      dokunuldu = true;
      let s = [];
      if (ifade.value.trim()) {
        try { s = ifadeCoz(ifade.value, belge.sayfa); } catch (e) { ifadeHatasi = e.message; }
      }
      izgara.sec(s.map((x) => `s${x}`), false);
      tazele();
    },
  });
  const adGirdi = el('input', { type: 'text', autocomplete: 'off', spellcheck: false });
  const kaydetBtn = dugme('Metni tanı', 'tara', () => kaydet().catch(hataBildir), 'ana genis');
  const baskaBtn = dugme('Başka PDF aç', 'klasor', sec, 'dar-simge');
  const iskelet = aracIskeleti({
    id: 'ocr', ad: 'Metin Tanıma', aciklama: 'Taranmış PDF’i aranabilir ve kopyalanabilir yapın.',
    ust: [baskaBtn], alan: el('.alan-kap', {}, bos, dolu),
    panel: [
      kart('Belgenin dili', bolmeli('Belgenin dili', [['tur+eng', 'İkisi'], ['tur', 'Türkçe'], ['eng', 'İngilizce']], dil, (d) => { dil = d; })),
      kart('Sayfalar', alan('Okunacak sayfalar', ifade), ifadeNot,
        anahtar('Metni olanları atla', 'Zaten seçilebilir metni olan sayfalar yeniden okunmaz.', atla, (a) => { atla = a; tazele(); })),
      kart(null, alan('Dosya adı', adGirdi), el('p.not', {}, 'Okuma bu cihazda yapılır. İlk kullanımda dil verisi (yaklaşık 12 MB) bir kez yüklenir.'))],
    dok: [kaydetBtn],
  });

  function tazele() {
    iskelet.classList.toggle('bosta', !belge);
    baskaBtn.hidden = !belge;
    bos.hidden = !!belge;
    dolu.hidden = !belge;
    if (!belge) return;
    const s = secilen();
    const n = okunacak().length;
    ad.textContent = belge.ad;
    bilgi.textContent = `${s.length ? `${s.length} seçili · ` : ''}${belge.sayfa} sayfa · ${boyutYaz(belge.boyut)}`;
    izgara.tumuDugme.disabled = s.length === belge.sayfa;
    izgara.temizleDugme.disabled = !s.length;
    izgara.aralikDugme.disabled = belge.sayfa < 2;
    ifade.setAttribute('aria-invalid', String(!!ifadeHatasi));
    ifadeNot.classList.toggle('hata', !!ifadeHatasi);
    const atlanan = s.length - n;
    ifadeNot.textContent = ifadeHatasi || (!metinli ? 'Sayfalardaki metin denetleniyor.'
      : atlanan ? `${atlanan} sayfada zaten metin var; atlanacak.` : 'Virgülle ayırın: 1-10, 15, 8-');
    kaydetBtn.disabled = !metinli || !n;
    kaydetBtn.querySelector('.yazi').textContent = !metinli ? 'Sayfalar inceleniyor' : n ? `${n} sayfayı oku` : s.length ? 'Okunacak sayfa yok' : 'Sayfa seçin';
  }

  async function incele(b) {
    const bulunan = new Set();
    for (let i = 0; i < b.sayfa; i += 10) {
      const v = await motor.istek('metinVar', { belge: kimlik(b), bas: i, son: Math.min(b.sayfa, i + 10) });
      if (belge !== b) return;
      v.forEach((x, k) => { if (x) bulunan.add(i + k + 1); });
    }
    metinli = bulunan;
    izgara.ogeler.forEach((o, i) => izgara.kartTazele(izgara.kartlar.get(o.id), i));
    if (!dokunuldu) izgara.sec(izgara.ogeler.filter((o) => !metinli.has(o.sayfa)).map((o) => o.id));
    tazele();
  }

  async function ac(dosya) {
    try {
      const yeni = await belgeOku(dosya);
      belgeBirak(belge);
      izgara.ayarla([]);
      belge = yeni;
      metinli = null;
      ifadeHatasi = '';
      ifade.value = '';
      adGirdi.value = pdfAdi(`${kok(belge.ad)}_aranabilir`);
      tazele();
      izgara.ayarla(belge.boyutlar.map(([w, h], i) => ({ id: `s${i + 1}`, sayfa: i + 1, oran: w / h })));
      izgara.kaydir.scrollTop = 0;
      dokunuldu = false;
      bildir('');
      tazele();
      await incele(yeni);
    } catch (e) { hataBildir(e, `${dosya.name}: `); }
  }

  async function kaydet() {
    iskelet.cekmece(false);
    const b = kimlik(belge);
    const liste = okunacak();
    let ozetYazi = '';
    try {
      const veri = await calistir('Metin tanınıyor', async ({ ilerleme, sinyal }) => {
        ilerleme(0.01, 'Dil verisi yükleniyor');
        await ocrMotor.istek('hazirla', { dil }, { sinyal });
        const sayfalar = [];
        for (const [i, s] of liste.entries()) {
          const yaz = (o) => ilerleme(0.02 + (0.94 * (i + o)) / liste.length, `${i + 1} / ${liste.length}. sayfa okunuyor`);
          yaz(0);
          const g = await motor.istek('ocrGoruntu', { belge: b, sayfa: s }, { sinyal });
          const kelimeler = await ocrMotor.istek('oku', { pgm: g.pgm, dil }, { sinyal, ilerleme: yaz });
          if (kelimeler.length) sayfalar.push({ no: s - 1, olcek: g.olcek, kelimeler });
        }
        if (!sayfalar.length) throw new Hata({ mesaj: 'Okunan sayfalarda yazı bulunamadı; yeni dosya oluşturulmadı.', tur: 'bos' });
        const yazisiz = liste.length - sayfalar.length;
        ozetYazi = `${sayfalar.length} sayfa okundu${yazisiz ? `, ${yazisiz} sayfada yazı yok` : ''}`;
        ilerleme(0.97, 'Dosya yazılıyor');
        return motor.istek('ocrYaz', { belge: b, sayfalar }, { sinyal });
      });
      sonucGoster({ baslik: 'PDF aranabilir', dosyalar: [{ ad: pdfAdi(adGirdi.value, 'aranabilir'), veri }], aciklama: ozetYazi });
    } finally {
      ocrMotor.kapat(); // iPad'de Tesseract'ın belleği hemen geri verilir
    }
  }

  tazele();
  return { kok: iskelet, dosyalar: (f) => pdfBul(f, ac), isVar: () => !!belge };
}
