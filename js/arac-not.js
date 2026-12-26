// Not Al: kalem, fosforlu, silgi, metin vurgusu, altı çizili, metin kutusu, yapışkan not.
// Notlar PDF'e standart açıklama olarak yazılır; yarım iş bu cihazda taslak olarak saklanır.
import {
  el, dugme, simgeDugme, alan, aracIskeleti, bosAlan, dosyaSec, kok, pdfAdi, pdfBul, yeniId,
  pencere, onay, calistir, sonucGoster, hataBildir, bildir,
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
  yaziTipi ||= new FontFace('PANoto', `url(${new URL('../fonts/NotoSans-PDF.ttf', import.meta.url).href})`).load().then((f) => { document.fonts.add(f); });
  return yaziTipi;
};
const satirlaMetin = (n, en = n.kutu[2] - n.kutu[0]) => {
  const satirlar = satirla(n.yazi, en - 2 * IC, (s) => metinGenisligi(s, n.boy));
  const [x, y] = n.kutu;
  return { ...n, satirlar, kutu: [x, y, x + en, y + 2 * IC + satirlar.length * SATIR * n.boy].map((v) => Math.round(v * 100) / 100) };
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
  let taslakId = null;
  let dosyaYazildi = false;
  let asil = new Map(); // id → { sayfa, indeks, not }: dosyadaki açıklamalar
  let degisen = new Map(); // id → { sayfa, indeks, not|null }
  let okunan = new Map(); // sayfa → Promise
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
    taslakSonra();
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
    gorunum.secim(k?.sayfa, id, k?.not);
    tazele();
  }

  function notlariOku(no) {
    if (!okunan.has(no)) {
      const b = belge;
      okunan.set(no, motor.istek('notlar', { belge: kimlik(b), sayfa: no }).then((l) => {
        if (belge !== b) return;
        for (const n of l) {
          const { indeks, ...not } = n;
          asil.set(`e${no}-${indeks}`, { sayfa: no, indeks, not: not.tur === 'metin' ? satirlaMetin(not) : not });
        }
      }).catch((e) => { okunan.delete(no); hataBildir(e); }));
    }
    return okunan.get(no);
  }

  // ---- görüntüleyici ----
  const gorunum = new NotGorunum({
    sayfaCiz: (no, gizli, olcek, bolge) => motor.istek('notSayfasi', { belge: kimlik(belge), sayfa: no, gizli, olcek, bolge }),
    notlar: sayfaNotlari,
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
    dokunuldu: (s) => { if (s?.not.yazi !== undefined) yaziDuzenle(s.id); },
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
    sayfaDegisti: () => { tazele(); taslakSonra(true); },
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
    el('p.not', {}, 'Taslaklar yalnız bu cihazda durur. Safari’de uzun süre açılmayan sitelerin verisi silinebilir; uygulamayı ana ekrana ekleyin ve biten işi PDF olarak kaydedin.'));
  const bosIc = bosAlan({
    ikonAdi: 'kalem', baslik: 'Bir PDF seçin', dugmeAdi: 'PDF seç', sec: sec1,
    metin: 'Kalemle ya da parmakla yazın, metni vurgulayın, not ekleyin. İşiniz bu cihazda kendiliğinden taslak olarak saklanır.',
  });
  const bos = el('.not-bos', {}, bosIc, taslakKutu);

  const kaydetBtn = dugme('Kaydet', 'paylas', () => kaydetSor().catch(hataBildir), 'ana');
  const kapatBtn = dugme('Belgeyi kapat', 'kapat', () => kapat().catch(hataBildir), 'dar-simge');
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
      const y = { ...not, ...d };
      yap([kayitDegis(seciliId, d.boy ? satirlaMetin(y) : y)]);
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
    const palet = RENK[a];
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
    const k = KALIN[a];
    kaydirKutu.hidden = !k;
    if (k) {
      const [ad_, etiket, min, max, adim] = k;
      Object.assign(kaydirici, { min, max, step: adim });
      kaydirici.value = deger[ad_];
      kaydirici.dataset.ad = ad_;
      kaydirici.setAttribute('aria-label', etiket);
      kaydirYaz();
    }
    duzenleB.hidden = not?.yazi === undefined || !not;
    silB.hidden = !not;
    const parmakYok = !tercih.parmakCiz && !tercih.kalemVar && ['kalem', 'fosfor', 'silgi', 'vurgu', 'alti'].includes(a);
    const yardim = parmakYok ? 'Parmakla çizmek için “Parmakla çiz”i açın.' : IPUCU[a];
    ipucu.hidden = !!not; // seçiliyken düzenle ve sil düğmeleri görünür
    ipucu.replaceChildren(el('b', {}, AD[a]), yardim ? `. ${yardim}` : '');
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
  let taslakZaman;
  let yaziliyor = Promise.resolve();
  function taslakSonra(yalnizKonum = false) {
    if (!belge || (yalnizKonum && !dosyaYazildi)) return;
    clearTimeout(taslakZaman);
    if (!yalnizKonum && taslakYazi !== 'Taslak saklanamadı') { taslakYazi = 'Taslak kaydediliyor'; tazele(); }
    taslakZaman = setTimeout(taslakYaz, 500);
  }
  function taslakYaz() {
    clearTimeout(taslakZaman);
    taslakZaman = null;
    if (!belge) return yaziliyor;
    const b = belge;
    const id = taslakId;
    const liste = [...degisen];
    const kayit = {
      id, ad: b.ad, boyut: b.boyut, degistirme: b.dosya.lastModified, sayfa: b.sayfa, tarih: Date.now(), konum: gorunum.sonNo ?? 0, sayac,
      adet: liste.length, degisen: liste,
    };
    yaziliyor = yaziliyor.then(async () => {
      try {
        if (!liste.length) {
          if (dosyaYazildi) { await taslak.sil(id); dosyaYazildi = false; }
          taslakYazi = '';
        } else {
          if (!dosyaYazildi) { await taslak.dosyaYaz(id, b.dosya); dosyaYazildi = true; taslak.kalici(); }
          await taslak.yaz(kayit);
          taslakYazi = 'Taslak bu cihazda kayıtlı';
        }
      } catch (e) {
        console.warn('Taslak yazılamadı:', e);
        if (taslakYazi !== 'Taslak saklanamadı') bildir('Taslak bu cihaza kaydedilemedi; yer kalmamış olabilir. Uygulamayı kapatmadan önce Kaydet ile PDF alın.', 'hata');
        taslakYazi = 'Taslak saklanamadı';
      }
      if (belge === b) tazele();
    });
    return yaziliyor;
  }
  const hemenYaz = () => { if (taslakZaman) taslakYaz(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) hemenYaz(); });
  window.addEventListener('pagehide', hemenYaz);

  async function taslaklariGoster() {
    let l = [];
    try { l = await taslak.listele(); } catch { /* depolama kapalı */ }
    taslakKutu.hidden = !l.length;
    taslakListe.replaceChildren(...l.map((t) => {
      const tarih = new Date(t.tarih).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      const surdur = dugme('Sürdür', null, () => surdurTaslak(t).catch(hataBildir));
      surdur.setAttribute('aria-label', `${t.ad} taslağını sürdür`);
      const sil = simgeDugme(`${t.ad} taslağını sil`, 'cop', async () => {
        if (!await onay('Taslak silinsin mi?', `“${t.ad}” üzerindeki ${t.adet} değişiklik bu cihazdan silinir. Asıl PDF dosyanız etkilenmez.`, 'Sil', true)) return;
        await taslak.sil(t.id);
        taslaklariGoster();
      });
      return el('li', {}, el('span', {}, el('b.kirp', {}, t.ad), el('small', {}, `${t.adet} değişiklik · ${tarih}`)), surdur, sil);
    }));
  }

  async function surdurTaslak(t) {
    const f = await taslak.dosyaOku(t.id);
    if (!f) { bildir('Bu taslağın dosyası bulunamadı.', 'hata'); return; }
    const dosya = new File([f], t.ad, { type: 'application/pdf', lastModified: t.degistirme });
    await ac(dosya, t);
  }

  // ---- açma / kapama ----
  async function ac(dosya, t = null) {
    try {
      if (belge) { if (!await kapat()) return; }
      if (!t) {
        const eski = (await taslak.listele().catch(() => [])).find((x) => x.ad === dosya.name.normalize('NFC') && x.boyut === dosya.size && x.degistirme === dosya.lastModified);
        if (eski && await onay('Bu dosyanın taslağı var', `${eski.adet} değişiklik saklanmış. Kaldığınız yerden sürdürebilirsiniz.`, 'Taslağı sürdür')) { await surdurTaslak(eski); return; }
      }
      const yeni = await belgeOku(dosya);
      belge = yeni;
      taslakId = t?.id || `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      dosyaYazildi = !!t;
      asil = new Map();
      degisen = new Map(t?.degisen || []);
      okunan = new Map();
      [geriL, ileriL, silinen, sayac, seciliId] = [[], [], [], t?.sayac || 0, null];
      taslakYazi = t ? 'Taslak bu cihazda kayıtlı' : '';
      if ([...degisen.values()].some((k) => k.not?.tur === 'metin')) await yaziTipiYukle();
      bildir('');
      tazele();
      gorunum.parmakCiz = tercih.parmakCiz;
      gorunum.belge(belge.boyutlar);
      aracSec('kalem');
      if (t) gorunum.git(Math.min(t.konum || 0, belge.sayfa - 1));
      parmakB.setAttribute('aria-pressed', String(tercih.parmakCiz));
    } catch (e) { hataBildir(e, `${dosya.name}: `); }
  }

  async function kapat() {
    if (taslakYazi === 'Taslak saklanamadı' && degisen.size && !await onay('Notlar kaybolacak', 'Taslak bu cihaza kaydedilemedi. Belgeyi kapatırsanız kaydetmediğiniz notlar silinir.', 'Yine de kapat', true)) return false;
    if (taslakZaman) taslakYaz();
    await yaziliyor;
    if (degisen.size && taslakYazi === 'Taslak bu cihazda kayıtlı') bildir('Notlarınız taslak olarak duruyor; “Taslaklar” listesinden sürdürebilirsiniz.');
    tamEkran(false);
    belgeBirak(belge);
    belge = null;
    gorunum.temizle();
    tazele();
    await taslaklariGoster();
    return true;
  }

  // ---- not listesi (klavye ve ekran okuyucu için de tam erişim) ----
  async function listeAc() {
    const govde = el('.icerik.not-liste', { tabIndex: 0 }, el('p.soluk', {}, 'Sayfalar okunuyor.'));
    const d = pencere('liste-pencere', 'Notlar', govde, el('.dugmeler', {}, dugme('Kapat', null, () => d.close(), 'ana')));
    d.showModal();
    d.querySelector('.ana').focus();
    const b = belge;
    for (let i = 0; i < b.sayfa; i += 1) {
      await notlariOku(i);
      if (belge !== b || !d.open) return;
    }
    const ciz = () => {
      const satir = [];
      for (let no = 0; no < b.sayfa; no += 1) {
        for (const { id, not } of sayfaNotlari(no)) {
          const git = el('button.not-git', { type: 'button', onclick: () => {
            d.close();
            gorunum.git(no, not.kutu?.[1] ?? not.cizgi?.[0][0][1] ?? not.dortlu[0][1]);
            aracSec('sec');
            sec(id);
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
    taslakYaz();
    const liste = sirali(degisen).map(([, k]) => k);
    const veri = await calistir('Notlar kaydediliyor', (o) => motor.istek('notKaydet', { belge: kimlik(belge), degisen: liste, duz }, o));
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
    isVar: () => !!belge && degisen.size > 0,
    gizlen: () => tamEkran(false),
    gorunur: () => { if (!belge) taslaklariGoster(); },
  };
}
