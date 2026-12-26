import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const GIRDI = path.join(KOK, 'yerel', 'girdi');
export const CIKTI = path.join(KOK, 'yerel', 'cikti');
const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };
export const python = (betik, ...arg) => execFileSync('python', [path.join(KOK, 'test', betik), ...arg.map(String)], { encoding: 'utf8', env, maxBuffer: 1e8 });

export function girdiHazirla() {
  const betik = fs.statSync(path.join(KOK, 'test', 'ornekler.py')).mtimeMs;
  const son = path.join(GIRDI, 'dik.png');
  if (!fs.existsSync(son) || fs.statSync(son).mtimeMs < betik) python('ornekler.py', GIRDI);
  fs.mkdirSync(CIKTI, { recursive: true });
}
export const girdi = (ad) => new Uint8Array(fs.readFileSync(path.join(GIRDI, ad)));
export function yaz(ad, veri) {
  const y = path.join(CIKTI, ad);
  fs.writeFileSync(y, veri);
  return y;
}
export const incele = (is, yol, ...arg) => JSON.parse(python('incele.py', is, yol, ...arg));
