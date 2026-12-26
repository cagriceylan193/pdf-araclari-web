// Taslak katmanının kenar durumları.
import { test, expect } from './temel.js';

test('Taslak: silinince kapanış yedeği de silinir, geri gelmez', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  const s = await page.evaluate(async () => {
    const t = await import('./js/taslak.js');
    localStorage.setItem('pdf-araclari.acil.deneme', JSON.stringify({ kayit: { ad: 'x.pdf', tarih: 1 }, degisiklik: [['n1', { a: 1 }]] }));
    await t.toparla();
    const once = (await t.listele()).length;
    localStorage.setItem('pdf-araclari.acil.deneme', JSON.stringify({ kayit: { ad: 'x.pdf', tarih: 2 }, degisiklik: [['n2', { a: 2 }]] }));
    await t.sil('deneme');
    const yedek = localStorage.getItem('pdf-araclari.acil.deneme');
    await t.toparla();
    return { once, yedek, sonra: (await t.listele()).length };
  });
  expect(s).toEqual({ once: 1, yedek: null, sonra: 0 });
});

test('Taslak: sürüm alanı olmayan eski kayıt çakışma sayılmaz; kopan bağlantı yeniden açılır', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  const s = await page.evaluate(async () => {
    const baglantilar = [];
    const asil = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function open(...a) { const i = asil.apply(this, a); i.addEventListener('success', () => baglantilar.push(i.result)); return i; };
    const t = await import('./js/taslak.js?deneme');
    await t.listele();
    await new Promise((c, r) => {
      const x = baglantilar[0].transaction(['taslak'], 'readwrite');
      x.objectStore('taslak').put({ id: 'eski', ad: 'x.pdf', tarih: 1, adet: 1, degisen: [['n1', {}]] });
      x.oncomplete = c; x.onerror = r;
    });
    baglantilar[0].close(); // close olayı gelmez
    const durumlar = [];
    const y = new t.Yazici({ id: 'eski', surum: 0, dosya: new File(['a'], 'x.pdf'), birak() {}, durum: (d) => durumlar.push(d), kur: () => ({ ad: 'x.pdf', degisen: [['n1', {}], ['n2', {}]] }) });
    y.degisti('n2');
    await y.yaz();
    return { son: durumlar.at(-1), ayrildi: durumlar.includes('ayrildi'), adet: (await t.listele()).map((k) => k.adet), acilis: baglantilar.length };
  });
  expect(s).toEqual({ son: 'kayitli', ayrildi: false, adet: [2], acilis: 2 });
});

test('Taslak: belge kapanırken eklenen son değişiklik de yazılır', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  const s = await page.evaluate(async () => {
    const t = await import('./js/taslak.js');
    const degisen = [['n1', {}]];
    const y = new t.Yazici({ id: 'kapanan', dosya: new File(['a'], 'x.pdf'), birak() {}, durum() {}, kur: () => ({ ad: 'x.pdf', degisen: [...degisen] }) });
    y.degisti('n1');
    const bitti = y.kapat();
    degisen.push(['n2', {}]); // yazma sürüyor
    y.degisti('n2');
    await bitti;
    return (await t.listele()).map((k) => [k.id, k.adet]);
  });
  expect(s).toEqual([['kapanan', 2]]);
});
