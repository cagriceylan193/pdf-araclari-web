// Metin tanıma worker'ı. Yalnız OCR ilk kez çalışınca açılır. Klasik worker'dır: Tesseract çekirdeği modül değil.
/* global importScripts, TesseractCore, ocrKur */
importScripts('../vendor/tesseract/tesseract-core-simd-lstm.js', 'ocr-oku.js');

const V = new URL('../vendor/tesseract/', self.location.href).href;
let bildir = () => {};
let motor = null;
const okuyucular = new Map();
const inen = new Set();

async function verisi(ad) {
  const r = await fetch(V + ad);
  if (!r.ok) throw new Error(`${ad}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

async function kur(dil) {
  if (okuyucular.has(dil)) return okuyucular.get(dil);
  try {
    motor ||= await TesseractCore({ locateFile: (f) => V + f, TesseractProgress: (y) => bildir(y / 100) });
    for (const d of dil.split('+')) {
      if (inen.has(d)) continue;
      motor.FS.writeFile(`${d}.traineddata`, await verisi(`${d}.traineddata`));
      inen.add(d);
    }
  } catch (e) {
    motor = null;
    inen.clear();
    okuyucular.clear();
    throw Object.assign(e, { yukleme: true });
  }
  const o = ocrKur(motor, dil);
  okuyucular.set(dil, o);
  return o;
}

const isler = {
  hazirla: async ({ dil }) => { await kur(dil); },
  oku: async ({ pgm, dil }) => (await kur(dil))(pgm),
};

self.onmessage = async ({ data: { no, is, veri } }) => {
  bildir = (oran) => self.postMessage({ no, ilerleme: [oran] });
  try {
    self.postMessage({ no, sonuc: await isler[is](veri) });
  } catch (e) {
    const hata = e.yukleme
      ? { mesaj: 'Metin tanıma verisi yüklenemedi. İlk kullanımda internet gerekir; bağlanıp yeniden deneyin.', tur: 'yukleme' }
      : { mesaj: 'Metin tanıma yarıda kaldı; bellek yetmemiş olabilir. Daha az sayfayla deneyin.', tur: 'ocr', oldu: true };
    self.postMessage({ no, hata: { ...hata, ayrinti: String(e?.message || e) } });
  }
};
self.postMessage({ hazir: true });
