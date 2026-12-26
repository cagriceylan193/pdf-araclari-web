// PDF işlemleri. Arayüzden bağımsızdır: tarayıcıda Web Worker'da, testlerde Node'da çalışır.
import * as mupdf from '../vendor/mupdf/mupdf.js';
import { bolmeAraliklari } from './sayfa-ifadesi.js';
import { yerlesim } from './filigran-yerlesim.js';
import { jpegOku } from './jpeg.js';

mupdf.setLog(null);

export const KAYIT = 'garbage=3,compress,compress-images,compress-fonts';
const RGB = mupdf.ColorSpace.DeviceRGB;
const M = mupdf.Matrix;

export class PdfHatasi extends Error {
  constructor(mesaj, tur = 'hata', ek = undefined) {
    super(mesaj);
    this.tur = tur;
    this.ek = ek;
  }
}

let yaziVerisi = null;
let yazi = null;
export function yaziTipiKur(baytlar) {
  yaziVerisi = baytlar;
  yazi = null;
}
export function yaziTipi() {
  if (!yazi) {
    if (!yaziVerisi) throw new PdfHatasi('Yazı tipi yüklenemedi.');
    yazi = new mupdf.Font('NotoSans', yaziVerisi);
  }
  return yazi;
}

// ---------------------------------------------------------------------------
// Açma
// ---------------------------------------------------------------------------
const TUM_IZINLER = ['print', 'copy', 'edit', 'annotate', 'form', 'assemble'];

const sifreliMi = (doc) => ![undefined, '', 'None'].includes(doc.getMetaData('encryption'));
const kisitliMi = (doc) => sifreliMi(doc) && !TUM_IZINLER.every((i) => doc.hasPermission(i));

/** kaynak: Uint8Array ya da mupdf.Stream. Şifreli belge de açılır; çağıran denetler. */
export function hamAc(kaynak) {
  let doc;
  try {
    doc = mupdf.Document.openDocument(kaynak, 'application/pdf');
  } catch {
    throw new PdfHatasi('Dosya açılamadı. Bozuk ya da PDF olmayan bir dosya olabilir.', 'bozuk');
  }
  if (!doc.isPDF()) {
    doc.destroy();
    throw new PdfHatasi('Bu dosya PDF değil.', 'bozuk');
  }
  return doc;
}

/** Yalnız işlenebilen (şifresiz, kısıtsız, sayfası olan) belgeyi açar. */
export function belgeAc(kaynak) {
  const doc = hamAc(kaynak);
  if (doc.needsPassword()) {
    doc.destroy();
    throw new PdfHatasi('Bu PDF şifreli. Önce “PDF Şifrele” bölümünde şifresini kaldırın.', 'sifreli');
  }
  if (kisitliMi(doc)) {
    doc.destroy();
    throw new PdfHatasi('Bu PDF, sahibi tarafından kısıtlanmış. “PDF Şifrele” bölümünde sahip şifresiyle kaldırabilirsiniz.', 'kisitli');
  }
  let n = 0;
  try { n = doc.countPages(); } catch { /* aşağıda bildirilir */ }
  if (n < 1) {
    doc.destroy();
    throw new PdfHatasi('Dosyada okunabilen sayfa yok. Dosya bozuk olabilir.', 'bozuk');
  }
  return doc;
}

const sayiOku = (o, yedek) => (o.isNumber() ? o.asNumber() : yedek);

/** Sayfaların görünen (kırpılmış, döndürülmüş) boyutları, pt. */
export function belgeBilgisi(doc) {
  const boyutlar = [];
  for (let i = 0, n = doc.countPages(); i < n; i += 1) {
    try {
      const s = doc.loadPage(i);
      const [x0, y0, x1, y1] = s.getBounds();
      s.destroy();
      boyutlar.push([Math.max(1, x1 - x0), Math.max(1, y1 - y0)]);
    } catch {
      boyutlar.push([595, 842]);
    }
  }
  return { sayfa: boyutlar.length, boyutlar };
}

// ---------------------------------------------------------------------------
// Çizim
// ---------------------------------------------------------------------------
/** Pixmap → ImageData düzeninde RGBA. */
export function pikseller(pm) {
  const w = pm.getWidth();
  const h = pm.getHeight();
  const n = pm.getNumberOfComponents();
  const adim = pm.getStride();
  const ham = pm.getPixels();
  const piksel = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, d = 0; y < h; y += 1) {
    for (let x = 0, k = y * adim; x < w; x += 1, k += n, d += 4) {
      if (n === 4) {
        const a = ham[k + 3];
        if (a) { // mupdf renkleri alfayla çarpılmış verir
          piksel[d] = (ham[k] * 255) / a;
          piksel[d + 1] = (ham[k + 1] * 255) / a;
          piksel[d + 2] = (ham[k + 2] * 255) / a;
          piksel[d + 3] = a;
        }
      } else {
        piksel[d] = ham[k];
        piksel[d + 1] = ham[k + 1];
        piksel[d + 2] = ham[k + 2];
        piksel[d + 3] = 255;
      }
    }
  }
  return { w, h, piksel };
}

/** 0 tabanlı sayfanın görüntüsü; uzun ya da kısa kenar değil, en genişliği verilir. */
export function sayfaGoruntusu(doc, no, en, enCokPiksel = 12e6) {
  const s = doc.loadPage(no);
  try {
    const [x0, y0, x1, y1] = s.getBounds();
    const w = Math.max(1, x1 - x0);
    const h = Math.max(1, y1 - y0);
    const o = Math.min(en / w, Math.sqrt(enCokPiksel / (w * h)));
    const pm = s.toPixmap(M.scale(o, o), RGB, false, true);
    try { return pikseller(pm); } finally { pm.destroy(); }
  } finally {
    s.destroy();
  }
}

export function kaydet(doc, secenek = KAYIT) {
  const tampon = doc.saveToBuffer(secenek);
  try { return tampon.asUint8Array().slice(); } finally { tampon.destroy(); }
}

// ---------------------------------------------------------------------------
// Sayfaların üstüne içerik koyma
// ---------------------------------------------------------------------------
/** İçerik akışındaki kapanmamış q ve fazladan Q sayısı: [fazlaQ, acikq]. */
export function qDengesi(v) {
  let acik = 0;
  let fazla = 0;
  let i = 0;
  const n = v.length;
  const bosluk = (c) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
  const ayrac = (c) => bosluk(c) || c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93
    || c === 123 || c === 125 || c === 47 || c === 37;
  while (i < n) {
    const c = v[i];
    if (bosluk(c)) { i += 1; } else if (c === 37) { // %
      while (i < n && v[i] !== 10 && v[i] !== 13) i += 1;
    } else if (c === 40) { // ( metin )
      let derin = 1;
      i += 1;
      while (i < n && derin) {
        if (v[i] === 92) i += 1;
        else if (v[i] === 40) derin += 1;
        else if (v[i] === 41) derin -= 1;
        i += 1;
      }
    } else if (c === 60 && v[i + 1] !== 60) { // <hex>
      while (i < n && v[i] !== 62) i += 1;
      i += 1;
    } else if (c === 47) { // /Ad
      i += 1;
      while (i < n && !ayrac(v[i])) i += 1;
    } else if (ayrac(c)) { i += 1; } else {
      const b = i;
      while (i < n && !ayrac(v[i])) i += 1;
      const uz = i - b;
      if (uz === 1 && c === 113) acik += 1;
      else if (uz === 1 && c === 81) { if (acik) acik -= 1; else fazla += 1; } else if (uz === 2 && c === 73 && v[b + 1] === 68) { // satır içi resim: ID … EI
        i += 1;
        while (i < n && !(v[i] === 69 && v[i + 1] === 73 && bosluk(v[i - 1]) && (i + 2 >= n || bosluk(v[i + 2])))) i += 1;
        i += 2;
      }
    }
  }
  return [fazla, acik];
}

function sayfaIcerigi(sayfa) {
  const c = sayfa.get('Contents');
  const liste = [];
  if (c.isStream()) liste.push(c);
  else if (c.isArray()) for (let i = 0; i < c.length; i += 1) if (c.get(i).isStream()) liste.push(c.get(i));
  return liste;
}

/** Görünen sayfanın üstüne form nesnesi koyar. Form koordinatları: sol alt 0,0; y yukarı; pt. */
export function ustuneKoy(doc, no, formVer) {
  const s = doc.loadPage(no);
  try {
    const nesne = s.getObject();
    const [x0, y0, x1, y1] = s.getBounds();
    const h = y1 - y0;
    const matris = M.concat([1, 0, 0, -1, x0, y0 + h], M.invert(s.getTransform()));
    const form = formVer(x1 - x0, h, matris);
    if (!form) return;

    let kaynak = nesne.getInheritable('Resources');
    if (!kaynak.isDictionary()) {
      kaynak = doc.newDictionary();
    }
    if (!nesne.get('Resources').isDictionary()) nesne.put('Resources', kaynak);
    let xo = kaynak.get('XObject');
    if (!xo.isDictionary()) {
      xo = doc.newDictionary();
      kaynak.put('XObject', xo);
      xo = kaynak.get('XObject');
    }
    let ad = `PA${form.asIndirect()}`;
    while (!xo.get(ad).isNull() && xo.get(ad).asIndirect() !== form.asIndirect()) ad += 'x';
    xo.put(ad, form);

    // Açık kalmış q ya da fazladan Q üstteki içeriği kaydırmasın.
    const eski = sayfaIcerigi(nesne);
    const parcalar = [];
    for (const a of eski) {
      try {
        const b = a.readStream();
        parcalar.push(b.asUint8Array().slice(), new Uint8Array([10]));
        b.destroy();
      } catch { /* okunamayan parça çizilmez de */ }
    }
    const hepsi = new Uint8Array(parcalar.reduce((t, p) => t + p.length, 0));
    let y = 0;
    for (const p of parcalar) { hepsi.set(p, y); y += p.length; }
    const [fazla, acik] = qDengesi(hepsi);
    const yeni = doc.newArray();
    yeni.push(doc.addStream('q '.repeat(fazla + 1), {}));
    for (const a of eski) yeni.push(a);
    yeni.push(doc.addStream(`\n${'Q '.repeat(acik + 1)}q /${ad} Do Q\n`, {}));
    nesne.put('Contents', yeni);
    s.update();
  } finally {
    s.destroy();
  }
}

export const s4 = (x) => (Math.round(x * 1e4) / 1e4).toString().replace(/e.*/, '');
const cm = (m) => `${m.map((x) => (Math.abs(x) < 1e-7 ? 0 : Number(x.toFixed(6)))).join(' ')} cm`;

export function formEkle(doc, kutu, icerik, kaynaklar, ek = {}) {
  return doc.addStream(icerik, {
    Type: 'XObject', Subtype: 'Form', BBox: kutu, Resources: kaynaklar, ...ek,
  });
}

/** Metni yazı tipinin glif numaralarına çevirir; bulunmayan karakterde hata verir. */
export function glifler(metin) {
  const f = yaziTipi();
  const sonuc = [];
  for (const k of metin.normalize('NFC')) {
    const g = f.encodeCharacter(k.codePointAt(0));
    if (!g) throw new PdfHatasi(`“${k}” karakteri kullanılan yazı tipinde yok. Harf, rakam ve noktalama kullanın.`, 'karakter');
    sonuc.push({ g, en: f.advanceGlyph(g), u: k.codePointAt(0) });
  }
  return sonuc;
}

export const onalti = (g) => g.map((x) => x.g.toString(16).padStart(4, '0')).join('');

/** Metnin gerçekten boyanan kutusu (1 punto için). Tam ortalama bunun üzerinden yapılır. */
function murekkep(gl) {
  const f = yaziTipi();
  const en = gl.reduce((t, x) => t + x.en, 0);
  const b = Math.min(100, 4000 / Math.max(en, 1));
  const W = Math.ceil(en * b + b);
  const H = Math.ceil(b * 2.2);
  const pm = new mupdf.Pixmap(mupdf.ColorSpace.DeviceGray, [0, 0, W, H], false);
  pm.clear(255);
  const t = new mupdf.Text();
  let x = b / 2;
  const taban = b * 1.5;
  for (const k of gl) {
    t.showGlyph(f, [b, 0, 0, -b, x, taban], k.g, k.u);
    x += k.en * b;
  }
  const d = new mupdf.DrawDevice(M.identity, pm);
  d.fillText(t, M.identity, mupdf.ColorSpace.DeviceGray, [0], 1);
  d.close();
  const p = pm.getPixels();
  const adim = pm.getStride();
  let [x0, y0, x1, y1] = [W, H, -1, -1];
  for (let j = 0; j < H; j += 1) {
    for (let i = 0; i < W; i += 1) {
      if (p[j * adim + i] < 128) {
        if (i < x0) x0 = i;
        if (i > x1) x1 = i;
        if (j < y0) y0 = j;
        if (j > y1) y1 = j;
      }
    }
  }
  d.destroy();
  t.destroy();
  pm.destroy();
  if (x1 < 0) return null;
  return { x0: (x0 - b / 2) / b, x1: (x1 + 1 - b / 2) / b, y0: (taban - y1 - 1) / b, y1: (taban - y0) / b };
}

// ---------------------------------------------------------------------------
// Filigran
// ---------------------------------------------------------------------------
/**
 * ayar: { tur:'metin'|'logo', metin, boyut (pt), renk '#rrggbb', opaklik 0..1, aci (derece, saat
 * yönünün tersi), mod:'tek'|'doseme', logo (PNG/JPEG baytları), logoOran (sayfa genişliğine oran) }
 */
export function filigranHazirla(doc, ayar) {
  const opaklik = Math.min(1, Math.max(0, ayar.opaklik));
  const gs = doc.addObject({ Type: 'ExtGState', ca: opaklik, CA: opaklik });
  let damga; // (sayfa genişliği) → { nesne, dw, dh, olcek }
  if (ayar.tur === 'logo') {
    if (!ayar.logo) throw new PdfHatasi('Logo seçilmedi.');
    let im;
    try { im = new mupdf.Image(ayar.logo); } catch { throw new PdfHatasi('Logo açılamadı.'); }
    const oran = im.getHeight() / im.getWidth();
    const nesne = doc.addImage(im);
    im.destroy();
    const form = formEkle(doc, [0, 0, 1, oran], `q 1 0 0 ${s4(oran)} 0 0 cm /R Do Q`, { XObject: { R: nesne } });
    damga = (w) => ({ form, dw: w * ayar.logoOran, dh: w * ayar.logoOran * oran, k: w * ayar.logoOran });
  } else {
    const metin = (ayar.metin || '').trim();
    if (!metin) throw new PdfHatasi('Filigran metnini yazın.');
    const gl = glifler(metin);
    const m = murekkep(gl);
    if (!m) throw new PdfHatasi('Filigran metnini yazın.');
    const pay = 0.1;
    const en = m.x1 - m.x0 + 2 * pay;
    const boy = m.y1 - m.y0 + 2 * pay;
    const renk = [1, 3, 5].map((i) => s4(parseInt(ayar.renk.slice(i, i + 2), 16) / 255)).join(' ');
    const form = formEkle(
      doc,
      [0, 0, en, boy],
      `BT ${renk} rg /F 1 Tf ${s4(pay - m.x0)} ${s4(pay - m.y0)} Td <${onalti(gl)}> Tj ET`,
      { Font: { F: doc.addFont(yaziTipi()) } },
    );
    damga = () => ({ form, dw: en * ayar.boyut, dh: boy * ayar.boyut, k: ayar.boyut });
  }

  const onbellek = new Map(); // aynı boyuttaki sayfalar içeriği paylaşır
  return (w, h, matris) => {
    const anahtar = `${w.toFixed(1)}x${h.toFixed(1)}`;
    let ic = onbellek.get(anahtar);
    if (!ic) {
      const { form, dw, dh, k } = damga(w);
      const y = yerlesim({ w, h, dw, dh, aci: ayar.aci, mod: ayar.mod });
      const o = k * y.olcek;
      const t = (ayar.aci * Math.PI) / 180;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      const [ox, oy] = [(-dw * y.olcek) / 2, (-dh * y.olcek) / 2];
      const satirlar = y.merkezler.map(([X, Y]) => `q ${cm([
        o * c, o * s, -o * s, o * c, X + ox * c - oy * s, Y + ox * s + oy * c,
      ])} /D Do Q`);
      ic = formEkle(doc, [0, 0, w, h], satirlar.join('\n'), { XObject: { D: form } }, {
        Group: { S: 'Transparency', CS: 'DeviceRGB', I: true },
      });
      onbellek.set(anahtar, ic);
    }
    return formEkle(doc, [0, 0, w, h], '/G gs /I Do', { ExtGState: { G: gs }, XObject: { I: ic } }, { Matrix: matris });
  };
}

export function filigranla(doc, ayar, ilerleme) {
  const formVer = filigranHazirla(doc, ayar);
  const n = doc.countPages();
  for (let i = 0; i < n; i += 1) {
    ustuneKoy(doc, i, formVer);
    ilerleme?.((0.9 * (i + 1)) / n, `${i + 1} / ${n} sayfa`);
  }
  ilerleme?.(0.92, 'Dosya yazılıyor');
  return kaydet(doc);
}

/** Yalnız filigranın saydam görüntüsü: önizlemede sayfanın üstüne konur, çıktıyla aynı koddan gelir. */
export function filigranKatmani(w, h, ayar, en) {
  const doc = new mupdf.PDFDocument();
  try {
    doc.insertPage(-1, doc.addPage([0, 0, w, h], 0, {}, ''));
    ustuneKoy(doc, 0, filigranHazirla(doc, ayar));
    const s = doc.loadPage(0);
    const pm = s.toPixmap(M.scale(en / w, en / w), RGB, true);
    try { return pikseller(pm); } finally { pm.destroy(); s.destroy(); }
  } finally {
    doc.destroy();
  }
}

// ---------------------------------------------------------------------------
// Kesme, bölme
// ---------------------------------------------------------------------------
function sayfalariDenetle(sayfalar, n) {
  if (!sayfalar.length) throw new PdfHatasi('Hiç sayfa seçilmedi.');
  for (const s of sayfalar) if (s < 1 || s > n) throw new PdfHatasi(`${s}. sayfa yok. Bu PDF'te ${n} sayfa var.`);
}

/** Belgede yalnız verilen (1 tabanlı) sayfaları, verilen sırayla bırakır. */
function sayfalariDiz(doc, sayfalar) {
  const imler = yerImleri(doc);
  doc.rearrangePages(sayfalar.map((s) => s - 1));
  // mupdf, üst başlığı çıkarılan yer imlerini de atıyor; listeyi baştan kurarız
  if (imler.size) yerImleriniKur(doc, sayfalar.map((s) => imler.get(s - 1)));
}

/** Seçilen sayfalardan yeni PDF; bağlantı, yer imi ve formlar korunur. */
export function kes(doc, sayfalar) {
  sayfalariDenetle(sayfalar, doc.countPages());
  sayfalariDiz(doc, sayfalar);
  return kaydet(doc);
}

/** ac(): her parça için belgenin yeni bir kopyasını açar. */
export function bol(ac, toplam, n, ilerleme) {
  const araliklar = bolmeAraliklari(toplam, n);
  return araliklar.map(([a, b], i) => {
    ilerleme?.(i / araliklar.length, `${i + 1} / ${araliklar.length} dosya`);
    const doc = ac();
    try { return kes(doc, Array.from({ length: b - a + 1 }, (_, k) => a + k)); } finally { doc.destroy(); }
  });
}

// ---------------------------------------------------------------------------
// Birleştirme ve düzenleme
// ---------------------------------------------------------------------------
const donusOku = (sayfa) => sayiOku(sayfa.getInheritable('Rotate'), 0);

function dondur(doc, no, don) {
  if (don % 360 === 0) return;
  const s = doc.findPage(no);
  s.put('Rotate', (((donusOku(s) + don) % 360) + 360) % 360);
}

/** Kaynak sayfadaki açıklamaları, başka sayfalara uzanan bağları koparıp yeni sayfaya taşır. */
function aciklamalariTasi(yeni, harita, kaynakSayfa, yeniSayfa) {
  const a = kaynakSayfa.get('Annots');
  if (!a.isArray()) return;
  const tasinacak = [];
  for (let i = 0; i < a.length; i += 1) {
    const x = a.get(i);
    if (!x.isDictionary()) continue;
    const tur = x.get('Subtype');
    const ad = tur.isName() ? tur.asName() : '';
    if (ad === 'Popup' || ad === 'Widget') continue; // form alanları önceden sayfaya işlendi
    if (ad === 'Link') {
      const e = x.get('A');
      if (!e.isDictionary() || !e.get('S').isName() || e.get('S').asName() !== 'URI') continue;
    } else {
      x.delete('A');
    }
    for (const k of ['P', 'Popup', 'Parent', 'IRT', 'RT', 'StructParent', 'AA', 'Dest']) x.delete(k);
    tasinacak.push(x);
  }
  if (!tasinacak.length) return;
  const liste = yeni.newArray();
  for (const x of tasinacak) {
    let g = harita.graftObject(x);
    if (!g.isIndirect()) g = yeni.addObject(g);
    g.put('P', yeniSayfa);
    liste.push(g);
  }
  yeniSayfa.put('Annots', liste);
}

/** Gizli katmanlar birleşince görünür olmasın diye katman ayarlarını taşır. */
function katmanlariTasi(yeni, haritalar, belgeler) {
  const ocgs = yeni.newArray();
  const kapali = yeni.newArray();
  for (const [k, doc] of belgeler) {
    const oc = doc.getTrailer().get('Root', 'OCProperties');
    if (!oc.isDictionary()) continue;
    const ekle = (kaynak, hedef) => {
      if (kaynak.isArray()) for (let i = 0; i < kaynak.length; i += 1) hedef.push(haritalar.get(k).graftObject(kaynak.get(i)));
    };
    ekle(oc.get('OCGs'), ocgs);
    ekle(oc.get('D', 'OFF'), kapali);
  }
  if (ocgs.length) yeni.getTrailer().get('Root').put('OCProperties', { OCGs: ocgs, D: { OFF: kapali, Order: yeni.newArray() } });
}

/** Belgenin yer imleri: sayfa (0 tabanlı) → [[düzey, başlık]] */
function yerImleri(doc) {
  const h = new Map();
  const gez = (liste, duzey) => {
    for (const o of liste || []) {
      if (o.page >= 0 && o.title) {
        if (!h.has(o.page)) h.set(o.page, []);
        h.get(o.page).push([duzey, o.title]);
      }
      gez(o.down, duzey + 1);
    }
  };
  try { gez(doc.loadOutline(), 1); } catch { /* bozuk içindekiler yok sayılır */ }
  return h;
}

/** Yer imlerini yeni sayfa sırasına göre kurar. imler: yeni sıradaki her sayfa için [[düzey, başlık]] */
function yerImleriniKur(yeni, imler) {
  const duz = [];
  let son = 0;
  imler.forEach((liste, no) => {
    for (const [d, b] of liste || []) {
      son = Math.min(d, son + 1); // üst başlığı silinen alt başlık bir düzey yukarı çıkar
      duz.push({ d: son, b, no });
    }
  });
  if (!duz.length) return;
  const kok = yeni.addObject({ Type: 'Outlines' });
  const yigin = [{ nesne: kok, d: 0, son: null, adet: 0 }];
  const kapat = () => {
    const u = yigin.pop();
    if (u.son) { u.nesne.put('Last', u.son); u.nesne.put('Count', u.d ? -u.adet : u.adet); }
  };
  for (const x of duz) {
    while (yigin[yigin.length - 1].d >= x.d) kapat();
    const ust = yigin[yigin.length - 1];
    const n = yeni.addObject({ Parent: ust.nesne });
    n.put('Title', yeni.newString(x.b));
    const dest = yeni.newArray();
    dest.push(yeni.findPage(x.no));
    dest.push(yeni.newName('XYZ')); // yakınlaştırmayı değiştirmeden sayfaya gider
    for (let i = 0; i < 3; i += 1) dest.push(yeni.newNull());
    n.put('Dest', dest);
    if (ust.son) { ust.son.put('Next', n); n.put('Prev', ust.son); } else ust.nesne.put('First', n);
    ust.son = n;
    ust.adet += 1;
    yigin.push({ nesne: n, d: x.d, son: null, adet: 0 });
  }
  while (yigin.length) kapat();
  yeni.getTrailer().get('Root').put('Outlines', kok);
}

function birlestir(belgeler, ogeler, ilerleme) {
  const yeni = new mupdf.PDFDocument();
  const haritalar = new Map();
  for (const [k, doc] of belgeler) {
    haritalar.set(k, yeni.newGraftMap());
    if (doc.getTrailer().get('Root', 'AcroForm').isDictionary()) {
      try { doc.bake(false, true); } catch { /* form çizilemedi; alanlar atlanır */ }
    }
  }
  const yeniNo = new Map(ogeler.map((o, i) => [`${o.belge}:${o.sayfa - 1}`, i]));
  const icBaglar = [];
  ogeler.forEach((o, i) => {
    ilerleme?.((0.85 * i) / ogeler.length, `${i + 1} / ${ogeler.length} sayfa`);
    const doc = belgeler.get(o.belge);
    const s = doc.loadPage(o.sayfa - 1);
    for (const b of s.getLinks()) {
      if (b.isExternal()) continue;
      let h;
      try { h = doc.resolveLinkDestination(b); } catch { continue; }
      const hedef = yeniNo.get(`${o.belge}:${h.page}`);
      if (hedef !== undefined) icBaglar.push([i, b.getBounds(), { ...h, chapter: 0, page: hedef }]);
    }
    s.destroy();
    const h = haritalar.get(o.belge);
    h.graftPage(-1, doc, o.sayfa - 1);
    const kaynak = doc.findPage(o.sayfa - 1);
    const hedef = yeni.findPage(i);
    if (kaynak.get('Group').isDictionary() && !hedef.get('Group').isDictionary()) hedef.put('Group', h.graftObject(kaynak.get('Group')));
    aciklamalariTasi(yeni, h, kaynak, hedef);
  });
  katmanlariTasi(yeni, haritalar, belgeler);
  for (const [i, kutu, hedef] of icBaglar) {
    const s = yeni.loadPage(i);
    try { s.createLink(kutu, yeni.formatLinkURI(hedef)); } catch { /* bağ kurulamadı */ }
    s.destroy();
  }
  const imler = new Map([...belgeler].map(([k, doc]) => [k, yerImleri(doc)]));
  yerImleriniKur(yeni, ogeler.map((o) => imler.get(o.belge).get(o.sayfa - 1)));
  return yeni;
}

/** numara: { dikey:'alt'|'ust', yatay:'sol'|'orta'|'sag', baslangic, ilkAtla } */
function numaralaBas(doc, numara) {
  const font = doc.addFont(yaziTipi());
  const n = doc.countPages();
  for (let i = numara.ilkAtla ? 1 : 0; i < n; i += 1) {
    const gl = glifler(String(numara.baslangic + i));
    const en1 = gl.reduce((t, x) => t + x.en, 0);
    ustuneKoy(doc, i, (w, h, matris) => {
      const kisa = Math.min(w, h);
      const boy = kisa * 0.017; // A4'te 10 punto, kenardan 1 cm
      const kenar = kisa * 0.05;
      const en = en1 * boy;
      const x = { sol: kenar, orta: (w - en) / 2, sag: w - kenar - en }[numara.yatay];
      const y = numara.dikey === 'ust' ? h - kenar - 0.72 * boy : kenar;
      return formEkle(doc, [0, 0, w, h], `BT 0 g /F ${s4(boy)} Tf ${s4(x)} ${s4(y)} Td <${onalti(gl)}> Tj ET`, { Font: { F: font } }, { Matrix: matris });
    });
  }
}

/**
 * ogeler: [{ belge, sayfa (1 tabanlı), don (saat yönünde, kaynaktaki dönüşe eklenir) }]
 * ac(belge): belgenin yeni bir kopyasını açar.
 */
export function duzenle(ac, ogeler, numara, ilerleme) {
  if (!ogeler.length) throw new PdfHatasi('Kaydedilecek sayfa kalmadı.');
  const belgeler = new Map();
  let doc = null;
  try {
    for (const o of ogeler) if (!belgeler.has(o.belge)) belgeler.set(o.belge, ac(o.belge));
    for (const [k, d] of belgeler) sayfalariDenetle(ogeler.filter((o) => o.belge === k).map((o) => o.sayfa), d.countPages());
    if (belgeler.size === 1) {
      // Tek kaynakta belge içi bağlantılar, formlar ve yer imleri olduğu gibi kalır
      doc = [...belgeler.values()][0];
      sayfalariDiz(doc, ogeler.map((o) => o.sayfa));
    } else {
      doc = birlestir(belgeler, ogeler, ilerleme);
    }
    ogeler.forEach((o, i) => dondur(doc, i, o.don || 0));
    if (numara) {
      ilerleme?.(0.88, 'Sayfa numaraları ekleniyor');
      numaralaBas(doc, numara);
    }
    ilerleme?.(0.92, 'Dosya yazılıyor');
    return kaydet(doc);
  } finally {
    if (doc && ![...belgeler.values()].includes(doc)) doc.destroy();
    for (const d of belgeler.values()) d.destroy();
  }
}

// ---------------------------------------------------------------------------
// Şifre
// ---------------------------------------------------------------------------
const SIFRE_ENCOK = 40;

/**
 * PDF okuyucular şifreyi SASLprep ile normalleştirir; bu işlemde değişen karakterler bir
 * okuyucuda açılıp diğerinde açılmayan dosya üretir, bu yüzden reddedilir.
 * @returns {string} dosyaya yazılacak (NFC) şifre
 */
export function sifreHazirla(sifre) {
  if (!sifre?.trim()) throw new PdfHatasi('Şifre boş olamaz.', 'sifre');
  const s = sifre.normalize('NFC');
  if (s.normalize('NFKC') !== s || /\p{C}/u.test(s) || /[^\S ]/u.test(s)) {
    throw new PdfHatasi('Şifrede bazı PDF okuyucuların tanımadığı özel bir karakter var. Harf, rakam ve klavyedeki işaretleri kullanın.', 'sifre');
  }
  const n = [...s].length;
  if (n > SIFRE_ENCOK) throw new PdfHatasi(`Şifre çok uzun: ${n} karakter. En fazla ${SIFRE_ENCOK} karakter olabilir.`, 'sifre');
  if (new TextEncoder().encode(s).length > 127) throw new PdfHatasi('Şifre çok uzun: emoji gibi karakterler fazla yer kaplıyor. Kısaltın.', 'sifre');
  return s;
}

/** Alt hataların metni taşınmaz: şifreyle ilgili bilgi içerebilir. */
function gizliYap(f) {
  try { return f(); } catch (e) {
    if (e instanceof PdfHatasi) throw e;
    throw new PdfHatasi('İşlem tamamlanamadı. Dosya bozuk olabilir.');
  }
}

/** 'yok': şifresiz, 'acilis': açmak için şifre gerekir, 'kisit': açılır ama şifreli/kısıtlı */
export function sifreDurumu(kaynak) {
  const doc = hamAc(kaynak);
  try {
    if (doc.needsPassword()) return 'acilis';
    return sifreliMi(doc) ? 'kisit' : 'yok';
  } finally { doc.destroy(); }
}

/** AES-256; sahip şifresi açılış şifresiyle aynıdır. Çıktı geri açılıp denenmeden verilmez. */
export function sifrele(doc, sifre) {
  const s = sifreHazirla(sifre);
  if (sifreliMi(doc)) throw new PdfHatasi('Bu PDF zaten şifreli; yeniden şifrelenemez.', 'sifreli');
  return gizliYap(() => {
    const n = doc.countPages();
    const veri = kaydet(doc, {
      garbage: 3, compress: true, 'compress-images': true, 'compress-fonts': true,
      encrypt: 'aes-256', 'user-password': s, 'owner-password': s, permissions: -1,
    });
    const d = hamAc(veri);
    try {
      if (!d.needsPassword() || !d.authenticatePassword(s) || d.countPages() !== n) {
        throw new PdfHatasi('Şifreli dosya doğrulanamadı; kaydedilmedi.');
      }
    } finally { d.destroy(); }
    return veri;
  });
}

/** Yalnız verilen tek şifre denenir. İzin kısıtı varsa sahip şifresi gerekir. */
export function sifreKaldir(kaynak, sifre) {
  if (!sifre) throw new PdfHatasi('Dosyanın şifresini yazın.', 'sifre');
  const doc = hamAc(kaynak);
  try {
    if (!sifreliMi(doc) && !doc.needsPassword()) throw new PdfHatasi('Bu PDF şifreli değil; kaldırılacak bir şifre yok.', 'sifresiz');
    return gizliYap(() => {
      const yetki = doc.authenticatePassword(sifre) || doc.authenticatePassword(sifre.normalize('NFC'));
      if (!yetki) throw new PdfHatasi('Şifre yanlış.', 'sifre');
      if (!(yetki & 4) && kisitliMi(doc)) {
        throw new PdfHatasi('Bu şifre dosyayı açar, ama belgede kısıtlama var. Kaldırmak için belgenin sahip (izin) şifresi gerekir.', 'sifre');
      }
      const n = doc.countPages();
      const veri = kaydet(doc, `${KAYIT},decrypt`);
      const d = hamAc(veri);
      try {
        if (d.needsPassword() || sifreliMi(d) || d.countPages() !== n) throw new PdfHatasi('Şifresiz dosya doğrulanamadı; kaydedilmedi.');
      } finally { d.destroy(); }
      return veri;
    });
  } finally { doc.destroy(); }
}

// ---------------------------------------------------------------------------
// Metin tanıma (OCR): sayfa görüntüsü ve görünmez metin katmanı
// ---------------------------------------------------------------------------
const EN_AZ_HARF = 10; // daha azı "metni yok" sayılır (ör. yalnız sayfa numarası)

export function metniVar(doc, no) {
  const s = doc.loadPage(no);
  const t = s.toStructuredText('');
  try { return (t.asText().match(/[\p{L}\p{N}]/gu) || []).length >= EN_AZ_HARF; } finally {
    t.destroy();
    s.destroy();
  }
}

/** Sayfanın gri tonlu görüntüsü (PGM). olcek: 1 pt kaç piksel. */
export function ocrGoruntusu(doc, no, dpi = 300, enCok = 9.5e6) {
  const s = doc.loadPage(no);
  try {
    const [x0, y0, x1, y1] = s.getBounds();
    const o = Math.min(dpi / 72, Math.sqrt(enCok / ((x1 - x0) * (y1 - y0))));
    const pm = s.toPixmap(M.scale(o, o), mupdf.ColorSpace.DeviceGray, false, true);
    try {
      const [w, h, adim] = [pm.getWidth(), pm.getHeight(), pm.getStride()];
      const bas = new TextEncoder().encode(`P5\n${w} ${h}\n255\n`);
      const pgm = new Uint8Array(bas.length + w * h);
      pgm.set(bas);
      const p = pm.getPixels();
      for (let y = 0; y < h; y += 1) pgm.set(p.subarray(y * adim, y * adim + w), bas.length + y * w);
      return { pgm, w, h, olcek: o };
    } finally { pm.destroy(); }
  } finally { s.destroy(); }
}

/**
 * sayfalar: [{ no (0 tabanlı), olcek, kelimeler: [{ m, x0, x1, taban: [x0,y0,x1,y1], satir, son }] }]
 * Koordinatlar görüntü pikselidir. Görünüm değişmez; metin aranabilir ve kopyalanabilir olur.
 */
export function metinKatmani(doc, sayfalar) {
  const f = yaziTipi();
  const font = doc.addFont(f);
  for (const { no, olcek, kelimeler } of sayfalar) {
    const satirlar = [];
    for (const k of kelimeler) {
      const gl = [];
      for (const c of k.m.normalize('NFC')) {
        const g = f.encodeCharacter(c.codePointAt(0));
        if (g) gl.push({ g, en: f.advanceGlyph(g) });
      }
      const en = gl.reduce((t, x) => t + x.en, 0);
      if (!en) continue;
      if (!k.son) gl.push({ g: f.encodeCharacter(32) });
      satirlar.push({ k, gl, en });
    }
    if (!satirlar.length) continue;
    ustuneKoy(doc, no, (w, h, matris) => {
      const ic = satirlar.map(({ k, gl, en }) => {
        const [a, b, c, d] = k.taban.map((x) => x / olcek);
        const boy = Math.min(300, Math.max(2, k.satir / 0.926 / olcek)); // harf üstü + altı ≈ 0,926 em
        const t = Math.atan2(b - d, c - a);
        const genis = (k.x1 - k.x0) / olcek / Math.cos(t);
        const m = [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), k.x0 / olcek, h - b];
        return `/F ${s4(boy)} Tf ${s4((100 * genis) / (en * boy))} Tz ${m.map(s4).join(' ')} Tm <${onalti(gl)}> Tj`;
      });
      return formEkle(doc, [0, 0, w, h], `BT 3 Tr\n${ic.join('\n')}\nET`, { Font: { F: font } }, { Matrix: matris });
    });
  }
  return kaydet(doc);
}

// ---------------------------------------------------------------------------
// Resimden PDF
// ---------------------------------------------------------------------------
const A4 = [595.276, 841.89];
const KENAR = 28.35; // 1 cm
// Birim karedeki resmi EXIF yönüne göre doğrultan matrisler
const YON = [null,
  [1, 0, 0, 1, 0, 0], [-1, 0, 0, 1, 1, 0], [-1, 0, 0, -1, 1, 1], [1, 0, 0, -1, 0, 1],
  [0, -1, -1, 0, 1, 1], [0, -1, 1, 0, 0, 1], [0, 1, 1, 0, 0, 0], [0, 1, -1, 0, 1, 0]];

/**
 * resimler: [{ veri: () => Uint8Array (JPEG/PNG), don, ad }], boyut: 'a4' | 'resim'
 * JPEG yeniden sıkıştırılmaz; konum gibi gizli Exif bilgisi çıkarılır.
 */
export function resimdenPdf(resimler, boyut, ilerleme) {
  if (!resimler.length) throw new PdfHatasi('Hiç resim yok.');
  const doc = new mupdf.PDFDocument();
  try {
    resimler.forEach((r, i) => {
      ilerleme?.((0.9 * i) / resimler.length, `${i + 1} / ${resimler.length} resim`);
      const ham = r.veri();
      const j = jpegOku(ham);
      let im;
      try { im = new mupdf.Image(j ? j.veri : ham); } catch {
        throw new PdfHatasi(`${r.ad || 'Resim'} açılamadı. Dosya bozuk olabilir.`, 'bozuk');
      }
      let m = YON[j ? j.yon : 1];
      for (let k = 0; k < (((r.don || 0) / 90) % 4 + 4) % 4; k += 1) m = M.concat(m, YON[6]);
      let [w, h] = [im.getWidth(), im.getHeight()];
      if (m[0] === 0) [w, h] = [h, w];
      let dpi = j ? j.dpi : im.getXResolution();
      if (!(dpi > 96)) dpi = 150; // 72/96 çoğu dosyada yalnız yer tutucudur
      const nesne = doc.addImage(im);
      im.destroy();
      let kutu;
      let alan;
      if (boyut === 'resim') {
        const o = Math.min(72 / dpi, 14400 / Math.max(w, h));
        kutu = [0, 0, Math.max(w * o, 3), Math.max(h * o, 3)];
        alan = kutu;
      } else {
        const [pw, ph] = w > h ? [A4[1], A4[0]] : A4;
        const o = Math.min((pw - 2 * KENAR) / w, (ph - 2 * KENAR) / h);
        kutu = [0, 0, pw, ph];
        alan = [(pw - w * o) / 2, (ph - h * o) / 2, w * o, h * o];
      }
      const yer = M.concat(m, [alan[2], 0, 0, alan[3], alan[0], alan[1]]);
      doc.insertPage(-1, doc.addPage(kutu, 0, { XObject: { R: nesne } }, `q ${cm(yer)} /R Do Q`));
    });
    ilerleme?.(0.92, 'Dosya yazılıyor');
    return kaydet(doc);
  } finally {
    doc.destroy();
  }
}
