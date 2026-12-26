// Not Al: kalem, fosforlu, silgi, metin vurgusu, altı çizili, metin kutusu, yapışkan not.
// Notlar PDF'e standart açıklama olarak yazılır; yarım iş bu cihazda taslak olarak saklanır.
import {
  el, dugme, simgeDugme, alan, aracIskeleti, bosAlan, dosyaSec, kok, pdfAdi, pdfBul, yeniId,
  pencere, onay, calistir, sonucGoster, hataBildir, bildir, tuvaleBas,
} from './ui.js';
import { ikon } from './ikonlar.js';
import { motor, belgeOku, belgeBirak, kimlik } from './motor.js';
import { NotGorunum } from './not-gorunum.js';
import { satirla, SATIR, IC, YAPISKAN } from './not-geometri.js';
import * as taslak from './taslak.js';

const ANAHTAR = 'pdf-araclari.not';
const ARACLAR = [
  ['sec', 'Seç ve kaydır', 'el'], ['kalem', 'Kalem', 'kalem'], ['fosfor', 'Fosforlu kalem', 'fosfor'], ['silgi', 'Silgi', 'silgi'],
  ['vurgu', 'Metni vurgula', 'vurgu'], ['alti', 'Metnin altını çiz', 'alti'], ['metin', 'Metin kutusu', 'metin'], ['yapiskan', 'Yapışkan not', 'yapiskan'],
];
const AD = Object.fromEntries(ARACLAR.map(([a, b]) => [a, b]));
const KOYU = [['#111111', 'Siyah'], ['#1f4fd8', 'Mavi'], ['#d32f2f', 'Kırmızı'], ['#1b7f3b', 'Yeşil'], ['#7b2cbf', 'Mor']];
const ACIK = [['#ffd400', 'Sarı'], ['#7be04a', 'Yeşil'], ['#ff7ac0', 'Pembe'], ['#5cc8ff', 'Mavi'], ['#ff9f38', 'Turuncu']];
const RENK = { kalem: KOYU, alti: KOYU, metin: KOYU, fosfor: ACIK, vurgu: ACIK, yapiskan: ACIK };
const KALIN = { kalem: ['kalinlik', 'Kalınlık', 0.5, 12, 0.5], fosfor: ['kalinlik', 'Kalınlık', 4, 36, 1], metin: ['boy', 'Yazı boyu', 8, 48, 1] };
const ILK = {
  kalem: { renk: '#1f4fd8', kalinlik: 2 }, fosfor: { renk: '#ffd400', kalinlik: 14 }, silgi: {}, vurgu: { renk: '#ffd400' },
  alti: { renk: '#d32f2f' }, metin: { renk: '#111111', boy: 14 }, yapiskan: { renk: '#ffd400' },
};
const IPUCU = {
  sec: 'Not seçmek için dokunun, taşımak için seçip sürükleyin.',
  metin: 'Metnin başlayacağı yere dokunun.', yapiskan: 'Notun duracağı yere dokunun.',
  vurgu: 'Yazının üstünde sürükleyin.', alti: 'Yazının üstünde sürükleyin.', silgi: 'Üstünden geçtiğiniz çizginin tamamı silinir.',
};

let olcer;
const metinGenisligi = (yazi, boy) => {
  olcer ||= document.createElement('canvas').getContext('2d');
  olcer.font = '100px PANoto, sans-serif';
  return (olcer.measureText(yazi).width * boy) / 100;
};
let yaziTipi;
const yaziTipiYukle = () => {
  yaziTipi ||= new FontFace('PANoto', `url(${new URL('../fonts/NotoSans-PDF.ttf', import.meta.url).href})`).load()
    .then((f) => { document.fonts.add(f); }).catch((e) => { yaziTipi = null; throw e; });
  return yaziTipi;
};
const satirlaMetin = (n, en = n.kutu[2] - n.kutu[0]) => {
  const satirlar = satirla(n.yazi, en - 2 * IC, (s) => metinGenisligi(s, n.boy));
  const [x, y] = n.kutu;
  const { ozgun, ...kalan } = n; // artık kendi görünümümüzle yazılır
  return { ...kalan, satirlar, kutu: [x, y, x + en, y + 2 * IC + satirlar.length * SATIR * n.boy].map((v) => Math.round(v * 100) / 100) };
};

function tercihOku() {
  let k = {};
  try { k = JSON.parse(localStorage.getItem(ANAHTAR)) || {}; } catch { /* varsayılan */ }
  const ayar = {};
  for (const [a, v] of Object.entries(ILK)) {
    const g = k.ayar?.[a] || {};
    ayar[a] = { ...v };
    if (/^#[0-9a-f]{6}$/.test(g.renk)) ayar[a].renk = g.renk;
    if (KALIN[a]) {
      const [ad, , min, max] = KALIN[a];
      if (g[ad] >= min && g[ad] <= max) ayar[a][ad] = g[ad];
    }
  }
  return { ayar, kalemVar: k.kalemVar === true, parmakCiz: typeof k.parmakCiz === 'boolean' ? k.parmakCiz : true };
}

// Dosyadaki açıklamalar kendi sırasında, yeni notlar eklendikleri sırada durur (geri alınca da değişmez).
const siraNo = ([id, k]) => (k.indeks === null ? 1e9 + Number(id.slice(1)) : k.indeks);
const sirali = (kayitlar) => [...kayitlar].sort((a, b) => siraNo(a) - siraNo(b));

export function notKur() {
  const tercih = tercihOku();
  let belge = null;
  let yazici = null; // açık belgenin taslağı
  let asil = new Map(); // id → { sayfa, indeks, not }: dosyadaki açıklamalar
  let degisen = new Map(); // id → { sayfa, indeks, not|null }
  let okunan = new Map(); // sayfa → Promise
  let resimler = new Map(); // id → başka programın notunun özgün görünümü
  let geriL = [];
  let ileriL = [];
  let sayac = 0;
  let seciliId = null;
  let silinen = [];

  // ---- durum ----
  const gecerli = (id) => (degisen.has(id) ? degisen.get(id) : asil.get(id));
  const sayfaNotlari = (no) => {
    const l = [...asil].filter(([id, k]) => k.sayfa === no && !degisen.has(id));
    for (const x of degisen) if (x[1].sayfa === no && x[1].not) l.push(x);
    return sirali(l).map(([id, k]) => ({ id, not: k.not, ham: !degisen.has(id) }));
  };

  function koy(id, kayit) {
    if (kayit) degisen.set(id, kayit);
    else degisen.delete(id);
    yazici?.degisti(id);
  }
  /** islem: [{ id, once, sonra }]; ileri: yeniden yapma yönü */
  function uygula(islem, ileri = true) {
    const sayfalar = new Map();
    for (const { id, once, sonra } of ileri ? islem : [...islem].reverse()) {
      const [a, b] = ileri ? [once, sonra] : [sonra, once];
      koy(id, b);
      const k = a || b;
      const hamDegisti = asil.has(id) && !a !== !b; // PDF'in çizdiği açıklama gizlenecek ya da geri gelecek
      sayfalar.set(k.sayfa, sayfalar.get(k.sayfa) || hamDegisti);
    }
    const s = seciliId && gecerli(seciliId);
    if (seciliId && !s?.not) sec(null);
    else if (s) gorunum.secim(s.sayfa, seciliId, s.not);
    for (const [no, taban] of sayfalar) gorunum.notDegisti(no, taban);
    tazele();
  }
  function yap(islem) {
    geriL.push(islem);
    if (geriL.length > 300) geriL.shift();
    ileriL = [];
    uygula(islem);
  }
  const geriAl = () => { const i = geriL.pop(); if (i) { ileriL.push(i); uygula(i, false); } };
  const yinele = () => { const i = ileriL.pop(); if (i) { geriL.push(i); uygula(i); } };
  const kayitDegis = (id, not) => {
    const k = gecerli(id);
    const sonra = not || k.indeks !== null ? { sayfa: k.sayfa, indeks: k.indeks, not } : undefined;
    return { id, once: degisen.get(id), sonra };
  };
  function ekle(no, not) {
    const id = `n${(sayac += 1)}`;
    yap([{ id, once: undefined, sonra: { sayfa: no, indeks: null, not } }]);
    return id;
  }
  function sec(id) {
    seciliId = id;
    const k = id && gecerli(id);
    if (k?.not?.ozgun) ozgunResim(id); // taşırken hazır olsun
    gorunum.secim(k?.sayfa, id, k?.not);
    tazele();
  }

  /** no'dan başlayarak adet sayfanın dosyadaki notlarını (bir kez) okur. */
  function notlariOku(no, adet = 1) {
    const b = belge;
    const sayfalar = [];
    for (let i = no; i < Math.min(b.sayfa, no + adet); i += 1) if (!okunan.has(i)) sayfalar.push(i);
    if (sayfalar.length) {
      const is = motor.istek('notlar', { belge: kimlik(b), sayfalar }).then(async (l) => {
        if (l.flat().some((n) => n.tur === 'metin')) await yaziTipiYukle(); // satırlar yazı tipiyle ölçülür
        if (belge !== b) return;
        l.forEach((notlar, i) => {
          for (const { indeks, ...not } of notlar) {
            asil.set(`e${sayfalar[i]}-${indeks}`, { sayfa: sayfalar[i], indeks, not: not.tur === 'metin' && !not.ozgun ? satirlaMetin(not) : not });
          }
        });
      }).catch((e) => { if (belge === b) for (const i of sayfalar) okunan.delete(i); hataBildir(e); });
      for (const i of sayfalar) okunan.set(i, is);
    }
    return Promise.all(Array.from({ length: Math.min(b.sayfa, no + adet) - no }, (_, i) => okunan.get(no + i)));
  }

  /** Başka programın notunun özgün görünümü; ilk istekte yüklenir, gelince sayfa yeniden çizilir. */
  function ozgunResim(id) {
    if (!resimler.has(id)) {
      const b = belge;
      const { sayfa, indeks } = gecerli(id);
      resimler.set(id, null);
      motor.istek('notResmi', { belge: kimlik(b), sayfa, indeks }).then((g) => {
        if (belge !== b) return;
        const boylar = [document.createElement('canvas')];
        tuvaleBas(boylar[0], g);
        for (let t = boylar[0]; boylar.length < 4 && Math.min(t.width, t.height) > 16; t = boylar.at(-1)) {
          const y = el('canvas', { width: Math.ceil(t.width / 2), height: Math.ceil(t.height / 2) });
          y.getContext('2d').drawImage(t, 0, 0, y.width, y.height);
          boylar.push(y);
        }
        resimler.set(id, { boylar, kutu: g.kutu });
        gorunum.notDegisti(sayfa);
      }).catch((e) => { resimler.delete(id); hataBildir(e); });
    }
    return resimler.get(id);
  }

  // ---- görüntüleyici ----
  const gorunum = new NotGorunum({
    sayfaCiz: (no, gizli, olcek, bolge) => motor.istek('notSayfasi', { belge: kimlik(belge), sayfa: no, gizli, olcek, bolge }),
    notlar: sayfaNotlari,
    resim: ozgunResim,
    gizli: (no) => [...degisen.values()].filter((k) => k.sayfa === no && k.indeks !== null).map((k) => k.indeks),
    ayar: (a) => tercih.ayar[a],
    ekle,
    sil(ids) {
      const l = ids.map((id) => kayitDegis(id, null));
      silinen.push(...l);
      uygula(l);
    },
    silBitti() {
      if (silinen.length) { geriL.push(silinen); ileriL = []; }
      silinen = [];
      tazele();
    },
    sec: (no, id) => sec(id ?? null),
    dokunuldu: (s) => { if (s?.not.yazi !== undefined && !s.not.sabit) yaziDuzenle(s.id); },
    degistir: (id, not) => yap([kayitDegis(id, not)]),
    genislikVer: (n, en) => satirlaMetin(n, en),
    metinSec: (no, p, q) => motor.istek('metinSec', { belge: kimlik(belge), sayfa: no, p, q }),
    metinSecildi(no, tur, renk, dortlu) {
      if (dortlu.length) ekle(no, { tur, renk, dortlu });
      else bildir('Burada seçilebilir metin yok. Sayfa taranmış olabilir: önce “Metin Tanıma” ile okutun ya da fosforlu kalemi kullanın.');
    },
    dokun: (a, no, x, y) => (a === 'metin' ? metinEkle(no, x, y) : yapiskanEkle(no, x, y)).catch(hataBildir),
    kalemGeldi() {
      if (tercih.kalemVar) return;
      tercih.kalemVar = true;
      parmakAyarla(false);
      bildir('Kalem algılandı. Kalem yazar; parmak sayfayı kaydırır. Parmakla da çizmek için “Parmakla çiz”i açın.');
    },
    olcekDegisti: () => { olcekYazi.textContent = `%${Math.round((gorunum.olcek / gorunum.sigan()) * 100)}`; },
    sayfaDegisti: () => { tazele(); if (degisen.size) yazici?.planla(); },
    sayfaGorundu: (no) => notlariOku(no),
    hata: hataBildir,
  });

  // ---- yazı pencereleri ----
  function yaziSor(baslik, yazi, tur) {
    return new Promise((coz) => {
      const g = el('textarea', { rows: 5, value: yazi, maxLength: 4000, spellcheck: true });
      const not = el('p.not.hata', { role: 'status', hidden: true });
      let sonuc = null;
      const tamam = async () => {
        const v = g.value.replace(/\s+$/, '');
        if (!v) { d.close(); return; }
        if (tur === 'metin') { // yapışkan notta her karakter olur; sayfaya basılan yazı yazı tipinde bulunmalı
          try { await motor.istek('yaziDenetle', { yazi: v }); } catch (e) {
            not.textContent = e.message;
            not.hidden = false;
            g.focus();
            return;
          }
        }
        sonuc = v;
        d.close();
      };
      const d = pencere('yazi-sor', baslik, alan(tur === 'metin' ? 'Metin' : 'Not', g, not), el('.dugmeler', {},
        dugme('Vazgeç', null, () => d.close()), dugme('Tamam', null, () => tamam(), 'ana')));
      d.addEventListener('close', () => coz(sonuc));
      d.showModal();
      g.focus();
    });
  }
  async function metinEkle(no, x, y) {
    await yaziTipiYukle();
    const yazi = await yaziSor('Metin kutusu', '', 'metin');
    if (!yazi) return;
    const { renk, boy } = tercih.ayar.metin;
    const [w, h] = belge.boyutlar[no];
    const enUzun = Math.max(...yazi.split('\n').map((s) => metinGenisligi(s, boy))) + 2 * IC + 1;
    const en = Math.max(40, Math.min(enUzun, Math.max(120, w - x - 8), w - 8));
    const n = satirlaMetin({ tur: 'metin', renk, boy, yazi, kutu: [Math.max(4, Math.min(x, w - en - 4)), y - boy * 0.7, 0, 0] }, en);
    const kay = Math.max(0, n.kutu[3] - h + 4);
    const ust = Math.max(0, n.kutu[1] - kay);
    const id = ekle(no, { ...n, kutu: [n.kutu[0], ust, n.kutu[2], ust + n.kutu[3] - n.kutu[1]] });
    aracSec('sec');
    sec(id);
  }
  async function yapiskanEkle(no, x, y) {
    const yazi = await yaziSor('Yapışkan not', '', 'yapiskan');
    if (!yazi) return;
    const [w, h] = belge.boyutlar[no];
    const b = YAPISKAN;
    const [a, u] = [Math.max(1, Math.min(w - b - 1, x - b / 2)), Math.max(1, Math.min(h - b - 1, y - b / 2))].map((v) => Math.round(v * 100) / 100);
    const id = ekle(no, { tur: 'yapiskan', renk: tercih.ayar.yapiskan.renk, yazi, kutu: [a, u, a + b, u + b] });
    aracSec('sec');
    sec(id);
  }
  async function yaziDuzenle(id) {
    const { not } = gecerli(id);
    if (not.tur === 'metin') await yaziTipiYukle();
    const yazi = await yaziSor(AD[not.tur], not.yazi, not.tur);
    if (yazi && yazi !== not.yazi && gecerli(id)?.not) yap([kayitDegis(id, not.tur === 'metin' ? satirlaMetin({ ...not, yazi }) : { ...not, yazi })]);
  }

  // ---- araç çubukları ----
  const ad = el('b.kirp');
  const bilgi = el('span.soluk', { role: 'status' });
  const geriB = simgeDugme('Geri al', 'geri_al', geriAl);
  const ileriB = simgeDugme('Yinele', 'yinele', yinele);
  const olcekYazi = el('span.yazi');
  const sigB = el('button.btn.olcek', { type: 'button', 'aria-label': 'Genişliğe sığdır', onclick: () => gorunum.genislet() }, olcekYazi);
  const listeB = simgeDugme('Not listesi', 'liste', () => listeAc().catch(hataBildir));
  const parmakB = dugme('Parmakla çiz', 'parmak', () => {
    parmakAyarla(!tercih.parmakCiz);
    bildir(tercih.parmakCiz ? 'Parmakla çizim açık. Sayfayı iki parmakla kaydırın ve yakınlaştırın.' : 'Parmakla çizim kapalı. Parmak sayfayı kaydırır, kalem yazar.');
  }, 'parmak-d');
  const tamB = simgeDugme('Tam ekran', 'tam', () => tamEkran(!document.body.classList.contains('tam-ekran')));
  tamB.classList.add('tam-d');
  const aracB = ARACLAR.map(([a, y, i]) => {
    const b = simgeDugme(y, i, () => aracSec(a));
    b.dataset.arac = a;
    return b;
  });
  const renkler = el('.renkler', { role: 'group', 'aria-label': 'Renk' });
  const renkGirdi = el('input', { type: 'color', 'aria-label': 'Başka renk', onchange: () => ozellik({ renk: renkGirdi.value }) });
  const ozelRenk = el('label.renk.ozel', {}, ikon('arti', 18), renkGirdi);
  const kaydirici = el('input', { type: 'range', oninput: () => kaydirYaz(), onchange: () => ozellik({ [kaydirici.dataset.ad]: Number(kaydirici.value) }) });
  const kaydirCikis = el('output');
  const kaydirKutu = el('.kaydirici', {}, kaydirici, kaydirCikis);
  const duzenleB = dugme('Yazıyı düzenle', 'kalem', () => yaziDuzenle(seciliId));
  const silB = dugme('Sil', 'cop', () => yap([kayitDegis(seciliId, null)]));
  const ipucu = el('p.arac-ipucu', { role: 'status' });
  const ozellikler = el('.not-ozellik', {}, renkler, kaydirKutu, duzenleB, silB, ipucu);

  const dolu = el('.alan.not-alan', { hidden: true },
    el('.arac-cubuk', {},
      el('.dosya-bilgi', {}, ikon('pdf', 24), el('div', {}, ad, bilgi)),
      el('.dugme-grup', {}, geriB, ileriB, el('span.ayrac'),
        simgeDugme('Uzaklaştır', 'kucuk', () => gorunum.olcekle(gorunum.olcek / 1.25)), sigB,
        simgeDugme('Yakınlaştır', 'buyuk', () => gorunum.olcekle(gorunum.olcek * 1.25)), listeB, parmakB, tamB)),
    el('.arac-cubuk.ikinci.not-araclar', {}, el('.not-arac-grup', { role: 'group', 'aria-label': 'Not araçları' }, aracB)),
    ozellikler, gorunum.kok);

  // ---- başlangıç ekranı ----
  const sec1 = () => dosyaSec('application/pdf,.pdf').then(([f]) => f && ac(f));
  const taslakListe = el('ul.dosya-liste.taslaklar');
  const taslakKutu = el('section.kutu.taslak-kutu', { hidden: true }, el('h2', {}, 'Taslaklar'), taslakListe,
    el('p.not', {}, 'Taslaklar yalnız bu cihazda durur. Safari’de uzun süre açılmayan sitelerin verisi silinebilir; biten işi PDF olarak kaydedin. Uygulamayı ana ekrana eklemek bunu azaltır, ama Safari’deki taslaklar ana ekrandaki uygulamada görünmeyebilir: eklemeden önce PDF olarak kaydedin.'));
  const bosIc = bosAlan({
    ikonAdi: 'kalem', baslik: 'Bir PDF seçin', dugmeAdi: 'PDF seç', sec: sec1,
    metin: 'Kalemle ya da parmakla yazın, metni vurgulayın, not ekleyin. İşiniz bu cihazda kendiliğinden taslak olarak saklanır.',
  });
  const bos = el('.not-bos', {}, bosIc, taslakKutu);

  const kaydetBtn = dugme('Kaydet', 'paylas', () => kaydetSor().catch(hataBildir), 'ana');
  const kapatBtn = dugme('Belgeyi kapat', 'kapat', () => tekIs('kapat', kapat).catch(hataBildir), 'dar-simge');
  const iskelet = aracIskeleti({
    id: 'not', ad: 'Not Al', aciklama: 'PDF üzerine yazın, çizin, vurgulayın.', tur: 'tam', ust: [kapatBtn, kaydetBtn], alan: el('.alan-kap', {}, bos, dolu),
  });

  function tercihYaz() {
    try { localStorage.setItem(ANAHTAR, JSON.stringify(tercih)); } catch { /* özel sekme */ }
  }
  function parmakAyarla(acik) {
    tercih.parmakCiz = acik;
    gorunum.parmakCiz = acik;
    gorunum.dokunmaAyarla();
    parmakB.setAttribute('aria-pressed', String(acik));
    tercihYaz();
    tazele();
  }
  function tamEkran(acik) {
    document.body.classList.toggle('tam-ekran', acik);
    tamB.setAttribute('aria-pressed', String(acik));
    tamB.setAttribute('aria-label', acik ? 'Tam ekrandan çık' : 'Tam ekran');
  }
  function aracSec(a) {
    gorunum.aracAyarla(a);
    if (a !== 'sec' && seciliId) sec(null);
    if (a === 'metin') yaziTipiYukle().catch(() => {});
    tazele();
  }

  /** Seçili notun ya da (seçili not yoksa) aracın rengi ve kalınlığı */
  function ozellik(d) {
    const not = seciliId && gecerli(seciliId)?.not;
    const a = not ? not.tur : gorunum.arac;
    if (tercih.ayar[a]) { Object.assign(tercih.ayar[a], d); tercihYaz(); }
    if (not) {
      const { ozgun, ...y } = { ...not, ...d };
      yap([kayitDegis(seciliId, y.tur === 'metin' ? satirlaMetin(y) : y)]);
    } else tazele();
  }
  function kaydirYaz() {
    const v = Number(kaydirici.value);
    kaydirCikis.textContent = `${v.toLocaleString('tr-TR')} pt`;
    kaydirici.setAttribute('aria-valuetext', kaydirCikis.textContent);
    kaydirici.style.setProperty('--dolu', `${((v - kaydirici.min) / (kaydirici.max - kaydirici.min)) * 100}%`);
  }

  let paletTuru = '';
  function ozellikTazele() {
    const not = seciliId && gecerli(seciliId)?.not;
    const a = not ? not.tur : gorunum.arac;
    const deger = not || tercih.ayar[a] || {};
    const palet = !not?.sabit && RENK[a];
    renkler.hidden = !palet;
    if (palet) {
      if (paletTuru !== a) {
        paletTuru = a;
        renkler.replaceChildren(...palet.map(([r, y]) => {
          const d = el('button.renk', { type: 'button', 'aria-label': y, onclick: () => ozellik({ renk: r }) });
          d.style.setProperty('--renk', r);
          d.dataset.renk = r;
          return d;
        }), ozelRenk);
      }
      for (const d of renkler.querySelectorAll('button')) d.setAttribute('aria-pressed', String(d.dataset.renk === deger.renk));
      const hazir = palet.some(([r]) => r === deger.renk);
      ozelRenk.classList.toggle('secili', !hazir);
      ozelRenk.style.setProperty('--renk', hazir ? 'transparent' : deger.renk);
      renkGirdi.value = deger.renk;
    }
    const k = !not?.sabit && KALIN[a];
    kaydirKutu.hidden = !k;
    if (k) {
      const [ad_, etiket, min, max, adim] = k;
      Object.assign(kaydirici, { min, max, step: adim });
      kaydirici.value = deger[ad_];
      kaydirici.dataset.ad = ad_;
      kaydirici.setAttribute('aria-label', etiket);
      kaydirYaz();
    }
    duzenleB.hidden = not?.yazi === undefined || not.sabit === true;
    silB.hidden = !not;
    const parmakYok = !tercih.parmakCiz && !tercih.kalemVar && ['kalem', 'fosfor', 'silgi', 'vurgu', 'alti'].includes(a);
    const yardim = parmakYok ? 'Parmakla çizmek için “Parmakla çiz”i açın.' : IPUCU[a];
    ipucu.hidden = !!not && !not.sabit; // seçiliyken düzenle ve sil düğmeleri görünür
    ipucu.classList.toggle('uzun', !!not?.sabit);
    ipucu.replaceChildren(el('b', {}, AD[a]), not?.sabit ? '. Başka programda yapılmış; taşınır ve silinir, biçimi değişmez.' : yardim ? `. ${yardim}` : '');
  }

  let taslakYazi = '';
  function tazele() {
    iskelet.classList.toggle('bosta', !belge);
    kaydetBtn.hidden = !belge;
    kapatBtn.hidden = !belge;
    bos.hidden = !!belge;
    dolu.hidden = !belge;
    if (!belge) return;
    ad.textContent = belge.ad;
    bilgi.textContent = [`${(gorunum.sonNo ?? 0) + 1} / ${belge.sayfa}`, taslakYazi].filter(Boolean).join(' · ');
    geriB.disabled = !geriL.length;
    ileriB.disabled = !ileriL.length;
    for (const b of aracB) b.setAttribute('aria-pressed', String(b.dataset.arac === gorunum.arac));
    ozellikTazele();
  }

  // ---- taslak ----
  const TASLAK_YAZI = { yaziliyor: 'Taslak kaydediliyor', kayitli: 'Taslak bu cihazda kayıtlı', bos: '', hata: 'Taslak saklanamadı' };
  function taslakDurumu(d) {
    const hatali = taslakYazi === TASLAK_YAZI.hata;
    if (d === 'ayrildi') { bildir('Bu taslak başka bir sekmede değiştirildi. Buradaki notlarınız ayrı bir taslak olarak saklanıyor.'); return; }
    if (d === 'hata' && !hatali) bildir('Taslak bu cihaza kaydedilemedi; yer kalmamış olabilir. Uygulamayı kapatmadan önce Kaydet ile PDF alın.', 'hata');
    if (d === 'yaziliyor' && (hatali || !degisen.size)) return; // uyarı, yazma başarılana dek durur
    if (taslakYazi === TASLAK_YAZI[d]) return;
    taslakYazi = TASLAK_YAZI[d];
    if (belge) tazele();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) yazici?.acil(); });
  window.addEventListener('pagehide', () => yazici?.acil());

  async function taslaklariGoster() {
    let l = [];
    try {
      await taslak.toparla();
      l = await taslak.listele();
    } catch { /* depolama kapalı */ }
    taslakKutu.hidden = !l.length;
    taslakListe.replaceChildren(...l.map((t) => {
      const tarih = new Date(t.tarih).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      const surdur = dugme('Sürdür', null, () => {
        surdur.disabled = true; // çift dokunuş kendi kilidimize takılmasın
        tekIs(`t:${t.id}`, () => surdurTaslak(t.id)).catch(hataBildir).finally(() => { surdur.disabled = false; });
      });
      surdur.setAttribute('aria-label', `${t.ad} taslağını sürdür`);
      const sil = simgeDugme(`${t.ad} taslağını sil`, 'cop', async () => {
        if (!await onay('Taslak silinsin mi?', `“${t.ad}” üzerindeki ${t.adet} değişiklik bu cihazdan silinir. Asıl PDF dosyanız etkilenmez.`, 'Sil', true)) return;
        const birak = await taslak.kilitle(t.id, 500);
        if (!birak) { bildir('Bu taslak başka bir sekmede açık. Önce orada kapatın.', 'hata'); return; }
        await taslak.sil(t.id).finally(birak);
        taslaklariGoster();
      });
      return el('li', {}, el('span', {}, el('b.kirp', {}, t.ad), el('small', {}, `${t.kopya ? 'Kopya · ' : ''}${t.adet} değişiklik · ${tarih}`)), surdur, sil);
    }));
  }

  async function surdurTaslak(id, secilen = null) {
    const birak = await taslak.kilitle(id, 800);
    if (!birak && !await onay('Taslak başka bir sekmede açık', 'Aynı taslak iki sekmede birden düzenlenemez. O sekmede sürdürün ya da burada ayrı bir kopyasını açın; iki taslak birbirini değiştirmez.', 'Kopyasını aç')) return;
    try {
      const { kayit, dosya } = await taslak.oku(id); // liste eskimiş olabilir
      if (!kayit?.adet) {
        bildir('Bu taslak artık yok; başka bir sekmede silinmiş.', 'hata');
        birak?.();
        await taslaklariGoster();
        return;
      }
      let f = dosya || secilen;
      if (!f) {
        if (!await onay('PDF’i yeniden seçin', `Notlarınız duruyor, ama uygulama kapanmadan önce “${kayit.ad}” dosyasının kopyası saklanamamış. Aynı PDF’i seçin.`, 'PDF’i seç')) return;
        const ben = mesgul;
        mesgul = null; // eski Safari dosya seçiminden vazgeçildiğini bildirmez; kilit takılı kalmasın
        [f] = await dosyaSec('application/pdf,.pdf');
        if (mesgul) { bildir(SURUYOR, 'hata'); return; }
        mesgul = ben;
        if (!f) return;
        if (f.size !== kayit.boyut) { bildir(`Seçilen dosya “${kayit.ad}” ile aynı değil.`, 'hata'); return; }
      }
      await belgeAc(new File([f], kayit.ad, { type: 'application/pdf', lastModified: kayit.degistirme }), { kayit, birak });
    } finally { if (yazici?.birak !== birak) birak?.(); }
  }

  // ---- açma / kapama ----
  // Açma ve kapama eşzamansızdır; ikisi üst üste binerse arada çizilen notlar kaybolur. Bu yüzden dışarıdan
  // gelen her istek tekIs'ten geçer: biri sürerken gelen istek yapılmaz.
  const SURUYOR = 'Önceki belge işlemi sürüyor. Bitince yeniden deneyin.';
  let mesgul = null;
  async function tekIs(anahtar, is) {
    if (mesgul) {
      if (mesgul.anahtar !== anahtar) bildir(SURUYOR, 'hata'); // aynı düğmeye çift dokunuş sessizce geçilir
      return false;
    }
    const ben = { anahtar };
    mesgul = ben;
    try { return await is(); } finally { if (mesgul === ben) mesgul = null; }
  }
  const dosyaKimligi = (d) => `${d.name}|${d.size}|${d.lastModified}`;
  const ac = (dosya) => tekIs(dosyaKimligi(dosya), () => belgeAc(dosya)).catch((e) => hataBildir(e, `${dosya.name}: `));

  /** Yalnız tekIs içinden. t: { kayit, birak }; birak yoksa taslak başka sekmededir, kopyası açılır */
  async function belgeAc(dosya, t = null) {
    if (belge && !await kapat()) return;
    if (!t) {
      const eski = (await taslak.listele().catch(() => [])).find((x) => x.ad === dosya.name.normalize('NFC') && x.boyut === dosya.size && x.degistirme === dosya.lastModified);
      if (eski && await onay('Bu dosyanın taslağı var', `${eski.adet} değişiklik saklanmış. Kaldığınız yerden sürdürebilirsiniz.`, 'Taslağı sürdür')) { await surdurTaslak(eski.id, dosya); return; }
    }
    const yeni = await belgeOku(dosya);
    const k = t?.kayit;
    const id = t?.birak ? k.id : taslak.yeniTaslakId();
    const birak = t?.birak || await taslak.kilitle(id);
    // Okuma sürerken başka belge açılmışsa notları önce taslağa yazılır
    if (belge && !await kapat()) { belgeBirak(yeni); birak?.(); return; }
    belge = yeni;
    asil = new Map();
    degisen = new Map(k?.degisen || []);
    okunan = new Map();
    resimler = new Map();
    [geriL, ileriL, silinen, sayac, seciliId] = [[], [], [], k?.sayac || 0, null];
    taslakYazi = t?.birak ? TASLAK_YAZI.kayitli : '';
    yazici = new taslak.Yazici({
      id, birak, dosya, surum: t?.birak ? k.surum || 0 : 0, durum: taslakDurumu,
      kur: () => ({ ad: yeni.ad, boyut: yeni.boyut, degistirme: dosya.lastModified, sayfa: yeni.sayfa, konum: gorunum.sonNo ?? 0, sayac, kopya: k?.kopya || (!!t && !t.birak), degisen: [...degisen] }),
    });
    if ([...degisen.values()].some((k) => k.not?.tur === 'metin')) await yaziTipiYukle();
    bildir('');
    tazele();
    gorunum.parmakCiz = tercih.parmakCiz;
    gorunum.belge(belge.boyutlar);
    aracSec('kalem');
    if (k) gorunum.git(Math.min(k.konum || 0, belge.sayfa - 1));
    if (t && !t.birak) for (const n of degisen.keys()) yazici.degisti(n);
    yazici.yaz(); // PDF'in kopyası ilk notu beklemeden saklanır
    taslak.kalici();
    parmakB.setAttribute('aria-pressed', String(tercih.parmakCiz));
  }

  async function kapat() {
    if (taslakYazi === TASLAK_YAZI.hata && degisen.size && !await onay('Notlar kaybolacak', 'Taslak bu cihaza kaydedilemedi. Belgeyi kapatırsanız kaydetmediğiniz notlar silinir.', 'Yine de kapat', true)) return false;
    await yazici.kapat();
    yazici = null;
    if (degisen.size && taslakYazi === TASLAK_YAZI.kayitli) bildir('Notlarınız taslak olarak duruyor; “Taslaklar” listesinden sürdürebilirsiniz.');
    tamEkran(false);
    belgeBirak(belge);
    belge = null;
    gorunum.temizle();
    for (const r of resimler.values()) for (const t of r?.boylar || []) { t.width = 0; t.height = 0; }
    resimler = new Map();
    tazele();
    await taslaklariGoster();
    return true;
  }

  function notaGit(id, { sayfa, not }) {
    gorunum.git(sayfa, not.kutu?.[1] ?? not.cizgi?.[0][0][1] ?? not.dortlu[0][1]);
    aracSec('sec');
    sec(id);
  }

  // ---- not listesi (klavye ve ekran okuyucu için de tam erişim) ----
  async function listeAc() {
    const govde = el('.icerik.not-liste', { tabIndex: 0 }, el('p.soluk', {}, 'Sayfalar okunuyor.'));
    const d = pencere('liste-pencere', 'Notlar', govde, el('.dugmeler', {}, dugme('Kapat', null, () => d.close(), 'ana')));
    d.showModal();
    d.querySelector('.ana').focus();
    const b = belge;
    for (let i = 0; i < b.sayfa; i += 40) {
      await notlariOku(i, 40);
      if (belge !== b || !d.open) return;
    }
    const ciz = () => {
      const satir = [];
      for (let no = 0; no < b.sayfa; no += 1) {
        for (const { id, not } of sayfaNotlari(no)) {
          const git = el('button.not-git', { type: 'button', onclick: () => {
            d.close();
            notaGit(id, { sayfa: no, not });
          } }, el('i.renk-nokta'), el('span', {}, el('b', {}, AD[not.tur]), el('small', {}, `Sayfa ${no + 1}${not.yazi ? ` · ${not.yazi.replace(/\s+/g, ' ').slice(0, 60)}` : ''}`)));
          git.querySelector('i').style.setProperty('--renk', not.renk);
          satir.push(el('li', {}, git, simgeDugme(`${AD[not.tur]} notunu sil, sayfa ${no + 1}`, 'cop', () => { yap([kayitDegis(id, null)]); ciz(); })));
        }
      }
      govde.replaceChildren(satir.length ? el('ul.dosya-liste.duz', {}, satir) : el('p.soluk', {}, 'Bu belgede not yok.'));
    };
    ciz();
  }

  // ---- kaydetme ----
  async function kaydetSor() {
    const isim = yeniId('r');
    let duz = false;
    const adGirdi = el('input', { type: 'text', autocomplete: 'off', spellcheck: false, value: pdfAdi(`${kok(belge.ad)}_notlu`) });
    const secenek = (d, b, y) => el('label', {}, el('input', { type: 'radio', name: isim, checked: d === duz, 'aria-label': b, onchange: () => {
      duz = d;
      adGirdi.value = pdfAdi(`${kok(belge.ad)}_${d ? 'duz' : 'notlu'}`);
    } }), el('span', {}, el('b', {}, b), el('small', {}, y)));
    const d = pencere('not-kaydet', 'PDF olarak kaydet',
      el('fieldset.secenekler', { 'aria-label': 'Kayıt türü' },
        secenek(false, 'Düzenlenebilir notlar', 'Notlar standart PDF açıklaması olur; başka okuyucularda görünür ve yeniden açınca düzenlenir.'),
        secenek(true, 'Düzleştirilmiş kopya', 'Notlar sayfaya işlenir ve değiştirilemez. Yapışkan notun yalnız simgesi kalır, yazısı kopyada bulunmaz.')),
      alan('Dosya adı', adGirdi),
      el('.dugmeler', {}, dugme('Vazgeç', null, () => d.close()), dugme('PDF hazırla', null, () => { d.close(); kaydet(duz, adGirdi.value).catch(hataBildir); }, 'ana')));
    d.showModal();
    d.querySelector('.ana').focus();
  }
  async function kaydet(duz, dosyaAdi) {
    yazici.yaz();
    const kayitlar = sirali(degisen);
    const liste = kayitlar.map(([, k]) => k);
    let veri;
    try { veri = await calistir('Notlar kaydediliyor', (o) => motor.istek('notKaydet', { belge: kimlik(belge), degisen: liste, duz }, o)); } catch (e) {
      const sorunlu = kayitlar[e.ek?.sira]; // yazılamayan nota götür
      if (sorunlu) notaGit(...sorunlu);
      throw e;
    }
    sonucGoster({ baslik: duz ? 'Düz kopya hazır' : 'Notlu PDF hazır', dosyalar: [{ ad: pdfAdi(dosyaAdi, 'notlu'), veri }], aciklama: `${belge.sayfa} sayfa` });
  }

  // ---- klavye ----
  iskelet.addEventListener('keydown', (e) => {
    if (!belge || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const t = e.key.toLowerCase();
    if (ctrl && t === 'z') { e.preventDefault(); (e.shiftKey ? yinele : geriAl)(); } else if (ctrl && t === 'y') { e.preventDefault(); yinele(); } else if (ctrl && (t === '+' || t === '=')) { e.preventDefault(); gorunum.olcekle(gorunum.olcek * 1.25); } else if (ctrl && t === '-') { e.preventDefault(); gorunum.olcekle(gorunum.olcek / 1.25); } else if (seciliId && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); yap([kayitDegis(seciliId, null)]); } else if (e.key === 'Escape') { if (seciliId) sec(null); else tamEkran(false); }
  });

  tazele();
  taslaklariGoster();
  return {
    kok: iskelet,
    dosyalar: (f) => pdfBul(f, ac),
    /** Başka bölümden gelen PDF'i açar; açık belge varsa önce sorar. → açıldı mı. Açılamayan dosyada hata verir. */
    disaridan: (dosya) => tekIs(dosyaKimligi(dosya), async () => {
      if (belge) {
        const soru = degisen.size ? `Not Al’da “${belge.ad}” açık. O belge kapanır, notlarınız taslak olarak saklanır.` : `Not Al’da “${belge.ad}” açık. O belge kapanır.`;
        if (!await onay('Açık belge kapansın mı?', soru, 'Kapat ve aç') || !await kapat()) return false;
      }
      await belgeAc(dosya);
      return !!belge;
    }),
    isVar: () => !!belge && degisen.size > 0,
    gizlen: () => tamEkran(false),
    gorunur: () => { if (!belge) taslaklariGoster(); },
  };
}
