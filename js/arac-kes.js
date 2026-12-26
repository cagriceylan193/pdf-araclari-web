// PDF Kes: sayfa seçip yeni dosya yapma ve eşit parçalara bölme.
import {
  el, dugme, alan, bolmeli, kart, sayiGirdi, sayiOku, aracIskeleti, bosAlan, dosyaSec, boyutYaz, kok, pdfAdi, pdfBul,
  calistir, sonucGoster, hataBildir, bildir,
} from './ui.js';
import { ikon } from './ikonlar.js';
import { motor, belgeOku, belgeBirak, kimlik } from './motor.js';
import { Izgara } from './izgara.js';
import { ifadeCoz, ilkN, sonN, ozet, bolmeAraliklari, bolmeAdlari } from './sayfa-ifadesi.js';

const IFADE_NOT = 'Virgülle ayırın. “8-” 8. sayfadan sona, “-5” baştan 5. sayfaya, “son” son sayfa.';

export function kesKur() {
  let belge = null;
  let mod = 'sec';
  let sira = []; // çıktıdaki sayfa sırası (1 tabanlı)
  let ifadeHatasi = '';

  // ---- çalışma alanı ----
  const izgara = new Izgara({
    ad: 'Sayfalar',
    ipucu: 'Dokunarak seçin ya da kaldırın. “Aralık” ile iki dokunuşta arka arkaya sayfalar seçilir.',
    ciz: (o, en) => motor.istek('goruntu', { belge: kimlik(belge), sayfa: o.sayfa, en }),
    oran: (o) => o.oran,
    altyazi: (o) => (mod === 'bol' && o.parca ? { alt: `Dosya ${o.parca}` } : {}),
    secimDegisti() {
      sira = izgara.sirayla().map((o) => o.sayfa);
      ifade.value = ozet(sira);
      ifadeHatasi = '';
      tazele();
    },
  });
  const ad = el('b.kirp');
  const bilgi = el('span.soluk');
  const dolu = el('.alan', { hidden: true },
    el('.arac-cubuk', {},
      el('.dosya-bilgi', { role: 'status' }, ikon('pdf', 24), el('div', {}, ad, bilgi)),
      el('.dugme-grup', {}, izgara.aralikDugme, izgara.tumuDugme, izgara.temizleDugme, izgara.kucukDugme, izgara.buyukDugme)),
    izgara.kaydir, izgara.ipucu);
  const sec = () => dosyaSec('application/pdf,.pdf').then(([f]) => f && ac(f));
  const bos = bosAlan({
    ikonAdi: 'makas', baslik: 'Bir PDF seçin', dugmeAdi: 'PDF seç', sec,
    metin: 'Sayfalar küçük resim olarak açılır; istediklerinizi seçip yeni dosya yaparsınız.',
  });

  // ---- seçenekler ----
  const kimlikler = (sayfalar) => sayfalar.map((s) => `s${s}`);
  const ifade = el('input', {
    type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: '1-10, 15, 20-25',
    enterKeyHint: 'done', 'aria-describedby': 'kes-ifade-not',
  });
  const ifadeNot = el('p.not', { id: 'kes-ifade-not', role: 'status' });
  ifade.addEventListener('input', () => {
    ifadeHatasi = '';
    sira = [];
    if (ifade.value.trim()) {
      try { sira = ifadeCoz(ifade.value, belge.sayfa); } catch (e) { ifadeHatasi = e.message; }
    }
    izgara.sec(kimlikler(sira), false);
    tazele();
  });

  const ilk = sayiGirdi('İlk kaç sayfa', 10);
  const son = sayiGirdi('Son kaç sayfa', 10);
  const a = sayiGirdi('Aralığın ilk sayfası', 1);
  const b = sayiGirdi('Aralığın son sayfası', 10);
  const hizliSatir = (yazi, etiket, girdiler, f) => {
    const d = dugme('Seç', null, () => {
      try { izgara.sec(kimlikler(f())); } catch (e) { bildir(e.message, 'hata'); }
    });
    d.setAttribute('aria-label', etiket);
    return [el('span', {}, yazi), el('span.deger', {}, ...girdiler), d];
  };
  const secKart = kart('Sayfa seçimi',
    alan('Sayfa ifadesi', ifade), ifadeNot, el('hr'), el('h3', {}, 'Hızlı seçim'),
    el('.hizli', {},
      hizliSatir('İlk', 'İlk sayfaları seç', [ilk, 'sayfa'], () => ilkN(sayiOku(ilk), belge.sayfa)),
      hizliSatir('Son', 'Son sayfaları seç', [son, 'sayfa'], () => sonN(sayiOku(son), belge.sayfa)),
      hizliSatir('Aralık', 'Aralığı seç', [a, '–', b], () => ifadeCoz(`${a.value}-${b.value}`, belge.sayfa))));

  const adet = sayiGirdi('Her dosyada kaç sayfa', 10, { oninput: () => tazele() });
  const bolNot = el('p.not', { role: 'status' });
  const bolKart = kart('Eşit parçalar', el('.satir', {}, el('span', {}, 'Her dosyada'), adet, el('span', {}, 'sayfa')), bolNot);

  const adGirdi = el('input', { type: 'text', autocomplete: 'off', spellcheck: false });
  const kaydetBtn = dugme('Kaydet', 'makas', () => kaydet().catch(hataBildir), 'ana genis');
  const kaydetYazi = kaydetBtn.querySelector('.yazi');
  const modSec = bolmeli('Yöntem', [['sec', 'Sayfa seç'], ['bol', 'Eşit parçalara böl']], 'sec', (d) => {
    mod = d;
    izgara.aralikModu(false);
    izgara.kilitli = d === 'bol';
    adGirdi.value = pdfAdi(`${kok(belge.ad)}_${d === 'bol' ? 'bolum' : 'kesit'}`);
    izgara.sec(d === 'bol' ? [] : kimlikler(sira), false);
    tazele();
  });

  const baskaBtn = dugme('Başka PDF aç', 'klasor', sec, 'dar-simge');
  const iskelet = aracIskeleti({
    id: 'kes', ad: 'PDF Kes', aciklama: "Bir PDF'ten istediğiniz sayfaları seçip yeni bir dosya olarak kaydedin.",
    ust: [baskaBtn], alan: el('.alan-kap', {}, bos, dolu),
    panel: [modSec, secKart, bolKart, kart(null, alan('Dosya adı', adGirdi))], dok: [kaydetBtn],
  });

  // ---- durum ----
  function parcalar() {
    try { return bolmeAraliklari(belge.sayfa, sayiOku(adet)); } catch (e) { return e.message; }
  }

  function secimTazele() {
    const sirali = sira.every((s, i) => !i || s > sira[i - 1]);
    ifadeNot.textContent = ifadeHatasi || (sirali ? IFADE_NOT : 'Sayfalar yazdığınız sırayla kaydedilir.');
    ifadeNot.classList.toggle('hata', !!ifadeHatasi);
    ifade.setAttribute('aria-invalid', String(!!ifadeHatasi));
    kaydetBtn.disabled = !sira.length;
    kaydetYazi.textContent = sira.length ? `${sira.length} sayfayı kaydet` : 'Sayfa seçin';
    bilgi.textContent = `${sira.length ? `${sira.length} seçili · ` : ''}${belge.sayfa} sayfa · ${boyutYaz(belge.boyut)}`;
    if (izgara.aralikBas === undefined) izgara.ipucu.textContent = izgara.s.ipucu;
  }

  function bolmeTazele() {
    const p = parcalar();
    const hatali = typeof p === 'string';
    const kalan = hatali ? 0 : belge.sayfa % sayiOku(adet);
    bolNot.textContent = hatali ? p : `${p.length} dosya olur${kalan ? `; son dosyada ${kalan} sayfa kalır` : ''}.`;
    bolNot.classList.toggle('hata', hatali);
    adet.setAttribute('aria-invalid', String(hatali));
    kaydetBtn.disabled = hatali;
    kaydetYazi.textContent = hatali ? 'Parçalara böl' : `${p.length} dosyaya böl`;
    bilgi.textContent = `${belge.sayfa} sayfa · ${boyutYaz(belge.boyut)}`;
    izgara.ipucu.textContent = 'Sayfanın gireceği dosya, küçük resmin altında yazar.';
    for (const o of izgara.ogeler) o.parca = hatali ? 0 : Math.floor((o.sayfa - 1) / sayiOku(adet)) + 1;
  }

  function tazele() {
    iskelet.classList.toggle('bosta', !belge);
    baskaBtn.hidden = !belge;
    if (!belge) return;
    const bolme = mod === 'bol';
    secKart.hidden = bolme;
    bolKart.hidden = !bolme;
    for (const d of [izgara.aralikDugme, izgara.tumuDugme, izgara.temizleDugme]) d.hidden = bolme;
    izgara.tumuDugme.disabled = sira.length === belge.sayfa;
    izgara.temizleDugme.disabled = !sira.length;
    izgara.aralikDugme.disabled = belge.sayfa < 2;
    ad.textContent = belge.ad;
    if (bolme) bolmeTazele();
    else secimTazele();
    if (bolme || izgara.bolmeydi) {
      izgara.ogeler.forEach((o, i) => {
        const k = izgara.kartlar.get(o.id);
        izgara.kartTazele(k, i);
        k.classList.toggle('cift', bolme && o.parca > 0 && o.parca % 2 === 0);
      });
    }
    izgara.bolmeydi = bolme;
  }

  async function ac(dosya) {
    try {
      const yeni = await belgeOku(dosya);
      belgeBirak(belge);
      izgara.ayarla([]);
      belge = yeni;
      sira = [];
      ifadeHatasi = '';
      ifade.value = '';
      mod = 'sec';
      modSec.ayarla('sec');
      izgara.kilitli = false;
      b.value = String(Math.min(10, belge.sayfa));
      adet.value = String(Math.min(10, Math.max(1, belge.sayfa - 1)));
      adGirdi.value = pdfAdi(`${kok(belge.ad)}_kesit`);
      bos.hidden = true;
      dolu.hidden = false;
      izgara.ayarla(belge.boyutlar.map(([w, h], i) => ({ id: `s${i + 1}`, sayfa: i + 1, oran: w / h })));
      izgara.kaydir.scrollTop = 0;
      bildir('');
      tazele();
    } catch (e) { hataBildir(e, `${dosya.name}: `); }
  }

  async function kaydet() {
    iskelet.cekmece(false);
    const bu = kimlik(belge);
    if (mod === 'bol') {
      const n = belge.sayfa;
      const k = pdfAdi(adGirdi.value, 'bolum').slice(0, -4);
      const liste = await calistir('PDF bölünüyor', (o) => motor.istek('bol', { belge: bu, toplam: n, n: sayiOku(adet) }, o));
      const adlar = bolmeAdlari(k, liste.length);
      sonucGoster({ baslik: 'Dosyalar hazır', dosyalar: liste.map((veri, i) => ({ ad: adlar[i], veri })), aciklama: `${n} sayfa`, zipAdi: `${k}.zip` });
      return;
    }
    const sayfalar = [...sira];
    const veri = await calistir('PDF hazırlanıyor', (o) => motor.istek('kes', { belge: bu, sayfalar }, o));
    sonucGoster({ dosyalar: [{ ad: pdfAdi(adGirdi.value, 'kesit'), veri }], aciklama: `${sayfalar.length} sayfa` });
  }

  tazele();
  return { kok: iskelet, dosyalar: (f) => pdfBul(f, ac), isVar: () => !!belge };
}
