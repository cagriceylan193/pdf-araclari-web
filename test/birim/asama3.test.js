import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as c from '../../js/cekirdek.js';
import { notlariOku, notlariYaz, notSayfasi, metinSec } from '../../js/not-pdf.js';
import { sadelestir, satirla, isabet, tasinmis, notKutusu } from '../../js/not-geometri.js';
import { KOK, girdiHazirla, girdi, yaz, incele } from '../ortak.js';

before(() => {
  girdiHazirla();
  c.yaziTipiKur(new Uint8Array(fs.readFileSync(path.join(KOK, 'fonts', 'NotoSans-PDF.ttf'))));
});
const ac = (ad) => c.belgeAc(girdi(`${ad}.pdf`));
const yeni = (sayfa, ...n) => n.map((not) => ({ sayfa, indeks: null, not }));
const NOTLAR = () => [
  { tur: 'kalem', renk: '#ff0000', kalinlik: 6, cizgi: [[[40, 40, 0.5], [120, 40, 0.5]], Array.from({ length: 21 }, (_, i) => [40 + 4 * i, 60, i / 20])] },
  { tur: 'fosfor', renk: '#ffe000', kalinlik: 16, cizgi: [[[40, 100, 0.5], [160, 100, 0.5]]] },
  { tur: 'vurgu', renk: '#00ff00', dortlu: [[40, 130, 160, 130, 40, 150, 160, 150]] },
  { tur: 'alti', renk: '#0000ff', dortlu: [[40, 170, 160, 170, 40, 190, 160, 190]] },
  { tur: 'metin', renk: '#c62828', boy: 14, kutu: [40, 210, 200, 260], yazi: 'ğüşıöçİ deneme\nikinci satır', satirlar: ['ğüşıöçİ deneme', 'ikinci satır'] },
  { tur: 'yapiskan', renk: '#ffcc00', kutu: [220, 40, 244, 64], yazi: 'Yapışkan not: İşlem' },
];
const yakin = (a, b, t = 12) => a.every((v, i) => Math.abs(v - b[i]) <= t);

test('notlar: beş standart tür; düz, döndürülmüş ve kırpılmış sayfada PyMuPDF doğru yerde görür', () => {
  const d = ac('b');
  const y = yaz('notlu.pdf', notlariYaz(d, [0, 1, 2].flatMap((s) => yeni(s, ...NOTLAR())), false));
  const b = incele('notlar', y);
  const beklenen = ['Ink', 'Ink', 'Highlight', 'Underline', 'FreeText', 'Text'];
  b.forEach((s, i) => {
    const mu = i === 0 ? s.mu.slice(1) : s.mu;
    assert.deepEqual(mu.map((a) => a[0]), beklenen, `sayfa ${i + 1}`);
    assert.deepEqual(s.pypdf.filter((t) => t !== '/Widget' && t !== '/Popup' && t !== '/Link').slice(i === 0 ? 1 : 0), beklenen.map((t) => `/${t}`));
    assert.equal(mu[4][1], 'ğüşıöçİ deneme\nikinci satır');
    assert.equal(mu[5][1], 'Yapışkan not: İşlem');
  });
  assert.deepEqual(b[0].mu[0].slice(0, 2), ['Ink', 'El notu'], 'eski açıklama korunur');
  for (const s of [0, 1, 2]) {
    const r = incele('nokta', y, s, 80, 40, 80, 42.5, 45, 62.5, 115, 63.5, 100, 100, 100, 140, 100, 188.6, 230, 46, 100, 205);
    assert.ok(yakin(r[0], [255, 0, 0]) && yakin(r[1], [255, 0, 0]), `kalem ${r}`);
    assert.ok(yakin(r[2], [255, 255, 255]) && yakin(r[3], [255, 0, 0]), `basınç: ince başlar kalın biter ${r}`);
    assert.ok(yakin(r[4], [255, 243, 153]), `fosfor ${r[4]}`);
    assert.ok(yakin(r[5], [140, 255, 140]), `vurgu ${r[5]}`);
    assert.ok(yakin(r[6], [0, 0, 255], 60), `altı çizili ${r[6]}`);
    assert.ok(yakin(r[7], [255, 204, 0]), `yapışkan ${r[7]}`);
    assert.ok(yakin(r[8], [255, 255, 255]), 'boş yer');
  }
});

test('notlar: yeniden açılınca aynen okunur; değiştirilir ve silinir', () => {
  const ilk = notlariYaz(ac('b'), yeni(1, ...NOTLAR()), false);
  const d = c.belgeAc(ilk);
  const o = notlariOku(d, 1);
  assert.deepEqual(o.map((n) => n.tur), NOTLAR().map((n) => n.tur));
  NOTLAR().forEach((n, i) => {
    for (const k of ['renk', 'kalinlik', 'cizgi', 'dortlu', 'yazi', 'boy']) if (n[k] !== undefined) assert.deepEqual(o[i][k], n[k], `${n.tur}.${k}`);
    if (n.kutu) assert.deepEqual(o[i].kutu, n.kutu);
  });
  const son = yaz('notlu2.pdf', notlariYaz(d, [
    { sayfa: 1, indeks: o[0].indeks, not: { ...tasinmis(o[0], 0, 300), renk: '#0000ff' } },
    { sayfa: 1, indeks: o[1].indeks, not: null },
  ], false));
  const b = incele('notlar', son)[1];
  assert.deepEqual(b.mu.map((a) => a[0]), ['Ink', 'Highlight', 'Underline', 'FreeText', 'Text']);
  const r = incele('nokta', son, 1, 80, 40, 80, 340, 100, 100);
  assert.ok(yakin(r[0], [255, 255, 255]) && yakin(r[1], [0, 0, 255]) && yakin(r[2], [255, 255, 255]), `${r}`);
});

test('notlar: başka programın vurgusu ve el yazısı okunur; dokunulmayan aynen kalır', () => {
  const v = notlariOku(ac('a'), 2);
  assert.equal(v.length, 1);
  assert.deepEqual([v[0].tur, v[0].renk], ['vurgu', '#ffff00']);
  const e = notlariOku(ac('b'), 0);
  assert.equal(e[0].tur, 'kalem');
  assert.deepEqual(e[0].cizgi[0][0], [100, 300, 0.5]);
  const once = incele('notlar', yaz('b-asil.pdf', girdi('b.pdf')))[0].mu;
  const sonra = incele('notlar', yaz('b-not.pdf', notlariYaz(ac('b'), yeni(2, NOTLAR()[0]), false)))[0].mu;
  assert.deepEqual(sonra, once);
  assert.throws(() => notlariYaz(ac('b'), [{ sayfa: 0, indeks: 9, not: null }], false), /eşleşmiyor/);
});

test('notlar: düzleştirilmiş kopyada açıklama kalmaz, görünüm aynı, form alanı durur', () => {
  const l = () => [0, 1, 2].flatMap((s) => yeni(s, ...NOTLAR()));
  const a = yaz('notlu.pdf', notlariYaz(ac('b'), l(), false));
  const d = yaz('duz.pdf', notlariYaz(ac('b'), l(), true));
  const b = incele('notlar', d);
  assert.deepEqual(b.map((s) => s.mu.length), [0, 0, 0]);
  assert.equal(b.flatMap((s) => s.pypdf).filter((t) => t === '/Widget').length, incele('notlar', a).flatMap((s) => s.pypdf).filter((t) => t === '/Widget').length);
  assert.ok(incele('fark', a, d) < 0.05);
});

test('sayfa çizimi: gizlenen açıklama görünmez, bölge doğru', () => {
  const d = c.belgeAc(notlariYaz(ac('b'), yeni(2, NOTLAR()[0]), false));
  const px = (g, x, y) => [...g.piksel.slice((y * g.w + x) * 4, (y * g.w + x) * 4 + 3)];
  const tam = notSayfasi(d, 2, [], 1, [0, 0, 400, 600]);
  assert.deepEqual([tam.w, tam.h], [400, 600]);
  assert.ok(yakin(px(tam, 80, 40), [255, 0, 0]));
  assert.ok(yakin(px(notSayfasi(d, 2, [0], 1, [0, 0, 400, 600]), 80, 40), [255, 255, 255]));
  const parca = notSayfasi(d, 2, [], 3, [60, 30, 100, 50]);
  assert.deepEqual([parca.w, parca.h], [120, 60]);
  assert.ok(yakin(px(parca, 60, 30), [255, 0, 0]) && yakin(px(parca, 60, 5), [255, 255, 255]));
});

test('metin seçimi: iki nokta arası satır dörtlüleri', () => {
  const q = metinSec(ac('a'), 0, [70, 80], [400, 90]);
  assert.equal(q.length, 1);
  assert.ok(q[0][0] > 65 && q[0][0] < 80 && q[0][2] > 150 && q[0][1] < 80 && q[0][5] > 88, JSON.stringify(q));
});

test('geometri: sadeleştirme, satırlama, isabet', () => {
  const duz = Array.from({ length: 50 }, (_, i) => [i, 0, 0.5]);
  assert.equal(sadelestir(duz).length, 2);
  assert.ok(sadelestir(duz.map(([x, y], i) => [x, y, i / 49])).length > 12, 'basınç geçişi korunur');
  assert.ok(sadelestir(Array.from({ length: 50 }, (_, i) => [i, 10 * Math.sin(i / 5), 0.5])).length > 8);
  const olc = (s) => s.length;
  assert.deepEqual(satirla('bir iki üç dört', 7, olc), ['bir iki', 'üç dört']);
  assert.deepEqual(satirla('abcdefghij\n\nk', 4, olc), ['abcd', 'efgh', 'ij', '', 'k']);
  const [k, , v, , m] = NOTLAR();
  assert.ok(isabet(k, 80, 44, 4) && !isabet(k, 80, 50, 1) && isabet(v, 50, 140, 0) && isabet(m, 41, 211, 0));
  assert.deepEqual(notKutusu(tasinmis(m, 5, 5)), [45, 215, 205, 265]);
});

// ---- başka programların notları (yabanci.pdf) ----
// yazılan yer, dönük sayfada görünen koordinattır
const yab = (no) => {
  const d = ac('yabanci');
  const l = notlariOku(d, no);
  return { d, l, bul: (tur, sira = 0) => l.filter((n) => n.tur === tur)[sira] };
};
const degis = (sayfa, n, not) => ({ sayfa, indeks: n.indeks, not });
const ayniBolge = (once, sonra, sayfa, [x0, y0, x1, y1], dx, dy) => {
  const k = [];
  for (let i = 0; i <= 24; i += 1) for (let j = 0; j <= 24; j += 1) k.push([x0 + ((x1 - x0) * i) / 24, y0 + ((y1 - y0) * j) / 24]);
  const a = incele('nokta', once, sayfa, ...k.flat());
  const b = incele('nokta', sonra, sayfa, ...k.flatMap(([x, y]) => [x + dx, y + dy]));
  const kotu = a.map((r, i) => Math.max(...r.map((v, j) => Math.abs(v - b[i][j])))).filter((f) => f > 40).length;
  assert.ok(kotu <= 8, `${kotu} nokta farklı`);
  assert.ok(a.some((r) => !yakin(r, [255, 255, 255])), 'bölge boş olmamalı');
};

for (const [ad, tur, sira] of [['yarı saydam çizgi', 'kalem', 0], ['zeminli, çerçeveli metin kutusu', 'metin', 0], ['yazı tipimizde olmayan harfli kutu', 'metin', 1]]) {
  test(`yabancı not: ${ad} taşınınca görünümü aynen kalır (düz ve dönük sayfa)`, () => {
    for (const no of [0, 1]) {
      const { d, bul } = yab(no);
      const n = bul(tur, sira);
      const k = notKutusu(n);
      const [dx, dy] = no ? [-25, 30] : [30, 25];
      const y = yaz('yab-tasi.pdf', notlariYaz(d, [degis(no, n, tasinmis(n, dx, dy))], false));
      const asil = path.join(KOK, 'yerel', 'girdi', 'yabanci.pdf');
      ayniBolge(asil, y, no, k, dx, dy);
      const m = tasinmis(n, dx, dy);
      const o = notlariOku(c.belgeAc(new Uint8Array(fs.readFileSync(y))), no).filter((v) => v.tur === tur)[sira];
      assert.ok(notKutusu(o).every((v, i) => Math.abs(v - notKutusu(m)[i]) < 0.6), `yer ${notKutusu(o)} / ${notKutusu(m)}`);
      // yeniden açıp geri taşımak asıl görünümü verir
      const y2 = yaz('yab-geri.pdf', notlariYaz(c.belgeAc(new Uint8Array(fs.readFileSync(y))), [degis(no, o, tasinmis(o, -dx, -dy))], false));
      assert.ok(incele('fark', asil, y2) < 0.05);
    }
  });
}

test('yabancı not: çizginin rengi değişince saydamlığı kalır', () => {
  const { d, bul } = yab(0);
  const { ozgun, ...n } = bul('kalem');
  const y = yaz('yab-renk.pdf', notlariYaz(d, [degis(0, n, { ...n, renk: '#0000ff' })], false));
  assert.ok(yakin(incele('nokta', y, 0, 110, 60)[0], [153, 153, 255], 6), `${incele('nokta', y, 0, 110, 60)}`);
});

test('yabancı not: biçimi güvenle yeniden üretilemeyen kutu işaretlidir, sade kutu düzenlenir', () => {
  const { bul } = yab(0);
  assert.deepEqual([0, 1, 2].map((i) => !!bul('metin', i).sabit), [true, true, false]);
  assert.ok(!bul('kalem').sabit);
});

test('kilitli açıklama ve IRT yanıtı düzenlenmez, başka not yazılırken aynen kalır', () => {
  const { d, l } = yab(0);
  assert.deepEqual(l.map((n) => n.tur), ['kalem', 'metin', 'metin', 'yapiskan', 'metin']);
  assert.deepEqual(l.map((n) => n.yazi).filter(Boolean), ['Zeminli kutu', 'Kanji 漢字', 'yorum', 'Sade kutu']);
  const asil = incele('notlar', path.join(KOK, 'yerel', 'girdi', 'yabanci.pdf'))[0].mu;
  const y = yaz('yab-ek.pdf', notlariYaz(d, [...yeni(0, NOTLAR()[0]), degis(0, l[0], null)], false));
  assert.deepEqual(incele('notlar', y)[0].mu.slice(0, 6), asil.slice(1));
});

test('notlar: yazılamayan karakter hatası sayfayı ve notu söyler', () => {
  const kotu = { ...NOTLAR()[4], yazi: 'bozuk 漢', satirlar: ['bozuk 漢'] };
  assert.throws(() => notlariYaz(ac('b'), [...yeni(0, NOTLAR()[0]), ...yeni(1, NOTLAR()[1], kotu)], false), (e) => {
    assert.match(e.message, /2\. sayfa.*bozuk.*漢/s);
    assert.deepEqual(e.ek, { sira: 2 });
    return true;
  });
});

test('geometri: 180° ve 90° dönük metnin vurgusuna isabet', () => {
  const q = metinSec(ac('yabanci'), 2, [395, 305], [280, 305]);
  assert.equal(q.length, 1, JSON.stringify(q));
  const v = { tur: 'vurgu', renk: '#ffff00', dortlu: q };
  const [x0, y0, x1, y1] = notKutusu(v);
  assert.ok(isabet(v, (x0 + x1) / 2, (y0 + y1) / 2, 0));
  assert.ok(!isabet(v, (x0 + x1) / 2, y1 + 8, 2));
  for (const [ad, d] of [['180', [100, 50, 20, 50, 100, 30, 20, 30]], ['90', [50, 20, 50, 100, 30, 20, 30, 100]], ['sıra farklı', [20, 30, 100, 30, 100, 50, 20, 50]]]) {
    const n = { tur: 'alti', renk: '#000000', dortlu: [d] };
    const [a, b, c2, e] = notKutusu(n);
    for (const [x, y] of [[(a + c2) / 2, (b + e) / 2], [a + 2, b + 2], [c2 - 2, e - 2], [a + 2, e - 2]]) assert.ok(isabet(n, x, y, 1), `${ad} ${x},${y}`);
    assert.ok(!isabet(n, a - 5, b, 2), ad);
  }
});

test('manifest: kimlik alt yola özgü, köke düşmez', () => {
  const m = JSON.parse(fs.readFileSync(path.join(KOK, 'manifest.webmanifest'), 'utf8'));
  // Kimlik, başlangıç adresinin yoluna değil köküne göre çözülür (W3C manifest)
  assert.equal(new URL(m.id, 'https://ornek.invalid').pathname, '/pdf-araclari-web/');
});
