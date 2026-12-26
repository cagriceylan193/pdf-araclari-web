// Not Al: üst üste gelen açma/kapama istekleri not kaybettirmez, boş taslak bırakmaz.
import fs from 'node:fs';
import { test, expect, dosyaVer, g } from './temel.js';
import { KAYNAK, cevap, pdf, cr, oa, surum, sahteAg, ara } from './makale-sahte.js';

test.use({ izinliDis: KAYNAK, serviceWorkers: 'block' });
const ad = (page) => page.locator('.not-alan .dosya-bilgi');
const ciz = async (page) => {
  const s = page.locator('.not-sayfa.dolu').first();
  await expect(s).toBeVisible();
  const k = await s.boundingBox();
  await page.mouse.move(k.x + 60, k.y + 90); await page.mouse.down(); await page.mouse.move(k.x + 200, k.y + 150, { steps: 4 }); await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Geri al' })).toBeEnabled();
};
const kayitlar = (page) => page.evaluate(() => new Promise((coz) => {
  const i = indexedDB.open('pdf-araclari');
  i.onsuccess = () => { const t = i.result.transaction(['taslak', 'dosya']); const a = t.objectStore('taslak').getAll(); const b = t.objectStore('dosya').getAllKeys(); t.oncomplete = () => { coz({ taslak: a.result.map((k) => [k.ad, k.adet]).sort(), dosya: b.result.length }); i.result.close(); }; };
}));
/** Adı verilen dosyanın işçideki açılışını geciktirir (büyük dosya gibi) */
const geciktir = (page) => page.addInitScript(() => {
  window.gecikme = {};
  const asil = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function postMessage(m, ...a) {
    const n = Object.entries(window.gecikme).find(([k]) => JSON.stringify(m, (x, v) => (v instanceof File ? v.name : v)).includes(k));
    if (n) setTimeout(() => asil.call(this, m, ...a), n[1]); else asil.call(this, m, ...a);
  };
});
const birak = (page, dosyalar, ara_) => page.evaluate(async ([l, ms]) => {
  for (const [n, b64] of l) {
    const d = new DataTransfer();
    d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], n, { type: 'application/pdf', lastModified: 5000 }));
    document.querySelector('.arac:not([hidden])').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d }));
    await new Promise((c) => { setTimeout(c, ms); });
  }
}, [dosyalar.map(([n, y]) => [n, fs.readFileSync(g(y)).toString('base64')]), ara_]);

test('Yarış: iki makale art arda Not Al’da açılınca çizilen not kaybolmaz', async ({ page, sunucu, uyg }) => {
  await geciktir(page);
  await sahteAg(page, Object.fromEntries([['bir', 'Birinci'], ['iki', 'İkinci']].map(([d, b], i) => [`10.1000/${d}`, { cr: cevap(cr(b)), oa: cevap(oa([surum('submittedVersion', `https://arxiv.org/pdf/2101.0000${i + 1}`)])) }])), { arxiv: pdf() });
  await page.goto(`${sunucu.adres}#makale`);
  await ara(page, '10.1000/bir 10.1000/iki');
  await expect(page.locator('.makale-durum')).toHaveText('2 makale bulundu.');
  for (const i of [0, 1]) { // önceden iner
    await page.getByRole('button', { name: 'Kaydet / Paylaş' }).nth(i).click();
    await page.locator('dialog.sonuc').getByRole('button', { name: 'Kapat' }).click();
  }
  await page.evaluate(() => {
    window.gecikme = { 'İkinci': 2500 };
    const [a, b] = [...document.querySelectorAll('.makale .btn.ana')];
    a.click(); setTimeout(() => b.click(), 60);
  });
  await expect(ad(page)).toContainText('Birinci');
  await ciz(page);
  await page.waitForTimeout(3500);
  await expect(ad(page), 'açık belge değişmedi').toContainText('Birinci');
  await expect(page.getByRole('button', { name: 'Geri al' })).toBeEnabled();
  await expect.poll(async () => (await kayitlar(page)).taslak).toEqual([['Örnek_2021_Birinci.pdf', 1]]);
});

test('Yarış: iki dosya art arda bırakılınca ve taslak sürerken; not ve taslak durur', async ({ page, sunucu, uyg }) => {
  await geciktir(page);
  await page.goto(`${sunucu.adres}#not`);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  await ciz(page);
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  const surdur = page.getByRole('button', { name: 'a.pdf taslağını sürdür' });
  await expect(surdur).toBeVisible();
  // taslak açılırken başka dosya bırakılır
  await page.evaluate(() => { window.gecikme = { 'gec.pdf': 2500 }; });
  await surdur.evaluate((b) => b.click());
  await birak(page, [['gec.pdf', 'b.pdf'], ['gec.pdf', 'b.pdf']], 30);
  await expect(ad(page)).toContainText('a.pdf');
  await ciz(page);
  await page.waitForTimeout(3500);
  await expect(ad(page)).toContainText('a.pdf');
  await expect.poll(async () => (await kayitlar(page)).taslak).toEqual([['a.pdf', 2]]);
});

test('Yarış: aynı dosyaya çift dokunuş tek belge açar, boş taslak bırakmaz; kapat’a çift dokunuş', async ({ page, sunucu, uyg }) => {
  await page.goto(`${sunucu.adres}#not`);
  await birak(page, [['cift.pdf', 'a.pdf'], ['cift.pdf', 'a.pdf']], 15);
  await expect(ad(page)).toContainText('cift.pdf');
  await expect.poll(() => kayitlar(page)).toEqual({ taslak: [['cift.pdf', 0]], dosya: 1 });
  await ciz(page);
  await page.getByRole('button', { name: 'Belgeyi kapat' }).evaluate((b) => { b.click(); b.click(); });
  await expect(page.getByRole('button', { name: 'cift.pdf taslağını sürdür' })).toBeVisible();
  await expect(page.locator('.bildirim.hata')).toHaveCount(0);
  expect((await kayitlar(page)).taslak).toEqual([['cift.pdf', 1]]);
});
