import test from 'node:test';
import assert from 'node:assert/strict';
import { ifadeCoz, ilkN, sonN, ozet, bolmeAraliklari, bolmeAdlari, SayfaHatasi } from '../../js/sayfa-ifadesi.js';

test('geçerli ifadeler', () => {
  const d = (i, n, s) => assert.deepEqual(ifadeCoz(i, n), s, i);
  d('1-3, 5', 10, [1, 2, 3, 5]);
  d('8-', 10, [8, 9, 10]);
  d('-3', 10, [1, 2, 3]);
  d('9-son', 10, [9, 10]);
  d('SON', 10, [10]);
  d('son-son', 10, [10]);
  d('-son', 3, [1, 2, 3]);
  d('5, 1-3', 10, [5, 1, 2, 3]);
  d('1-3, 2-4, 1', 10, [1, 2, 3, 4]);
  d(' 1 - 2 ; 4 ,, ', 10, [1, 2, 4]);
  d('1–3', 10, [1, 2, 3]);
  d('1−2', 10, [1, 2]);
  d('01', 10, [1]);
});

test('hatalı ifadeler anlaşılır mesaj verir', () => {
  const h = (i, n, r) => assert.throws(() => ifadeCoz(i, n), (e) => e instanceof SayfaHatasi && r.test(e.message), i);
  h('', 10, /boş/); h('  ', 10, /boş/); h(', ,', 10, /boş/); h(null, 10, /boş/);
  h('0', 10, /0 geçersiz/); h('0-3', 10, /0 geçersiz/);
  h('11', 10, /11\. sayfa yok.*10 sayfa/); h('5-99', 10, /99\. sayfa yok/);
  h('10-5', 10, /ters aralık.*5-10/); h('son-1', 10, /ters/);
  h('-', 10, /anlaşılamadı/); h('a', 10, /anlaşılamadı/); h('1-2-3', 10, /anlaşılamadı/);
  h('1.5', 10, /anlaşılamadı/); h('--3', 10, /anlaşılamadı/); h('1son', 10, /anlaşılamadı/);
  h('5 10', 10, /virgül/); h('1', 0, /hiç sayfa/);
});

test('ilk/son N, özet ve gidiş dönüş', () => {
  assert.deepEqual(ilkN(3, 10), [1, 2, 3]);
  assert.deepEqual(ilkN(99, 4), [1, 2, 3, 4]);
  assert.deepEqual(sonN(3, 10), [8, 9, 10]);
  assert.deepEqual(sonN(99, 3), [1, 2, 3]);
  for (const n of [0, -1, 1.5, NaN]) { assert.throws(() => ilkN(n, 5)); assert.throws(() => sonN(n, 5)); }
  assert.equal(ozet([1, 2, 3, 4, 7, 9, 10]), '1-4, 7, 9-10');
  assert.equal(ozet([]), '');
  assert.equal(ozet([1, 3, 5, 7], 2), '1, 3, …');
  for (const s of [[5, 1, 2], [3, 2, 1], [1], [9, 10, 4, 5, 6]]) assert.deepEqual(ifadeCoz(ozet(s), 10), s);
});

test('bölme aralıkları ve adları', () => {
  assert.deepEqual(bolmeAraliklari(10, 4), [[1, 4], [5, 8], [9, 10]]);
  assert.deepEqual(bolmeAraliklari(4, 2), [[1, 2], [3, 4]]);
  assert.equal(bolmeAraliklari(5, 1).length, 5);
  assert.throws(() => bolmeAraliklari(5, 5), /en fazla 4/);
  assert.throws(() => bolmeAraliklari(5, 0), /en az 1/);
  assert.throws(() => bolmeAraliklari(1, 1), /Tek sayfalık/);
  assert.deepEqual(bolmeAdlari('x_bolum', 2), ['x_bolum_01.pdf', 'x_bolum_02.pdf']);
  assert.equal(bolmeAdlari('x', 120)[0], 'x_001.pdf');
});
