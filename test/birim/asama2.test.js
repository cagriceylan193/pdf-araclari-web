import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as c from '../../js/cekirdek.js';
import { kucult, icerikGez } from '../../js/kucult.js';
import { KOK, girdiHazirla, girdi, yaz, incele } from '../ortak.js';

before(() => {
  girdiHazirla();
  c.yaziTipiKur(new Uint8Array(fs.readFileSync(path.join(KOK, 'fonts', 'NotoSans-PDF.ttf'))));
});
const ac = (ad) => c.belgeAc(girdi(`${ad}.pdf`));

test('şifrele: AES-256, PyMuPDF ve pypdf doğru şifreyle açar, yanlışla açmaz', () => {
  for (const [i, s] of ['parola123', 'ğüşıöçİ Şifre', 'a,b=c"d\'e(f)\\g%h', 'yes'].entries()) {
    const y = yaz(`sifreli${i}.pdf`, c.sifrele(ac('a'), s));
    const r = incele('sifre', y, s, `${s}x`, '');
    assert.equal(r.gerekli, true);
    assert.deepEqual([r.V, r.R], [5, 6], s);
    assert.deepEqual(r.sonuc, [[true, true], [false, false], [false, false]], s);
  }
});

test('şifre kuralları', () => {
  const h = (s, r) => assert.throws(() => c.sifreHazirla(s), (e) => e.tur === 'sifre' && r.test(e.message));
  h('', /boş/); h('   ', /boş/); h('x'.repeat(41), /çok uzun: 41/); h('a\u00a0b', /özel bir karakter/); h('x²', /özel/); h('a\u200bb', /özel/); h('😀'.repeat(33), /emoji/);
  assert.equal(c.sifreHazirla('g\u0306'), 'ğ');
  assert.throws(() => c.sifrele(ac('a'), ''), /boş/);
});

test('şifre kaldır: yalnız doğru şifreyle; kısıtlıda sahip şifresi', () => {
  assert.equal(c.sifreDurumu(girdi('a.pdf')), 'yok');
  assert.equal(c.sifreDurumu(girdi('sifreli.pdf')), 'acilis');
  assert.equal(c.sifreDurumu(girdi('kisitli.pdf')), 'kisit');
  assert.throws(() => c.sifreKaldir(girdi('sifreli.pdf'), 'yanlis'), (e) => e.message === 'Şifre yanlış.');
  assert.throws(() => c.sifreKaldir(girdi('sifreli.pdf'), ''), /şifresini yazın/);
  assert.throws(() => c.sifreKaldir(girdi('a.pdf'), 'x'), /şifreli değil/);
  assert.throws(() => c.sifreKaldir(girdi('kisitli.pdf'), 'yanlis'), /yanlış/);
  for (const [ad, s] of [['sifreli', 'gizli'], ['kisitli', 'sahip']]) {
    const y = yaz(`${ad}-acik.pdf`, c.sifreKaldir(girdi(`${ad}.pdf`), s));
    assert.equal(incele('sifre', y).yontem, null);
    assert.equal(incele('bilgi', y).sayfalar[4].metin[0], 'SayfaA5');
  }
});

test('hata mesajları şifreyi içermez', () => {
  for (const f of [() => c.sifreKaldir(girdi('sifreli.pdf'), 'cokGizliParola'), () => c.sifreHazirla(`cokGizliParola${'x'.repeat(50)}`)]) {
    assert.throws(f, (e) => !/cokGizliParola/.test(e.message + e.stack.split('\n')[0]));
  }
});

test('küçült: üç düzey, boyut düşer, metin/çizim/yerleşim korunur', () => {
  const kaynak = girdi('fotolu.pdf');
  const eski = incele('bilgi', yaz('fotolu.pdf', kaynak));
  const boylar = ['yuksek', 'dengeli', 'dusuk'].map((d) => {
    const { veri } = kucult(() => c.belgeAc(kaynak), kaynak.length, d);
    const y = yaz(`kucuk-${d}.pdf`, veri);
    const b = incele('bilgi', y);
    assert.deepEqual(b.sayfalar.map((s) => s.metin), eski.sayfalar.map((s) => s.metin));
    const [a, e] = [incele('resimler', y), incele('resimler', yaz('fotolu.pdf', kaynak))];
    assert.deepEqual(a.map((r) => [r[0], r[4], r[5]]), e.map((r) => [r[0], r[4], r[5]]), 'yer ve saydamlık');
    const hedef = { yuksek: 200, dengeli: 150, dusuk: 96 }[d];
    const ilk = a.find((r) => r[0] === 1 && r[4][0] === 72 && r[4][1] === 100);
    assert.ok(Math.abs(ilk[1] / (300 / 72) - hedef) < 3, `${ilk[1]} px`);
    const f = incele('fark', y, yaz('fotolu.pdf', kaynak));
    assert.ok(f < 6, `görünüm farkı ${f}`);
    return veri.length;
  });
  assert.ok(kaynak.length > boylar[0] && boylar[0] > boylar[1] && boylar[1] > boylar[2], `${kaynak.length} > ${boylar}`);
});

test('küçült: küçülmeyen dosyada sonuç vermez', () => {
  const k = girdi('sikisik.pdf');
  assert.equal(kucult(() => c.belgeAc(k), k.length, 'yuksek').veri, null);
});

test('içerik gezgini: iç içe dönüşüm ve ad kaçışı', () => {
  const s = [];
  icerikGez(new TextEncoder().encode('q 2 0 0 2 10 10 cm q 3 0 0 3 0 0 cm /A#42 Do Q /C gs (Do) Tj /D Do Q /E Do BI /W 2 ID xDo q\nEI /F Do'), [1, 0, 0, 1, 0, 0], (a, m) => s.push([a, m[0], m[4]]));
  assert.deepEqual(s, [['AB', 6, 10], ['D', 2, 10], ['E', 1, 0], ['F', 1, 0]]);
});

// ---- OCR: gerçek Tesseract çekirdeği Node'da çalıştırılır ----
let api;
async function tesseract() {
  const { tesseractAc } = await import('./tesseract-node.js');
  api ||= await tesseractAc('tur+eng');
  return api;
}
test('OCR: düz, döndürülmüş ve kırpılmış sayfada metin doğru yerde; görünüm aynı', async () => {
  const oku = await tesseract();
  const doc = ac('tarama');
  assert.deepEqual([0, 1, 2, 3].map((i) => c.metniVar(doc, i)), [false, false, false, true]);
  const sayfalar = [];
  for (const no of [0, 1, 2]) {
    const g = c.ocrGoruntusu(doc, no);
    sayfalar.push({ no, olcek: g.olcek, kelimeler: oku(g.pgm) });
  }
  const y = yaz('ocr.pdf', c.metinKatmani(doc, sayfalar));
  const b = incele('bilgi', y);
  for (const i of [0, 1, 2]) {
    const m = b.sayfalar[i].metin.join(' ');
    for (const s of ["Işık hızı yaklaşık 300.000 km/s'dir.", 'Öğrenciler ölçüm sonuçlarını deftere yazdı.', 'jumps over the lazy dog', 'Çarpışma öncesi ve sonrası']) assert.ok(m.includes(s), `${i + 1}: ${m}`);
  }
  // kelimenin yeri: "Öğrenciler" asıl yazıyla aynı yerde (72, 148 taban; kırpmada 40,60 kayar)
  for (const [i, dx, dy] of [[0, 0, 0], [1, 0, 0], [2, 40, 60]]) {
    const k = b.sayfalar[i].kelime.find((x) => x[0] === 'Öğrenciler');
    assert.ok(Math.abs(k[1] - (72 - dx)) < 3 && k[2] < 148 - dy && k[4] > 144 - dy && k[4] < 162 - dy, JSON.stringify(k));
  }
  assert.ok(incele('fark', y, yaz('tarama.pdf', girdi('tarama.pdf'))) < 0.01);
});

test('küçültme: Decode ile ters çevrilmiş resim aynı renkte kalır', () => {
  const kaynak = girdi('ters.pdf');
  const { veri } = kucult(() => c.belgeAc(kaynak), kaynak.length, 'dengeli');
  assert.ok(veri, 'küçülmeli');
  const y = yaz('ters-kucuk.pdf', veri);
  assert.ok(incele('resimler', y)[0][1] < 1000, 'resim yeniden örneklenmeli');
  assert.ok(incele('fark', path.join(KOK, 'yerel', 'girdi', 'ters.pdf'), y) < 2);
});
