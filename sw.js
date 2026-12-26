// Çevrimdışı çalışma. Dosya listesi ve sürüm tools/surum.js ile üretilir; elle değiştirmeyin.
/* URETILEN-BAS */
const SURUM = '1.0.0-6803ebb0';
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
  'js/arac-resim.js',
  'js/cekirdek.js',
  'js/duzen.js',
  'js/filigran-yerlesim.js',
  'js/ikonlar.js',
  'js/isci.js',
  'js/izgara.js',
  'js/jpeg.js',
  'js/motor.js',
  'js/resim-oku.js',
  'js/sayfa-ifadesi.js',
  'js/ui.js',
  'js/zip.js',
  'manifest.webmanifest',
  'vendor/mupdf/LICENSE.txt',
  'vendor/mupdf/mupdf-wasm.js',
  'vendor/mupdf/mupdf-wasm.wasm',
  'vendor/mupdf/mupdf.js',
  'js/surum.js',
];
/* URETILEN-SON */
const ON = 'pdf-araclari-';
const ONBELLEK = ON + SURUM;

self.addEventListener('install', (e) => {
  // Hepsi inmeden kurulmaz: yarım sürüm oluşmaz. Eski sürüm, sayfa isteyene dek çalışmayı sürdürür.
  e.waitUntil(caches.open(ONBELLEK).then((c) => c.addAll(DOSYALAR.map((d) => new Request(d, { cache: 'no-cache' })))));
});
self.addEventListener('message', (e) => { if (e.data === 'etkinles') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(ON) && k !== ONBELLEK) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(ONBELLEK);
    const kok = new URL('./', location.href).pathname;
    const r = await c.match(u.pathname === kok ? './' : e.request, { ignoreSearch: true });
    return r || fetch(e.request);
  })());
});
