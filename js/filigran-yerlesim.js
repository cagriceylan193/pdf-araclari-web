// Filigranın sayfadaki yerleşimi: yalnız geometri. Koordinatlar görünen sayfaya göredir
// (sol alt köşe 0,0; y yukarı), açı saat yönünün tersinedir.

/** w×h sayfada, dw×dh boyutlu damganın merkezleri ve ölçeği. */
export function yerlesim({ w, h, dw, dh, aci, mod }) {
  const t = (aci * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  if (mod !== 'doseme') {
    const en = Math.abs(dw * c) + Math.abs(dh * s);
    const boy = Math.abs(dw * s) + Math.abs(dh * c);
    // Sığmazsa küçülür; kenarlarda en az %2,5 boşluk kalır.
    return { olcek: Math.min(1, (0.95 * w) / en, (0.95 * h) / boy), merkezler: [[w / 2, h / 2]] };
  }
  const D = Math.ceil(Math.hypot(w, h)) + 2 * Math.max(dw, dh);
  const adimX = dw + Math.max(dw * 0.15, dh * 1.5, 10);
  const adimY = dh + Math.max(dh * 1.6, 10);
  const r = Math.hypot(dw, dh) / 2;
  const merkezler = [];
  // Izgara merkezden başlar: sayfanın tam ortasında her zaman bir damga olur.
  const satir = Math.ceil(D / 2 / adimY);
  const sutun = Math.ceil(D / 2 / adimX) + 1;
  for (let i = -satir; i <= satir; i += 1) {
    const kay = i % 2 ? adimX / 2 : 0;
    for (let j = -sutun; j <= sutun; j += 1) {
      const x = j * adimX + kay;
      const y = i * adimY;
      const X = w / 2 + x * c - y * s;
      const Y = h / 2 + x * s + y * c;
      if (X > -r && X < w + r && Y > -r && Y < h + r) merkezler.push([X, Y]);
    }
  }
  return { olcek: 1, merkezler };
}
