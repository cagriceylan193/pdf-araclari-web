// Resim dosyalarını PDF'e hazırlama. JPEG ve PNG olduğu gibi kalır; HEIC, WEBP gibi biçimler
// tarayıcının çözebildiği ölçüde JPEG'e çevrilir.
import { Hata } from './motor.js';

const ENCOK = 16e6; // iPad'de tek tuval sınırı (piksel)

async function yukle(blob) {
  const url = URL.createObjectURL(blob);
  const r = new Image();
  r.src = url;
  try {
    await r.decode();
    return { r, bitir: () => { r.src = ''; URL.revokeObjectURL(url); } };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

function ciz(r, w, h, zemin) {
  const t = document.createElement('canvas');
  t.width = Math.max(1, Math.round(w));
  t.height = Math.max(1, Math.round(h));
  const c = t.getContext('2d');
  if (zemin) {
    c.fillStyle = zemin;
    c.fillRect(0, 0, t.width, t.height);
  }
  c.imageSmoothingQuality = 'high';
  c.drawImage(r, 0, 0, t.width, t.height);
  return t;
}

const bloba = (t, tur, k) => new Promise((coz, ret) => {
  t.toBlob((b) => {
    t.width = 0;
    if (b) coz(b);
    else ret(new Error('toBlob'));
  }, tur, k);
});

/** → { dosya: Blob (JPEG/PNG), w, h } ; w,h EXIF yönü uygulanmış boyut */
export async function resimHazirla(dosya) {
  const bas = new Uint8Array(await dosya.slice(0, 12).arrayBuffer());
  const dogrudan = (bas[0] === 0xff && bas[1] === 0xd8) || (bas[0] === 0x89 && bas[1] === 0x50);
  let y;
  try { y = await yukle(dosya); } catch {
    const heic = /hei[cf]$/i.test(dosya.name) || /ftyp(hei|mif|msf)/.test(String.fromCharCode(...bas).slice(4));
    throw new Hata({
      tur: 'resim',
      mesaj: heic
        ? 'Bu tarayıcı HEIC resmi açamıyor. iPadOS 17 ve üstünde açılır; ya da resmi JPG olarak kaydedip deneyin.'
        : 'Resim açılamadı. Dosya bozuk ya da desteklenmeyen bir biçimde.',
    });
  }
  const { r, bitir } = y;
  const [w, h] = [r.naturalWidth, r.naturalHeight];
  try {
    if (!w || !h) throw new Hata({ tur: 'resim', mesaj: 'Resmin boyutu okunamadı.' });
    if (dogrudan) return { dosya, w, h };
    const o = Math.min(1, Math.sqrt(ENCOK / (w * h)));
    const b = await bloba(ciz(r, w * o, h * o, '#fff'), 'image/jpeg', 0.92);
    return { dosya: b, w: Math.round(w * o), h: Math.round(h * o) };
  } finally { bitir(); }
}

export async function resimKucuk(dosya, en) {
  const { r, bitir } = await yukle(dosya);
  try { return ciz(r, en, (en * r.naturalHeight) / r.naturalWidth); } finally { bitir(); }
}

/** Logo: yönü düzeltilmiş, saydamlığı korunan PNG baytları. */
export async function logoHazirla(dosya, enCok = 1600) {
  let y;
  try { y = await yukle(dosya); } catch { throw new Hata({ tur: 'resim', mesaj: 'Logo açılamadı. PNG ya da JPG seçin.' }); }
  const { r, bitir } = y;
  try {
    const o = Math.min(1, enCok / Math.max(r.naturalWidth, r.naturalHeight));
    const b = await bloba(ciz(r, r.naturalWidth * o, r.naturalHeight * o), 'image/png');
    return new Uint8Array(await b.arrayBuffer());
  } finally { bitir(); }
}
