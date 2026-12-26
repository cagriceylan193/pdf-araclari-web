// Notların PDF tarafı: standart açıklama (Ink, Highlight, Underline, FreeText, Text) okuma ve yazma.
// Dokunulmayan açıklamalar dosyada aynen kalır; değişenler yerinde güncellenir.
import * as mupdf from '../vendor/mupdf/mupdf.js';
import { PdfHatasi, kaydet, belgeAc, glifler, yaziTipi, formEkle, onalti, pikseller, s4 } from './cekirdek.js';
import {
  FOSFOR_OPAK, VURGU_OPAK, SATIR, IC, TABAN, parcala, basincliKalinlik, notKutusu, altCizgi, yapiskanYol, YAZI_CIZGI, YAPISKAN as YAPISKAN_BOY,
} from './not-geometri.js';

const M = mupdf.Matrix;
const TURLER = { Ink: 'kalem', Highlight: 'vurgu', Underline: 'alti', FreeText: 'metin', Text: 'yapiskan' };
const PDF_TUR = { kalem: 'Ink', fosfor: 'Ink', vurgu: 'Highlight', alti: 'Underline', metin: 'FreeText', yapiskan: 'Text' };
const KILITLI = 2 | 32 | 64 | 128; // Hidden, NoView, ReadOnly, Locked
const BASINC = 'PABasinc'; // Ink standardında basınç yok; yeniden açılınca kaybolmasın diye saklanır
const FOSFOR = 'PAFosforlu';
const YAPISKAN = 'PAYapiskan';
const METIN = 'PAMetin';

const y3 = (v) => Math.round(v * 1000) / 1000;
const hex = (c) => {
  let r = c;
  if (r.length === 1) r = [r[0], r[0], r[0]];
  if (r.length === 4) r = [0, 1, 2].map((i) => (1 - r[i]) * (1 - r[3]));
  if (r.length !== 3) return '#000000';
  return `#${r.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
};
const renk = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const rg = (h) => renk(h).map(s4).join(' ');

/** Görünümde Normal dışında karışım var mı? (Yeniden çizince kaybolurdu.) */
function karisimli(o) {
  let var_ = !o.get('BM').isNull() && o.get('BM').toString() !== '/Normal';
  const g = o.get('AP', 'N', 'Resources', 'ExtGState');
  if (g.isDictionary()) g.forEach((x) => { const b = x.get('BM'); if (!b.isNull() && !/^\/(Normal|Compatible)$/.test(b.toString())) var_ = true; });
  return var_;
}
const yazilir = (yazi) => { try { yazi.split('\n').forEach(glifler); return true; } catch { return false; } };
/** Başka programın metin kutusu görünüm kaybetmeden yeniden yazılabilir mi? Zemin, çerçeve, zengin metin, ok, hizalama varsa hayır. */
const sadeKutu = (s, a, o, yazi) => !a.getColor().length && !a.getBorderWidth() && a.getOpacity() === 1 && Math.abs(gorunenden(s)[0] - 1) < 1e-3
  && ['RC', 'BE', 'IC'].every((k) => o.get(k).isNull()) && o.get('IT').toString() !== '/FreeTextCallout' && !(o.get('Q').isNumber() && o.get('Q').asNumber()) && !(o.get('Rotate').isNumber() && o.get('Rotate').asNumber()) && yazilir(yazi);

/**
 * Sayfadaki düzenlenebilir açıklamalar; indeks: sayfadaki sırası.
 * Başka programın notunda ozgun: [dx, dy] vardır: yalnız taşındığı sürece özgün görünümü korunur.
 * sabit: biçimi kayıpsız yeniden üretilemez; taşınabilir ve silinebilir, düzenlenemez.
 */
export function notlariOku(doc, no) {
  const s = doc.loadPage(no);
  try {
    const sonuc = [];
    s.getAnnotations().forEach((a, indeks) => {
      const tur = TURLER[a.getType()];
      const o = a.getObject();
      if (!tur || a.getFlags() & KILITLI || !o.get('IRT').isNull()) return;
      try {
        const n = { indeks, tur, renk: hex(a.getColor()) };
        if (tur === 'kalem') {
          const b = o.get(BASINC);
          let k = 0;
          n.cizgi = a.getInkList().filter((c) => c.length).map((c) => c.map(([x, y]) => {
            const p = b.isArray() && k < b.length ? b.get(k).asNumber() / 100 : 0.5;
            k += 1;
            return [y3(x), y3(y), p];
          }));
          if (!n.cizgi.length) return;
          n.kalinlik = a.getBorderWidth() || 1;
          if (!o.get(FOSFOR).isNull()) n.tur = 'fosfor';
          else if (b.isNull()) {
            n.ozgun = [0, 0];
            const op = a.getOpacity();
            if (op < 1) n.opak = y3(op);
            const bs = o.get('BS', 'S');
            if (karisimli(o) || (!bs.isNull() && bs.toString() !== '/S')) n.sabit = true;
          }
        } else if (tur === 'vurgu' || tur === 'alti') {
          n.dortlu = a.getQuadPoints().map((q) => q.map(y3));
          if (!n.dortlu.length) return;
        } else {
          n.kutu = (tur === 'metin' ? a.getRect() : a.getBounds()).map(y3);
          if (tur === 'yapiskan') {
            const p = o.get(YAPISKAN).isNull() ? 0 : 1; // kendi simgemizin kenar payı
            if (!p) n.ozgun = [0, 0];
            n.kutu = [n.kutu[0] + p, n.kutu[1] + p, n.kutu[0] + p + YAPISKAN_BOY, n.kutu[1] + p + YAPISKAN_BOY];
          }
          n.yazi = (a.getContents() || '').replace(/\r\n?/g, '\n');
          if (tur === 'metin') {
            const d = a.getDefaultAppearance();
            n.boy = d.size || 12;
            n.renk = hex(d.color);
            if (o.get(METIN).isNull()) {
              n.ozgun = [0, 0];
              if (!sadeKutu(s, a, o, n.yazi)) n.sabit = true;
            }
          }
        }
        sonuc.push(n);
      } catch { /* okunamayan açıklama olduğu gibi kalır */ }
    });
    return sonuc;
  } finally { s.destroy(); }
}

/**
 * Sayfanın [x0,y0,x1,y1] (pt) bölgesini çizer. gizli: ekranda ayrıca çizilen ya da silinen açıklamalar.
 */
export function notSayfasi(doc, no, gizli, olcek, bolge) {
  const s = doc.loadPage(no);
  try {
    const g = new Set(gizli);
    if (g.size) s.getAnnotations().forEach((a, i) => { if (g.has(i)) a.setHiddenForEditing(true); });
    const [x0, y0] = s.getBounds();
    const [a, b, c, d] = bolge.map((v) => Math.round(v * olcek));
    const pm = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [a, b, Math.max(a + 1, c), Math.max(b + 1, d)], false);
    try {
      pm.clear(255);
      const dev = new mupdf.DrawDevice(M.identity, pm);
      s.run(dev, M.concat(M.translate(-x0, -y0), M.scale(olcek, olcek)));
      dev.close();
      dev.destroy();
      return pikseller(pm);
    } finally { pm.destroy(); }
  } finally { s.destroy(); }
}

/** Açıklamanın kendi görünümü, saydam zeminli: { w, h, piksel, kutu } (kutu görünen sayfada pt) */
export function notResmi(doc, no, indeks) {
  const s = doc.loadPage(no);
  try {
    const a = s.getAnnotations()[indeks];
    const [x0, y0] = s.getBounds();
    const k = a.getBounds();
    const olcek = Math.min(4, Math.sqrt(2e6 / Math.max(1, (k[2] - k[0]) * (k[3] - k[1]))));
    const pm = a.toPixmap(M.concat(M.translate(-x0, -y0), M.scale(olcek, olcek)), mupdf.ColorSpace.DeviceRGB, true);
    try { return { ...pikseller(pm), kutu: pm.getBounds().map((v) => v / olcek) }; } finally { pm.destroy(); }
  } finally { s.destroy(); }
}

/** İki nokta arasındaki metnin satır dörtlüleri. */
export function metinSec(doc, no, p, q) {
  const s = doc.loadPage(no);
  const t = s.toStructuredText('');
  try { return t.highlight(p, q, 400).map((d) => d.map(y3)); } finally {
    t.destroy();
    s.destroy();
  }
}

// ---------------------------------------------------------------------------
function gorunum(doc, font, n, h) {
  const Y = (y) => s4(h - y);
  const N = ([x, y]) => `${s4(x)} ${Y(y)}`;
  // PDF'te ikinci derece eğri yok; aynı eğri üçüncü derece olarak yazılır
  const egri = (a, d, b) => {
    const u = (p) => [p[0] + (2 / 3) * (d[0] - p[0]), p[1] + (2 / 3) * (d[1] - p[1])];
    return `${N(u(a))} ${N(u(b))} ${N(b)} c`;
  };
  const kaynak = {};
  const ic = [];
  if (n.tur === 'kalem') {
    ic.push(`${rg(n.renk)} RG 1 J 1 j`);
    if (n.opak) { // saydam çizgi tek parçadır; üst üste binen uçlar koyulaşmasın
      kaynak.ExtGState = { G: { Type: 'ExtGState', ca: n.opak, CA: n.opak } };
      ic.push(`/G gs ${s4(n.kalinlik)} w`);
      for (const c of n.cizgi) {
        ic.push(`${N(c[0])} m`);
        parcala(c, (a, d, b) => ic.push(egri(a, d, b)));
      }
      ic.push('S');
    } else for (const c of n.cizgi) parcala(c, (a, d, b, p) => ic.push(`${s4(basincliKalinlik(n.kalinlik, p))} w ${N(a)} m ${egri(a, d, b)} S`));
  } else if (n.tur === 'fosfor' || n.tur === 'vurgu') {
    const op = n.tur === 'fosfor' ? FOSFOR_OPAK : VURGU_OPAK;
    kaynak.ExtGState = { G: { Type: 'ExtGState', ca: op, CA: op, BM: 'Multiply' } };
    if (n.tur === 'fosfor') {
      ic.push(`/G gs ${rg(n.renk)} RG 1 J 1 j ${s4(n.kalinlik)} w`);
      for (const c of n.cizgi) {
        ic.push(`${N(c[0])} m`);
        parcala(c, (a, d, b) => ic.push(egri(a, d, b)));
      }
      ic.push('S');
    } else {
      ic.push(`/G gs ${rg(n.renk)} rg`);
      for (const q of n.dortlu) ic.push(`${N([q[0], q[1]])} m ${N([q[2], q[3]])} l ${N([q[6], q[7]])} l ${N([q[4], q[5]])} l h`);
      ic.push('f');
    }
  } else if (n.tur === 'alti') {
    ic.push(`${rg(n.renk)} RG`);
    for (const q of n.dortlu) {
      const { a, b, en } = altCizgi(q);
      ic.push(`${s4(en)} w ${N(a)} m ${N(b)} l S`);
    }
  } else if (n.tur === 'metin') {
    kaynak.Font = { F: font() };
    ic.push(`BT ${rg(n.renk)} rg /F ${s4(n.boy)} Tf`);
    n.satirlar.forEach((s, i) => {
      if (s) ic.push(`1 0 0 1 ${N([n.kutu[0] + IC, n.kutu[1] + IC + n.boy * (TABAN + SATIR * i)])} Tm <${onalti(glifler(s))}> Tj`);
    });
    ic.push('ET');
  } else {
    const [x, y] = n.kutu;
    ic.push(`${rg(n.renk)} rg 0.2 0.2 0.2 RG 1 w`);
    for (const [o, ...k] of yapiskanYol()) ic.push(o === 'k' ? 'h B' : `${N([x + k[0], y + k[1]])} ${o}`);
    for (const [a, b, c] of YAZI_CIZGI) ic.push(`${N([x + a, y + c])} m ${N([x + b, y + c])} l S`);
  }
  const k = notKutusu(n);
  const p = n.tur === 'alti' || n.tur === 'yapiskan' ? 1 : 0;
  const kutu = [k[0] - p, h - k[3] - p, k[2] + p, h - k[1] + p];
  return { kutu, form: (matris) => formEkle(doc, kutu.map(y3), ic.join('\n'), kaynak, { Matrix: matris }) };
}

/** Görünen sayfa (y yukarı) → PDF koordinatı */
function gorunenden(sayfa) {
  const [x0, , , y1] = sayfa.getBounds();
  return M.concat([1, 0, 0, -1, x0, y1], M.invert(sayfa.getTransform()));
}

/** Düzleştirme “sayfayla dönmez” kuralını bilmez; dönük sayfada simgeler önceden döndürülür. */
function simgeleriDondur(doc) {
  for (let i = 0; i < doc.countPages(); i += 1) {
    const s = doc.loadPage(i);
    const m = gorunenden(s);
    if (Math.abs(m[0] - 1) > 1e-3) {
      const [x0, , , y1] = s.getBounds();
      for (const a of s.getAnnotations()) {
        const g = a.getObject().get('AP', 'N');
        if (a.getType() !== 'Text' || !g.isStream()) continue;
        const k = a.getBounds();
        const r = mupdf.Rect.transform([k[0] - x0, y1 - k[3], k[2] - x0, y1 - k[1]], m);
        a.getObject().put('Rect', [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])].map(y3));
        g.put('Matrix', [m[0], m[1], m[2], m[3], 0, 0].map(y3));
      }
    }
    s.destroy();
  }
}

/** Başka programın notunu taşır: görünümü ve öteki alanları aynen kalır, yalnız koordinatları kayar. */
function kaydir(doc, sayfa, a, n) {
  const o = a.getObject();
  const m = gorunenden(sayfa);
  const [dx, dy] = [n.ozgun[0] * m[0] - n.ozgun[1] * m[2], n.ozgun[0] * m[1] - n.ozgun[1] * m[3]];
  const oteleme = (d) => {
    for (let i = 0; i < d.length; i += 1) {
      const x = d.get(i);
      if (x.isArray()) oteleme(x);
      else d.put(i, y3(x.asNumber() + (i % 2 ? dy : dx)));
    }
  };
  if (dx || dy) for (const k of ['Rect', 'InkList', 'CL']) if (o.get(k).isArray()) oteleme(o.get(k));
  if (n.yazi !== undefined && n.yazi !== (a.getContents() || '').replace(/\r\n?/g, '\n')) { // yapışkan notun yazısı görünümde yoktur
    o.put('Contents', doc.newString(n.yazi));
    o.delete('RC');
  }
}

function yaz(doc, sayfa, font, a, n, yeni) {
  if (n.ozgun && !yeni) { kaydir(doc, sayfa, a, n); return; }
  const o = a.getObject();
  const simdi = new Date();
  if (yeni) a.setCreationDate(simdi);
  a.setModificationDate(simdi);
  for (const k of ['RC', 'DS', 'CL', BASINC, FOSFOR]) if (!o.get(k).isNull()) o.delete(k);
  if (n.cizgi) {
    a.setInkList(n.cizgi.map((c) => c.map(([x, y]) => [x, y])));
    a.setBorderWidth(n.kalinlik);
    if (n.tur === 'fosfor') o.put(FOSFOR, true);
    else if (!n.opak) o.put(BASINC, n.cizgi.flatMap((c) => c.map((p) => Math.round(p[2] * 100))));
  }
  if (n.dortlu) a.setQuadPoints(n.dortlu);
  if (n.tur === 'yapiskan') o.put(YAPISKAN, true);
  if (n.tur === 'metin') {
    a.setRect(n.kutu);
    a.setDefaultAppearance('Helv', n.boy, renk(n.renk));
    a.setBorderWidth(0);
    o.put(METIN, true);
  } else a.setColor(renk(n.renk));
  if (n.yazi !== undefined) a.setContents(n.yazi);
  if (n.tur === 'yapiskan') a.setFlags(28); // Print, NoZoom, NoRotate
  else if (yeni) a.setFlags(4); // Print
  a.setOpacity(n.tur === 'fosfor' ? FOSFOR_OPAK : n.tur === 'vurgu' ? VURGU_OPAK : n.opak || 1);
  a.update(); // motorun kendi görünümü; hemen ardından ekrandakiyle aynı olanla değiştirilir

  const [, y0, , y1] = sayfa.getBounds();
  const h = y1 - y0;
  let matris = gorunenden(sayfa);
  let kutu;
  let form;
  let r;
  if (n.tur === 'yapiskan') {
    // Standartta Text açıklaması sayfayla dönmez: Rect'in sol üst köşesi sabit kalır, simge dik durur.
    const [x, y] = M.concat([1, 0, 0, 1, n.kutu[0] - 1, h - n.kutu[1] + 1], matris).slice(4);
    const b = YAPISKAN_BOY + 2;
    r = [x, y - b, x + b, y];
    matris = M.identity;
    ({ form } = gorunum(doc, font, { ...n, kutu: [1, 1, b - 1, b - 1] }, b));
  } else {
    ({ kutu, form } = gorunum(doc, font, n, h));
    r = mupdf.Rect.transform(kutu, matris);
  }
  o.put('Rect', [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])].map(y3));
  const ap = doc.newDictionary();
  ap.put('N', form(matris));
  o.put('AP', ap);
  o.delete('AS');
}

/**
 * degisen: [{ sayfa (0 tabanlı), indeks: sayı|null, not: not|null }]; indeks null: yeni, not null: sil.
 * duz: notlar sayfaya işlenir, artık düzenlenemez.
 */
export function notlariYaz(doc, degisen, duz, ilerleme) {
  const n = doc.countPages();
  let f = null;
  const font = () => { f ||= doc.addFont(yaziTipi()); return f; };
  const sayfalar = new Map();
  for (const d of degisen) sayfalar.set(d.sayfa, [...(sayfalar.get(d.sayfa) || []), d]);
  let i = 0;
  for (const [no, liste] of sayfalar) {
    ilerleme?.((0.8 * (i += 1)) / sayfalar.size, `${no + 1}. sayfa`);
    const s = doc.loadPage(no);
    try {
      const var_ = s.getAnnotations();
      for (const d of liste) {
        const a = d.indeks === null ? null : var_[d.indeks];
        if (d.indeks !== null && !a) throw new PdfHatasi('Notlar bu dosyayla eşleşmiyor.', 'eslesme');
        if (d.not) {
          try { yaz(doc, s, font, a || s.createAnnotation(PDF_TUR[d.not.tur]), d.not, !a); } catch (e) {
            if (e.tur !== 'karakter') throw e;
            const y = d.not.yazi.replace(/\s+/g, ' ');
            throw new PdfHatasi(`${no + 1}. sayfadaki “${y.length > 30 ? `${y.slice(0, 30)}…` : y}” metin kutusu yazılamadı. ${e.message}`, 'karakter', { sira: degisen.indexOf(d) });
          }
        }
        else if (a) s.deleteAnnotation(a);
      }
    } finally { s.destroy(); }
  }
  ilerleme?.(0.85, 'Dosya yazılıyor');
  const ham = kaydet(doc);
  if (!duz) return dogrula(ham, n);
  // Düzleştirme, görünümler dosyaya yazıldıktan sonra taze belgede yapılır; form alanları kalır.
  const d = belgeAc(ham);
  try {
    simgeleriDondur(d);
    d.bake(true, false);
    return dogrula(kaydet(d), n);
  } finally { d.destroy(); }
}

function dogrula(veri, n) {
  const d = belgeAc(veri);
  try {
    if (d.countPages() !== n) throw new PdfHatasi('Notlu dosya doğrulanamadı; kaydedilmedi.');
  } finally { d.destroy(); }
  return veri;
}
