// Çevrimdışı çalışma. Dosya listesi ve sürüm tools/surum.js ile üretilir; elle değiştirmeyin.
/* URETILEN-BAS */
const SURUM = '1.0.0-dd4964e8';
const DOSYALAR = [
  './',
  'LICENSE',
  'css/stil.css',
  'fonts/NotoSans-PDF.ttf',
  'fonts/OFL.txt',
  'ikonlar/apple-touch-icon.png',
  'ikonlar/ikon-192.png',
  'ikonlar/ikon-512.png',
  'ikonlar/ikon-maske-512.png',
  'ikonlar/ikon.svg',
  'index.html',
  'js/app.js',
  'js/arac-duzen.js',
  'js/arac-filigran.js',
  'js/arac-kes.js',
  'js/arac-kucult.js',
  'js/arac-makale.js',
  'js/arac-not.js',
  'js/arac-ocr.js',
  'js/arac-resim.js',
  'js/arac-sifre.js',
  'js/cekirdek.js',
  'js/dosya-karti.js',
  'js/duzen.js',
  'js/filigran-yerlesim.js',
  'js/ikonlar.js',
  'js/isci.js',
  'js/izgara.js',
  'js/jpeg.js',
  'js/kucult.js',
  'js/makale-ag.js',
  'js/makale-oku.js',
  'js/motor.js',
  'js/not-geometri.js',
  'js/not-gorunum.js',
  'js/not-pdf.js',
  'js/ocr-isci.js',
  'js/ocr-oku.js',
  'js/resim-oku.js',
  'js/sayfa-ifadesi.js',
  'js/taslak.js',
  'js/ui.js',
  'js/zip.js',
  'manifest.webmanifest',
  'vendor/mupdf/LICENSE.txt',
  'vendor/mupdf/mupdf-wasm.js',
  'vendor/mupdf/mupdf-wasm.wasm',
  'vendor/mupdf/mupdf.js',
  'vendor/tesseract/LICENSE-tessdata.txt',
  'vendor/tesseract/LICENSE.txt',
  'js/surum.js',
];
const EK = 'ek-a226201a';
const EKLER = [
  'vendor/tesseract/eng.traineddata',
  'vendor/tesseract/tesseract-core-simd-lstm.js',
  'vendor/tesseract/tesseract-core-simd-lstm.wasm',
  'vendor/tesseract/tur.traineddata',
];
/* URETILEN-SON */
const ON = 'pdf-araclari-';
const ONBELLEK = ON + SURUM;
const EK_ONBELLEK = ON + EK;

self.addEventListener('install', (e) => {
  // Hepsi inmeden kurulmaz: yarım sürüm oluşmaz. Eski sürüm, sayfa isteyene dek çalışmayı sürdürür.
  e.waitUntil(caches.open(ONBELLEK).then((c) => c.addAll(DOSYALAR.map((d) => new Request(d, { cache: 'no-cache' })))));
});
self.addEventListener('message', (e) => { if (e.data === 'etkinles') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(ON) && k !== ONBELLEK && k !== EK_ONBELLEK) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const kok = new URL('./', location.href).pathname;
    if (EKLER.includes(u.pathname.slice(kok.length))) {
      const ek = await caches.open(EK_ONBELLEK);
      const v = await ek.match(u.pathname);
      if (v) return v;
      const y = await fetch(e.request);
      // Yer yoksa önbelleğe yazılmaz, iş yine sürer.
      if (y.status === 200) e.waitUntil(ek.put(u.pathname, y.clone()).catch(() => {}));
      return y;
    }
    const c = await caches.open(ONBELLEK);
    const r = await c.match(u.pathname === kok ? './' : e.request, { ignoreSearch: true });
    return r || fetch(e.request);
  })());
});
