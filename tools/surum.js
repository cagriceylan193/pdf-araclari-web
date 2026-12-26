// Yayınlanan dosyaları tarayıp sw.js'teki listeyi ve js/surum.js'i günceller.
// node tools/surum.js            → günceller
// node tools/surum.js --denetle  → güncel değilse hata verir
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KLASORLER = ['css', 'js', 'fonts', 'ikonlar', 'vendor'];
const TEKLER = ['index.html', 'manifest.webmanifest', 'LICENSE'];
const paket = JSON.parse(fs.readFileSync(path.join(KOK, 'package.json'), 'utf8'));

const gez = (d) => fs.readdirSync(path.join(KOK, d), { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? gez(`${d}/${x.name}`) : [`${d}/${x.name}`]));
const metinMi = (d) => !/\.(wasm|ttf|png|gz)$/.test(d);
const oku = (d) => {
  const v = fs.readFileSync(path.join(KOK, d));
  return metinMi(d) && !d.startsWith('vendor/') ? Buffer.from(v.toString('utf8').replace(/\r\n/g, '\n')) : v;
};

const hepsi = [...TEKLER, ...KLASORLER.flatMap(gez)].filter((d) => d !== 'js/surum.js').sort();
// Büyük OCR dosyaları kurulumda inmez; ilk kullanımda ayrı önbelleğe girer ve yeni sürümlerde yeniden inmez.
const ekMi = (d) => /^vendor\/tesseract\/.+\.(js|wasm|traineddata)$/.test(d);
const dosyalar = hepsi.filter((d) => !ekMi(d));
const ekler = hepsi.filter(ekMi);
const ekOzet = createHash('sha256');
for (const d of ekler) ekOzet.update(d).update(fs.readFileSync(path.join(KOK, d)));
const ekSurum = ekOzet.digest('hex').slice(0, 8);
const ozet = createHash('sha256');
for (const d of dosyalar) ozet.update(d).update(oku(d));
ozet.update(ekSurum);
const surum = `${paket.version}-${ozet.digest('hex').slice(0, 8)}`;

const surumJs = `// tools/surum.js üretir\nexport const SURUM = '${surum}';\n`;
const swYol = path.join(KOK, 'sw.js');
const sw = fs.readFileSync(swYol, 'utf8').replace(/\r\n/g, '\n');
const liste = ['./', ...dosyalar, 'js/surum.js'].map((d) => `  '${d}',`).join('\n');
const yeni = sw.replace(/\/\* URETILEN-BAS \*\/[\s\S]*\/\* URETILEN-SON \*\//, `/* URETILEN-BAS */\nconst SURUM = '${surum}';\nconst DOSYALAR = [\n${liste}\n];\nconst EK = 'ek-${ekSurum}';\nconst EKLER = [\n${ekler.map((d) => `  '${d}',`).join('\n')}\n];\n/* URETILEN-SON */`);
const jsYol = path.join(KOK, 'js', 'surum.js');
const eskiJs = fs.existsSync(jsYol) ? fs.readFileSync(jsYol, 'utf8').replace(/\r\n/g, '\n') : '';

if (process.argv.includes('--denetle')) {
  if (yeni !== sw || eskiJs !== surumJs) {
    console.error('sw.js güncel değil: node tools/surum.js çalıştırın.');
    process.exit(1);
  }
  console.log(`sürüm güncel: ${surum}, ${dosyalar.length + 2} dosya`);
} else {
  fs.writeFileSync(jsYol, surumJs);
  fs.writeFileSync(swYol, yeni);
  console.log(`${surum}: ${dosyalar.length + 2} dosya`);
}
