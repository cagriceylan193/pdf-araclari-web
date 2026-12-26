import { test, expect, dosyaVer, indir, sayfalar } from './temel.js';

const hazir = (page) => page.evaluate(async () => { const k = await navigator.serviceWorker.ready; return k.active.state; });

test('Çevrimdışı: sunucu kapalıyken açılır ve dosya üretir', async ({ page, sunucu }) => {
  await page.goto(sunucu.adres);
  await hazir(page);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect(page.getByText('Yeni sürüm hazır.')).toHaveCount(0);
  await sunucu.kapat();
  await page.goto(`${sunucu.adres}#kes`);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'PDF Kes' })).toBeVisible();
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  await page.getByLabel('Sayfa ifadesi').fill('3');
  await page.getByRole('button', { name: '1 sayfayı kaydet' }).click();
  expect(sayfalar((await indir(page, 'e-cevrimdisi.pdf')).yol)).toEqual(['SayfaA3']);
});

test('Güncelleme: açık iş silinmez, onayla yenilenir', async ({ page, sunucu }) => {
  await page.goto(sunucu.adres);
  await hazir(page);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  await page.getByLabel('Sayfa ifadesi').fill('2-4');
  sunucu.durum.degistir = (p, v) => {
    if (p === 'sw.js') return Buffer.from(v.toString().replace(/const SURUM = '[^']+'/, "const SURUM = 'yeni-surum'"));
    if (p === 'js/surum.js') return Buffer.from("export const SURUM = 'yeni-surum';\n");
    return null;
  };
  await page.evaluate(async () => { (await navigator.serviceWorker.getRegistration()).update(); });
  await expect(page.getByText('Yeni sürüm hazır.')).toBeVisible({ timeout: 20000 });
  await expect(page.getByLabel('Sayfa ifadesi')).toHaveValue('2-4');
  await page.getByRole('button', { name: 'Güncelle', exact: true }).click();
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(page.getByLabel('Sayfa ifadesi')).toHaveValue('2-4');
  await page.getByRole('button', { name: 'Güncelle', exact: true }).click();
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Yine de güncelle' }).click();
  await expect(page.getByRole('button', { name: 'PDF seç' })).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Hakkında ve lisans' }).click();
  await expect(page.getByText(/Sürüm yeni-surum/)).toBeVisible();
  expect(await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('pdf-araclari-')))).toEqual(['pdf-araclari-yeni-surum']);
});

test('CSP dış bağlantıyı engeller; hakkında bölümünde kaynak ve lisans var', async ({ page, sunucu }) => {
  await page.goto(sunucu.adres);
  const s = await page.evaluate(async () => { try { await fetch('https://example.org/'); return 'gitti'; } catch { return 'engellendi'; } });
  expect(s).toBe('engellendi');
  await page.getByRole('button', { name: 'Hakkında ve lisans' }).click();
  await expect(page.getByRole('link', { name: 'Kaynak kod' })).toHaveAttribute('href', /^https:\/\/github\.com\/.+\/pdf-araclari-web$/);
  const r = await page.request.get(new URL('LICENSE', sunucu.adres).href);
  expect(await r.text()).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
});
