// ikonlar/ikon.svg'den PNG simgeleri üretir (Playwright WebKit gerekir).
import { webkit } from '@playwright/test';
import fs from 'node:fs';

const cizim = `<g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 6.5h7l5 5V25a1.500 1.500 0 0 1-1.500 1.500H11A1.500 1.500 0 0 1 9.500 25V8A1.500 1.500 0 0 1 11 6.500z"/><path d="M18 6.500v5h5"/></g><path d="M5 18.500h22" stroke="#5161e6" stroke-width="4"/><path d="M5.500 18.500h21" stroke="#fff" stroke-width="2" stroke-dasharray="2.600 2.200" stroke-linecap="round"/>`.replace(/(\.\d)00/g, '$1');
const svg = (zemin, ic) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${zemin}${ic}</svg>`;
const yuvarlak = '<rect x="1" y="1" width="30" height="30" rx="7" fill="#5161e6"/>';
const tam = '<rect width="32" height="32" fill="#5161e6"/>';
fs.writeFileSync('ikonlar/ikon.svg', `${svg(yuvarlak, cizim)}\n`);

const t = await webkit.launch();
for (const [ad, b, s] of [
  ['apple-touch-icon', 180, svg(tam, cizim)], ['ikon-192', 192, svg(yuvarlak, cizim)], ['ikon-512', 512, svg(yuvarlak, cizim)],
  ['ikon-maske-512', 512, svg(tam, `<g transform="translate(3.200 3.200) scale(.8)">${cizim}</g>`)]]) {
  const p = await t.newPage({ viewport: { width: b, height: b } });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${s}`);
  await p.screenshot({ path: `ikonlar/${ad}.png`, omitBackground: true });
  await p.close();
}
await t.close();
