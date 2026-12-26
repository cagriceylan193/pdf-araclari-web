// PDF küçültme: resimler yeniden sıkıştırılır, kullanılmayan nesne ve harfler atılır.
// Metin ve çizimler aynen kalır; çıktının metni kaynakla karşılaştırılmadan kabul edilmez.
import * as mupdf from '../vendor/mupdf/mupdf.js';
import { PdfHatasi, kaydet, belgeAc, sayfaGoruntusu } from './cekirdek.js';

const M = mupdf.Matrix;
const { DeviceGray, DeviceRGB } = mupdf.ColorSpace;
const SIKI = 'garbage=4,compress,compress-images,compress-fonts,objstms';

export const DUZEYLER = {
  yuksek: { esik: 230, hedef: 200, kalite: 85 },
  dengeli: { esik: 170, hedef: 150, kalite: 72 },
  dusuk: { esik: 115, hedef: 96, kalite: 50 },
};

// ---------------------------------------------------------------------------
// Resimlerin sayfada kapladığı alan
// ---------------------------------------------------------------------------
const bosluk = (c) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
const ayrac = (c) => bosluk(c) || c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;

/** İçerik akışında q, Q, cm ve Do işlemlerini izler; her Do için ad ve dönüşüm verir. */
export function icerikGez(v, ctm, doVer) {
  const n = v.length;
  const yigin = [];
  let m = ctm;
  let sayilar = [];
  let ad = null;
  let i = 0;
  while (i < n) {
    const c = v[i];
    if (bosluk(c)) i += 1;
    else if (c === 37) while (i < n && v[i] !== 10 && v[i] !== 13) i += 1;
    else if (c === 40) {
      let derin = 1;
      i += 1;
      while (i < n && derin) {
        if (v[i] === 92) i += 1;
        else if (v[i] === 40) derin += 1;
        else if (v[i] === 41) derin -= 1;
        i += 1;
      }
    } else if (c === 60 && v[i + 1] !== 60) {
      while (i < n && v[i] !== 62) i += 1;
      i += 1;
    } else {
      const adMi = c === 47;
      const b = i;
      i += 1;
      if (adMi || !ayrac(c)) while (i < n && !ayrac(v[i])) i += 1;
      const s = String.fromCharCode(...v.subarray(b, Math.min(i, b + 200)));
      if (adMi) ad = s.slice(1).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
      else if (/^[-+.\d]/.test(s)) sayilar.push(Number(s) || 0);
      else {
        if (s === 'q') yigin.push(m);
        else if (s === 'Q') m = yigin.pop() || m;
        else if (s === 'cm' && sayilar.length >= 6) m = M.concat(sayilar.slice(-6), m);
        else if (s === 'Do' && ad !== null) doVer(ad, m);
        else if (s === 'ID') {
          i += 1;
          while (i < n && !(v[i] === 69 && v[i + 1] === 73 && bosluk(v[i - 1]) && (i + 2 >= n || bosluk(v[i + 2])))) i += 1;
          i += 2;
        }
        if (!/^(<<|>>|\[|\])$/.test(s)) { sayilar = []; ad = null; }
      }
    }
  }
}

function akisOku(nesne) {
  const liste = nesne.isArray() ? Array.from({ length: nesne.length }, (_, i) => nesne.get(i)) : [nesne];
  const p = [];
  for (const a of liste) {
    if (!a.isStream()) continue;
    try {
      const b = a.readStream();
      p.push(b.asUint8Array().slice(), new Uint8Array([10]));
      b.destroy();
    } catch { /* bozuk akış */ }
  }
  const t = new Uint8Array(p.reduce((s, x) => s + x.length, 0));
  let y = 0;
  for (const x of p) { t.set(x, y); y += x.length; }
  return t;
}
const dizi = (o, yedek) => (o.isArray() ? Array.from({ length: o.length }, (_, i) => o.get(i).asNumber()) : yedek);
const adi = (o) => (o.isName() ? o.asName() : '');

/** Nesne no → { nesne, en, boy }: resmin belgede en büyük kullanıldığı ölçü (pt). */
function resimler(doc) {
  const bulunan = new Map();
  const ekle = (nesne, m) => {
    const no = nesne.asIndirect();
    if (!no) return;
    const k = bulunan.get(no) || { nesne, en: 0, boy: 0 };
    k.en = Math.max(k.en, Math.hypot(m[0], m[1]));
    k.boy = Math.max(k.boy, Math.hypot(m[2], m[3]));
    bulunan.set(no, k);
  };
  const gez = (icerik, kaynak, m, derin) => {
    if (derin > 8 || !kaynak.isDictionary()) return;
    const xo = kaynak.get('XObject');
    icerikGez(icerik, m, (ad, cm) => {
      const x = xo.isDictionary() ? xo.get(ad) : null;
      if (!x?.isStream()) return;
      const tur = adi(x.get('Subtype'));
      if (tur === 'Image') ekle(x, cm);
      else if (tur === 'Form') form(x, kaynak, cm, derin + 1);
    });
    const desen = kaynak.get('Pattern');
    if (desen.isDictionary()) {
      desen.forEach((d) => {
        if (d.isStream()) form(d, kaynak, m, derin + 1);
      });
    }
  };
  const form = (x, ust, m, derin) => {
    const r = x.get('Resources');
    gez(akisOku(x), r.isDictionary() ? r : ust, M.concat(dizi(x.get('Matrix'), M.identity), m), derin);
  };
  for (let i = 0, n = doc.countPages(); i < n; i += 1) {
    const s = doc.findPage(i);
    const birim = s.get('UserUnit').isNumber() ? s.get('UserUnit').asNumber() : 1;
    const m = M.scale(birim, birim);
    gez(akisOku(s.get('Contents')), s.getInheritable('Resources'), m, 0);
    const ek = s.get('Annots');
    if (ek.isArray()) {
      for (let k = 0; k < ek.length; k += 1) {
        const g = ek.get(k).get('AP', 'N');
        const kutu = dizi(ek.get(k).get('Rect'), null);
        const cizim = g.isStream() ? [g] : [];
        if (!cizim.length && g.isDictionary()) g.forEach((x) => { if (x.isStream()) cizim.push(x); });
        for (const x of cizim) {
          const b = dizi(x.get('BBox'), null);
          const o = b && kutu ? [Math.abs((kutu[2] - kutu[0]) / (b[2] - b[0] || 1)), Math.abs((kutu[3] - kutu[1]) / (b[3] - b[1] || 1))] : [1, 1];
          form(x, x, M.concat(M.scale(...o), m), 0);
        }
      }
    }
  }
  return bulunan;
}

// ---------------------------------------------------------------------------
// Yeniden sıkıştırma
// ---------------------------------------------------------------------------
function ciz(im, w, h, renk) {
  const pm = new mupdf.Pixmap(renk, [0, 0, w, h], false);
  pm.clear(255);
  const d = new mupdf.DrawDevice(M.identity, pm);
  d.fillImage(im, [w, 0, 0, h, 0, 0], 1);
  d.close();
  d.destroy();
  return pm;
}

function resmiKucult(doc, { nesne, en, boy }, duzey) {
  const say = (k) => (nesne.get(k).isNumber() ? nesne.get(k).asNumber() : 0);
  const [w, h] = [say('Width'), say('Height')];
  const bit = say('BitsPerComponent');
  if (!(en > 0 && boy > 0) || w * h < 4096) return;
  if (nesne.get('ImageMask').isBoolean() && nesne.get('ImageMask').asBoolean()) return;
  if (bit === 1 || (bit && bit < 8) || nesne.get('Mask').isArray() || say('SMaskInData')) return;
  const sm = nesne.get('SMask');
  if (sm.isDictionary() && !sm.get('Matte').isNull()) return;

  const dpi = Math.max(w / en, h / boy) * 72;
  const o = dpi > duzey.esik ? duzey.hedef / dpi : 1;
  const [W, H] = [Math.max(1, Math.round(w * o)), Math.max(1, Math.round(h * o))];

  if (!sm.isNull()) nesne.delete('SMask'); // saydamlık ayrı kalır, renge karışmaz
  let im = null;
  let pm = null;
  let yeni = null;
  let gri = false;
  try {
    im = doc.loadImage(nesne);
    const rc = im.getColorSpace();
    const tur = rc?.getType();
    if (['Gray', 'RGB', 'CMYK', 'Indexed'].includes(tur)) {
      gri = tur === 'Gray';
      pm = ciz(im, W, H, gri ? DeviceGray : DeviceRGB);
      yeni = pm.asJPEG(duzey.kalite, false).slice();
    }
  } catch { yeni = null; } finally {
    pm?.destroy();
    im?.destroy();
    if (!sm.isNull()) nesne.put('SMask', sm);
  }
  if (!yeni) return;
  const ham = nesne.readRawStream();
  const eski = ham.getLength();
  ham.destroy();
  // Küçük kazanç için kaliteyi bir kez daha düşürmeye değmez.
  if (yeni.length > eski * (o < 1 ? 0.95 : 0.8)) return;

  for (const k of ['DecodeParms', 'Decode', 'Metadata']) nesne.delete(k);
  nesne.put('Filter', doc.newName('DCTDecode'));
  nesne.put('ColorSpace', doc.newName(gri ? 'DeviceGray' : 'DeviceRGB'));
  nesne.put('BitsPerComponent', 8);
  nesne.put('Width', W);
  nesne.put('Height', H);
  nesne.writeRawStream(yeni);

  if (o < 1 && sm.isStream() && sm.get('BitsPerComponent').asNumber() === 8) {
    const [sw, sh] = [sm.get('Width').asNumber(), sm.get('Height').asNumber()];
    if (sw > W && sh > H && sm.get('Decode').isNull()) {
      const mi = doc.loadImage(sm);
      const mp = ciz(mi, W, H, DeviceGray);
      const p = mp.getPixels();
      const adim = mp.getStride();
      const duz = new Uint8Array(W * H);
      for (let y = 0; y < H; y += 1) duz.set(p.subarray(y * adim, y * adim + W), y * W);
      nesne.put('SMask', doc.addStream(duz, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }));
      mp.destroy();
      mi.destroy();
    }
  }
}

// ---------------------------------------------------------------------------
function metinler(doc) {
  const s = [];
  for (let i = 0, n = doc.countPages(); i < n; i += 1) {
    const p = doc.loadPage(i);
    const t = p.toStructuredText('preserve-whitespace');
    s.push(t.asText());
    t.destroy();
    p.destroy();
  }
  return s;
}
const ayni = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

function ayniGorunum(a, b, enCok = 24) {
  const n = a.countPages();
  const adim = Math.max(1, Math.ceil(n / enCok));
  for (let i = 0; i < n; i += adim) {
    const [x, y] = [sayfaGoruntusu(a, i, 400).piksel, sayfaGoruntusu(b, i, 400).piksel];
    for (let k = 0; k < x.length; k += 1) if (Math.abs(x[k] - y[k]) > 2) return false;
  }
  return true;
}

/** → { veri } ya da küçülmediyse { veri: null } */
export function kucult(ac, boyut, duzeyAdi, ilerleme) {
  const duzey = DUZEYLER[duzeyAdi];
  const doc = ac();
  let sonuc;
  let asil;
  try {
    ilerleme?.(0.02, 'Belge inceleniyor');
    asil = metinler(doc);
    const liste = [...resimler(doc).values()];
    liste.forEach((r, i) => {
      ilerleme?.(0.1 + (0.6 * i) / liste.length, `${i + 1} / ${liste.length} resim`);
      resmiKucult(doc, r, duzey);
      if (i % 8 === 7) mupdf.emptyStore();
    });
    ilerleme?.(0.72, 'Dosya yazılıyor');
    sonuc = kaydet(doc, SIKI);
    if (sonuc.length < 60e6) {
      // Yazı tiplerinin kullanılmayan harfleri; görünüm ya da metin değişirse vazgeçilir.
      ilerleme?.(0.78, 'Yazı tipleri sadeleştiriliyor');
      let onceki;
      let sade;
      try {
        doc.subsetFonts();
        const v = kaydet(doc, SIKI);
        if (v.length < sonuc.length * 0.99) {
          onceki = belgeAc(sonuc);
          sade = belgeAc(v);
          if (ayni(metinler(sade), asil) && ayniGorunum(onceki, sade)) sonuc = v;
        }
      } catch { /* sadeleştirilemedi; önceki çıktı geçerli */ } finally {
        onceki?.destroy();
        sade?.destroy();
      }
    }
  } finally {
    doc.destroy();
  }
  if (sonuc.length > boyut * 0.99) return { veri: null };
  ilerleme?.(0.94, 'Metin kontrol ediliyor');
  const son = belgeAc(sonuc);
  try {
    if (!ayni(metinler(son), asil)) throw new PdfHatasi('Küçültürken metin korunamadı; dosya kaydedilmedi.');
  } finally { son.destroy(); }
  return { veri: sonuc };
}
