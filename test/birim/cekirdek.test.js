import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as c from '../../js/cekirdek.js';
import { jpegOku } from '../../js/jpeg.js';
import { KOK, girdiHazirla, girdi, yaz, incele } from '../ortak.js';

before(() => {
  girdiHazirla();
  c.yaziTipiKur(new Uint8Array(fs.readFileSync(path.join(KOK, 'fonts', 'NotoSans-PDF.ttf'))));
});
const ac = (ad) => c.belgeAc(girdi(`${ad}.pdf`));
const bilgi = (ad, veri) => incele('bilgi', yaz(ad, veri));
const adlar = (b) => b.sayfalar.map((s) => s.metin.find((m) => m.startsWith('Sayfa')));
const yakin = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m || ''} ${a} ≈ ${b} (±${t})`);

test('açma: şifreli, kısıtlı ve bozuk dosyada anlaşılır hata', () => {
  assert.throws(() => ac('sifreli'), (e) => e.tur === 'sifreli' && /şifreli/.test(e.message));
  assert.throws(() => ac('kisitli'), (e) => e.tur === 'kisitli');
  assert.throws(() => ac('bozuk'), (e) => e.tur === 'bozuk');
  assert.throws(() => c.belgeAc(new Uint8Array(0)), (e) => e.tur === 'bozuk');
  assert.throws(() => c.belgeAc(girdi('dik.png')), (e) => e.tur === 'bozuk');
});

test('belge bilgisi ve sayfa görüntüsü', () => {
  const d = ac('b');
  assert.deepEqual(c.belgeBilgisi(d).boyutlar.map((x) => x.map(Math.round)), [[842, 595], [595, 842], [400, 600]]);
  const g = c.sayfaGoruntusu(d, 1, 200);
  yakin(g.w, 200, 1);
  assert.equal(g.piksel.length, g.w * g.h * 4);
  const k = ac('kirpik');
  assert.ok(c.sayfaGoruntusu(k, 0, 1e6, 1e6).w <= 1100, 'piksel sınırı');
});

test('kes: sıra, yer imleri, bağlantılar', () => {
  const b = bilgi('kes.pdf', c.kes(ac('a'), [5, 2, 11]));
  assert.deepEqual(adlar(b), ['SayfaA5', 'SayfaA2', 'SayfaA11']);
  assert.deepEqual(b.sayfalar[1].baglar.map((x) => x[1] ?? x[2]).sort(), [0, 'https://example.org/']);
  assert.deepEqual(b.toc.map((t) => t[1]).sort(), ['Alt başlık', 'Sonuç', 'İkinci'].sort());
  assert.throws(() => c.kes(ac('a'), []), /seçilmedi/);
  assert.throws(() => c.kes(ac('a'), [13]), /13\. sayfa yok/);
});

test('kes: çıkarılan sayfanın içeriği dosyada kalmaz', () => {
  const y = yaz('gizli.pdf', c.kes(ac('etiketli'), [1]));
  assert.deepEqual(incele('ara', y, 'GIZLI1', 'GIZLI2', 'GIZLI3', 'GIZLI4'), { GIZLI1: true, GIZLI2: false, GIZLI3: false, GIZLI4: false });
});

test('böl: parça sayısı ve sayfaları', () => {
  const p = c.bol(() => ac('a'), 12, 5);
  assert.deepEqual(p.map((v, i) => adlar(bilgi(`bol${i}.pdf`, v))), [
    [1, 2, 3, 4, 5].map((i) => `SayfaA${i}`), [6, 7, 8, 9, 10].map((i) => `SayfaA${i}`), ['SayfaA11', 'SayfaA12']]);
});

test('birleştir: iki kaynak karışık sıra, dönüş, açıklama, form, bağ, yer imi', () => {
  const v = c.duzenle((k) => ac(k), [
    { belge: 'b', sayfa: 1, don: 0 }, { belge: 'a', sayfa: 5, don: 90 }, { belge: 'b', sayfa: 2, don: 90 },
    { belge: 'a', sayfa: 2, don: 0 }, { belge: 'a', sayfa: 3, don: 270 }, { belge: 'b', sayfa: 3, don: 180 }]);
  const b = bilgi('birlesik.pdf', v);
  assert.deepEqual(adlar(b), ['SayfaB1', 'SayfaA5', 'SayfaB2', 'SayfaA2', 'SayfaA3', 'SayfaB3']);
  assert.deepEqual(b.sayfalar.map((s) => s.don), [0, 90, 180, 0, 270, 90]);
  assert.deepEqual(b.sayfalar[0].aciklama, [['Ink', 'El notu']]);
  assert.ok(b.sayfalar[0].metin.includes('FormDegeri'), 'form değeri sayfada görünür');
  assert.equal(b.sayfalar[4].aciklama[0][0], 'Highlight');
  assert.deepEqual(b.sayfalar[3].baglar.map((x) => x[1] ?? x[2]).sort(), [1, 'https://example.org/']);
  assert.deepEqual(b.toc, [[1, 'İkinci', 2], [2, 'Alt başlık', 4]].map((x) => x));
  assert.deepEqual([b.sayfalar[5].w, b.sayfalar[5].h], [400, 600]);
});

test('birleştir: kullanılmayan sayfa ve kaynak dosyaya karışmaz', () => {
  const y = yaz('karisik.pdf', c.duzenle((k) => ac(k), [{ belge: 'a', sayfa: 2 }, { belge: 'etiketli', sayfa: 1 }]));
  assert.deepEqual(incele('ara', y, 'GIZLI1', 'GIZLI3', 'SayfaA5'), { GIZLI1: true, GIZLI3: false, SayfaA5: false });
});

test('tek kaynakta sırala + döndür; form alanı korunur', () => {
  const b = bilgi('tek.pdf', c.duzenle((k) => ac(k), [{ belge: 'b', sayfa: 3, don: 90 }, { belge: 'b', sayfa: 1, don: 0 }]));
  assert.deepEqual(adlar(b), ['SayfaB3', 'SayfaB1']);
  assert.deepEqual(b.sayfalar.map((s) => s.don), [0, 0]);
  assert.throws(() => c.duzenle(() => null, []), /sayfa kalmadı/);
});

test('sayfa numarası: kırpılmış ve döndürülmüş sayfada görünen altın ortasında', () => {
  const og = [1, 2, 3, 4, 5, 6].map((s) => ({ belge: 'kirpik', sayfa: s, don: 0 }));
  const v = c.duzenle((k) => ac(k), og, { dikey: 'alt', yatay: 'orta', baslangic: 7, ilkAtla: true });
  const b = bilgi('numara.pdf', v);
  assert.equal(b.sayfalar[0].metin.length, 0);
  b.sayfalar.slice(1).forEach((s, i) => assert.deepEqual(s.metin, [String(8 + i)]));
  incele('renk', yaz('numara.pdf', v), '0,0,0', 200).slice(1).forEach((r) => {
    yakin((r.kutu[0] + r.kutu[2]) / 2, r.w / 2, 1.5, 'yatay orta');
    yakin(r.h - r.kutu[3], Math.min(r.w, r.h) * 0.05, 1.5, 'alttan boşluk');
  });
  const ust = c.duzenle((k) => ac(k), og, { dikey: 'ust', yatay: 'sag', baslangic: 1, ilkAtla: false });
  incele('renk', yaz('numara2.pdf', ust), '0,0,0', 200).forEach((r) => {
    yakin(r.w - r.kutu[2], Math.min(r.w, r.h) * 0.05, 2);
    yakin(r.kutu[1], Math.min(r.w, r.h) * 0.05, 2);
  });
});

const AYAR = { tur: 'metin', metin: 'ğüşıöçİ TASLAK', boyut: 40, renk: '#ff0000', opaklik: 1, aci: 30, mod: 'tek' };

test('filigran: Türkçe metin çıktıda okunur, yazı tipi gömülü, görünen sayfanın tam ortasında', () => {
  const y = yaz('filigran.pdf', c.filigranla(ac('kirpik'), { ...AYAR, aci: 0 }));
  const b = incele('bilgi', y);
  b.sayfalar.forEach((s) => {
    assert.equal(s.metin.join(' '), 'ğüşıöçİ TASLAK');
    assert.ok(s.yazi.some((f) => /Noto/.test(f)));
  });
  incele('renk', y, '255,0,0', 90).forEach((r, i) => {
    yakin((r.kutu[0] + r.kutu[2]) / 2, r.w / 2, 1.5, `sayfa ${i + 1} x`);
    yakin((r.kutu[1] + r.kutu[3]) / 2, r.h / 2, 1.5, `sayfa ${i + 1} y`);
    // döndürülmüş sayfada da okunur yönde kalır
    assert.ok(r.kutu[2] - r.kutu[0] > r.kutu[3] - r.kutu[1], `sayfa ${i + 1} yön`);
  });
});

test('filigran: açı saat yönünün tersine, görünen sayfaya göre', () => {
  const y = yaz('aci.pdf', c.filigranla(ac('kirpik'), { ...AYAR, metin: 'IIIIIIIIIIII', aci: 45 }));
  incele('renk', y, '255,0,0', 90).forEach((r, i) => {
    const kaymalar = [-4, -2, 0, 2, 4];
    const p = incele('ornekle', y, i + 1, ...[[40, -40], [40, 40], [-40, -40]].flatMap(([dx, dy]) => kaymalar
      .map((k) => `${0.5 + (dx + k) / r.w},${0.5 + dy / r.h}`))).map((x) => x[0] > 200 && x[1] < 150);
    assert.ok(p.slice(0, 5).some(Boolean), `sayfa ${i + 1}: sağ üst dolu`);
    assert.ok(!p.slice(5).some(Boolean), `sayfa ${i + 1}: sağ alt ve sol üst boş`);
  });
});

test('filigran: sığmayan metin küçülür, opaklık uygulanır, eski metin seçilebilir kalır', () => {
  const y = yaz('filigran2.pdf', c.filigranla(ac('a'), { ...AYAR, metin: 'ÇOK UZUN BİR FİLİGRAN METNİ', boyut: 200, aci: 0, opaklik: 0.5 }));
  const [r] = incele('renk', y, '255,128,128', 12);
  assert.ok(r.kutu[0] >= 10 && r.kutu[2] <= 585, JSON.stringify(r));
  assert.ok(incele('bilgi', y).sayfalar[0].metin.includes('SayfaA1'));
});

test('filigran: döşeme sayfayı kaplar', () => {
  const y = yaz('dose.pdf', c.filigranla(ac('kirpik'), { ...AYAR, metin: 'ÖRNEK', boyut: 24, mod: 'doseme', aci: 45 }));
  incele('renk', y, '255,0,0', 90).forEach((r) => {
    assert.ok(r.kutu[0] < 40 && r.kutu[1] < 40 && r.w - r.kutu[2] < 40 && r.h - r.kutu[3] < 40, JSON.stringify(r));
  });
  assert.ok(incele('bilgi', y).sayfalar[0].metin.filter((m) => m === 'ÖRNEK').length > 15);
});

test('filigran: saydam logo ortada, saydam bölge altını örtmez', () => {
  const y = yaz('logo.pdf', c.filigranla(ac('kirpik'), { ...AYAR, tur: 'logo', logo: girdi('saydam.png'), logoOran: 0.5, aci: 0 }));
  incele('renk', y, '255,0,0', 60).forEach((r) => {
    yakin((r.kutu[0] + r.kutu[2]) / 2, r.w / 2, 1.5);
    yakin((r.kutu[1] + r.kutu[3]) / 2, r.h / 2, 1.5);
    yakin(r.kutu[2] - r.kutu[0], r.w * 0.5 * 0.8, 3, 'genişlik');
  });
  assert.deepEqual(incele('ornekle', y, 1, '0.27,0.36'), [[255, 255, 255]]);
});

test('filigran: hatalar ve önizleme katmanı', () => {
  assert.throws(() => c.filigranla(ac('a'), { ...AYAR, metin: ' ' }), /metnini yazın/);
  assert.throws(() => c.filigranla(ac('a'), { ...AYAR, metin: 'A😀' }), /😀/);
  const k = c.filigranKatmani(400, 600, AYAR, 200);
  let dolu = 0;
  for (let i = 3; i < k.piksel.length; i += 4) dolu += k.piksel[i] > 0;
  assert.ok(dolu > 200 && dolu < k.w * k.h * 0.3);
  assert.equal(k.piksel[3], 0);
});

test('q dengesi: metin, yorum ve satır içi resim içindeki q sayılmaz', () => {
  const q = (s) => c.qDengesi(new TextEncoder().encode(s));
  assert.deepEqual(q('q Q'), [0, 0]);
  assert.deepEqual(q('q q Q'), [0, 1]);
  assert.deepEqual(q('Q Q q'), [2, 1]);
  assert.deepEqual(q('(q \\( q) Tj % q\n /q gs <71> Tj [(q)] TJ'), [0, 0]);
  assert.deepEqual(q('q BI /W 1 ID q q q\nEI Q'), [0, 0]);
});

test('resim: 8 EXIF yönü doğru, özgün JPEG gömülür, gizli bilgi çıkar', () => {
  const renkler = [[255, 0, 0], [0, 160, 0], [0, 0, 255], [255, 255, 0]];
  const v = c.resimdenPdf([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ veri: () => girdi(`yon${i}.jpg`), ad: `yon${i}` })), 'resim');
  const y = yaz('resim.pdf', v);
  const b = incele('bilgi', y);
  assert.equal(b.sayfa, 8);
  b.sayfalar.forEach((s, i) => {
    assert.deepEqual([s.w, s.h], [192, 115], `yön ${i + 1}`); // 150 dpi
    incele('ornekle', y, i + 1, '0.25,0.25', '0.75,0.25', '0.25,0.75', '0.75,0.75')
      .forEach((p, k) => p.forEach((x, j) => yakin(x, renkler[k][j], 12, `yön ${i + 1} köşe ${k}`)));
  });
  assert.deepEqual(incele('ara', y, 'GizliKamera', 'GizliYorum', 'Exif'), { GizliKamera: false, GizliYorum: false, Exif: false });
  assert.equal(jpegOku(girdi('yon6.jpg')).yon, 6);
});

test('resim: A4 sığdırma, yatay/dikey, PNG saydamlık, CMYK, dpi, döndürme', () => {
  const r = (ad, don = 0) => ({ veri: () => girdi(ad), ad, don });
  const y = yaz('a4.pdf', c.resimdenPdf([r('yon1.jpg'), r('dik.png'), r('saydam.png'), r('cmyk.jpg'), r('yon1.jpg', 90)], 'a4'));
  assert.deepEqual(incele('bilgi', y).sayfalar.map((s) => [s.w, s.h]), [[842, 595], [595, 842], [595, 842], [842, 595], [595, 842]]);
  assert.deepEqual(incele('ornekle', y, 1, '0.01,0.01'), [[255, 255, 255]]);
  assert.deepEqual(incele('ornekle', y, 3, '0.5,0.5', '0.07,0.18'), [[255, 0, 0], [255, 255, 255]]);
  // saat yönünde 90°: sol alttaki mavi sol üste gelir
  incele('ornekle', y, 5, '0.25,0.25')[0].forEach((x, j) => yakin(x, [0, 0, 255][j], 12));
  const [k] = incele('ornekle', y, 4, '0.25,0.25');
  assert.ok(k[0] > 200 && k[1] < 80, `CMYK kırmızı: ${k}`);
  assert.equal(bilgi('dpi.pdf', c.resimdenPdf([r('dpi300.jpg')], 'resim')).sayfalar[0].w, 96);
  assert.throws(() => c.resimdenPdf([{ veri: () => new Uint8Array([1, 2, 3]), ad: 'x.jpg' }], 'a4'), /x\.jpg açılamadı/);
});
