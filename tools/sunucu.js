// Yerel deneme sunucusu. node tools/sunucu.js [port] ; uygulama /pdf-araclari-web/ altında açılır.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ALT = '/pdf-araclari-web/';
const TUR = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', wasm: 'application/wasm',
  webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', ttf: 'font/ttf', txt: 'text/plain; charset=utf-8', gz: 'application/gzip',
};
const YAYIN = /^(index\.html|manifest\.webmanifest|sw\.js|LICENSE|(css|js|fonts|ikonlar|vendor)\/.+)$/;

/** degistir(ad, veri): testlerde yeni sürüm yayımını benzetmek için. */
export function sunucuAc(port = 0, { degistir } = {}) {
  const s = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (p === '/' || p === ALT.slice(0, -1)) { r.writeHead(302, { location: ALT }).end(); return; }
    p = p.startsWith(ALT) ? path.posix.normalize(p.slice(ALT.length) || 'index.html') : '';
    const yol = path.join(KOK, p);
    if (!YAYIN.test(p) || !fs.existsSync(yol) || !fs.statSync(yol).isFile()) { r.writeHead(404).end('yok'); return; }
    let veri = fs.readFileSync(yol);
    if (degistir) veri = degistir(p, veri) ?? veri;
    r.writeHead(200, { 'content-type': TUR[path.extname(p).slice(1)] || 'text/plain; charset=utf-8', 'cache-control': 'no-cache' }).end(veri);
  });
  return new Promise((coz, ret) => { s.once('error', ret); s.listen(port, '127.0.0.1', () => coz(s)); });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = await sunucuAc(Number(process.argv[2]) || 8080);
  console.log(`http://localhost:${s.address().port}${ALT}`);
}
