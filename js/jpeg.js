// JPEG'i yeniden sıkıştırmadan PDF'e gömmek için başlık okuma ve gizli bilgi temizliği.

const u16 = (v, i, le) => (le ? v[i] | (v[i + 1] << 8) : (v[i] << 8) | v[i + 1]);
const u32 = (v, i, le) => (le ? u16(v, i, le) + u16(v, i + 2, le) * 65536 : u16(v, i, le) * 65536 + u16(v, i + 2, le));
const ascii = (v, i, n) => String.fromCharCode(...v.subarray(i, i + n));

function exifYonu(v, i, son) {
  const le = ascii(v, i, 2) === 'II';
  if (!le && ascii(v, i, 2) !== 'MM') return 1;
  const ifd = i + u32(v, i + 4, le);
  if (ifd + 2 > son) return 1;
  const n = u16(v, ifd, le);
  for (let k = 0; k < n; k += 1) {
    const g = ifd + 2 + k * 12;
    if (g + 12 > son) break;
    if (u16(v, g, le) === 0x0112) {
      const yon = u16(v, g + 8, le);
      return yon >= 1 && yon <= 8 ? yon : 1;
    }
  }
  return 1;
}

export const jpegMi = (v) => v.length > 3 && v[0] === 0xff && v[1] === 0xd8 && v[2] === 0xff;
export const pngMi = (v) => v.length > 8 && v[0] === 0x89 && ascii(v, 1, 3) === 'PNG';

/**
 * Boyut, EXIF yönü ve çözünürlüğü okur; Exif/XMP/yorum bölümlerini (konum, cihaz, tarih)
 * çıkarılmış kopyayı verir. Görüntü verisine dokunmaz. Okunamazsa null.
 */
export function jpegOku(v) {
  if (!jpegMi(v)) return null;
  const parcalar = [v.subarray(0, 2)];
  let w = 0;
  let h = 0;
  let yon = 1;
  let dpi = 0;
  let i = 2;
  while (i + 4 <= v.length) {
    if (v[i] !== 0xff) return null;
    const tur = v[i + 1];
    if (tur === 0xff) { i += 1; continue; }
    const boy = u16(v, i + 2) + 2;
    const son = i + boy;
    if (boy < 4 || son > v.length) return null;
    let kalsin = true;
    if (tur >= 0xc0 && tur <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(tur)) {
      h = u16(v, i + 5);
      w = u16(v, i + 7);
    } else if (tur === 0xe0 && ascii(v, i + 4, 4) === 'JFIF') {
      const birim = v[i + 11];
      const d = u16(v, i + 12);
      if (birim === 1) dpi = d;
      if (birim === 2) dpi = d * 2.54;
    } else if (tur === 0xe1) {
      if (ascii(v, i + 4, 4) === 'Exif') yon = exifYonu(v, i + 10, son);
      kalsin = false;
    } else if (tur === 0xe2) {
      kalsin = ascii(v, i + 4, 11) === 'ICC_PROFILE';
    } else if ((tur > 0xe2 && tur <= 0xef && tur !== 0xee) || tur === 0xfe) {
      kalsin = false;
    }
    if (tur === 0xda) {
      if (!w || !h) return null;
      parcalar.push(v.subarray(i));
      break;
    }
    if (kalsin) parcalar.push(v.subarray(i, son));
    i = son;
  }
  if (!w || !h) return null;
  const veri = new Uint8Array(parcalar.reduce((t, p) => t + p.length, 0));
  let y = 0;
  for (const p of parcalar) { veri.set(p, y); y += p.length; }
  return { veri, w, h, yon, dpi };
}
