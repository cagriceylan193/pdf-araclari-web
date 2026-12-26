// Uygulamanın OCR işçisindeki okuma kodunu Node'da çalıştırır.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { KOK } from '../ortak.js';

const V = path.join(KOK, 'vendor', 'tesseract');
export async function tesseractAc(dil) {
  const kod = fs.readFileSync(path.join(V, 'tesseract-core-simd-lstm.js'), 'utf8');
  const m = { exports: {} };
  new Function('module', 'exports', 'require', '__dirname', '__filename', kod)(m, m.exports, createRequire(import.meta.url), V, path.join(V, 'x.js'));
  const s = {};
  new Function('self', fs.readFileSync(path.join(KOK, 'js', 'ocr-oku.js'), 'utf8'))(s);
  const M = await m.exports({ locateFile: (f) => path.join(V, f), TesseractProgress() {} });
  for (const d of dil.split('+')) M.FS.writeFile(`${d}.traineddata`, fs.readFileSync(path.join(V, `${d}.traineddata`)));
  return s.ocrKur(M, dil);
}
