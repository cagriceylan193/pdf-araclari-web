import { test, expect, dosyaVer, indir, sayfalar, incele, g } from './temel.js';

const ac = async (page, sunucu, bolum, dosya) => {
  await page.goto(`${sunucu.adres}#${bolum}`);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), dosya);
};

test('Şifrele: tekrar denetimi, göster/gizle, çıktı AES-256; şifre hiçbir yerde kalmaz', async ({ page, sunucu, uyg }) => {
  const gunluk = [];
  page.on('console', (m) => gunluk.push(m.text()));
  await ac(page, sunucu, 'sifre', 'a.pdf');
  const [s1, s2] = [page.getByLabel('Şifre', { exact: true }), page.getByLabel('Şifre (yeniden)')];
  await expect(page.getByText(/unutursanız dosya açılamaz/)).toBeVisible();
  await expect(s1).toHaveAttribute('type', 'password');
  await s1.fill('kısa');
  await expect(page.getByText(/Kısa şifre kolay/)).toBeVisible();
  await s1.fill('Gizli ğüşİ 42');
  await expect(page.getByRole('button', { name: 'Şifreyi yeniden yazın' })).toBeDisabled();
  await s2.fill('Başka');
  await expect(page.getByText('Şifreler aynı değil.')).toBeVisible();
  await page.getByRole('switch', { name: 'Şifreyi göster' }).check();
  await expect(s1).toHaveAttribute('type', 'text');
  await s2.fill('Gizli ğüşİ 42');
  await page.getByRole('button', { name: 'Şifrele', exact: true }).click();
  const r = await indir(page, 'e-sifreli.pdf');
  expect(r.ad).toBe('a_sifreli.pdf');
  const s = incele('sifre', r.yol, 'Gizli ğüşİ 42', 'yanlış');
  expect([s.gerekli, s.V, s.R]).toEqual([true, 5, 6]);
  expect(s.sonuc).toEqual([[true, true], [false, false]]);
  await expect(s1).toHaveValue('');
  await expect(s2).toHaveValue('');
  const iz = await page.evaluate(async () => {
    const k = [JSON.stringify(localStorage), JSON.stringify(sessionStorage), location.href, document.documentElement.outerHTML];
    k.push(JSON.stringify(await indexedDB.databases?.() ?? []));
    return k.join('\n');
  });
  expect(iz + gunluk.join('\n')).not.toContain('Gizli ğüş');
});

test('Şifre kaldır: yanlış şifre reddedilir, doğruyla açılır; kısıtlıda sahip şifresi', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu, 'sifre', 'sifreli.pdf');
  await expect(page.getByText('Şifreli', { exact: true })).toBeVisible();
  const s = page.getByLabel('Mevcut şifre');
  await s.fill('yanlis');
  await page.getByRole('button', { name: 'Şifreyi kaldır' }).click();
  await expect(page.getByText('Şifre yanlış.')).toBeVisible();
  await expect(s).toBeFocused();
  await s.fill('gizli');
  await s.press('Enter');
  const r = await indir(page, 'e-sifresiz.pdf');
  expect(r.ad).toBe('sifreli_sifresiz.pdf');
  expect(incele('sifre', r.yol).gerekli).toBe(false);
  expect(sayfalar(r.yol)[4]).toBe('SayfaA5');
  await dosyaVer(page, page.getByRole('button', { name: 'Başka PDF aç' }), 'kisitli.pdf');
  await expect(page.getByText(/sahip \(izin\) şifresi gerekir/)).toBeVisible();
  await s.fill('sahip');
  await page.getByRole('button', { name: 'Şifreyi kaldır' }).click();
  expect(incele('sifre', (await indir(page, 'e-kisitsiz.pdf')).yol).yontem).toBe(null);
  // şifreli dosyaya ikinci şifre konmaz
  await page.getByRole('radio', { name: 'Şifre koy' }).check();
  await expect(page.getByText(/zaten şifreli/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Şifrele', exact: true })).toBeDisabled();
});

test('Küçült: önce/sonra boyutu, metin korunur; küçülmeyen dosya kaydedilmez', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu, 'kucult', 'fotolu.pdf');
  const boy = [];
  for (const d of ['Yüksek', 'Dengeli', 'En küçük']) {
    await page.getByRole('radio', { name: d }).check();
    await page.getByRole('button', { name: 'Küçült', exact: true }).click();
    await expect(page.locator('dialog.sonuc')).toContainText(/→ .+ \(%\d+ küçüldü\)/, { timeout: 60000 });
    const r = await indir(page, 'e-kucuk.pdf');
    expect(r.ad).toBe('fotolu_kucuk.pdf');
    boy.push(r.boyut);
    expect(incele('bilgi', r.yol).sayfalar[0].metin.join(' ')).toContain('Kucultme denemesi: metin aynen kalir');
  }
  expect(boy[0]).toBeGreaterThan(boy[1]);
  expect(boy[1]).toBeGreaterThan(boy[2]);
  await dosyaVer(page, page.getByRole('button', { name: 'Başka PDF aç' }), 'sikisik.pdf');
  await page.getByRole('radio', { name: 'Yüksek' }).check();
  await page.getByRole('button', { name: 'Küçült', exact: true }).click();
  await expect(page.locator('.bildirim')).toContainText('küçülmüyor');
  await expect(page.locator('dialog.sonuc')).toHaveCount(0);
});

test('OCR: metinli sayfa atlanır, metin yerinde, görünüm aynı; sonra çevrimdışı çalışır', async ({ page, sunucu, uyg }) => {
  const istek = [];
  page.context().on('request', (r) => { if (/tesseract/.test(r.url())) istek.push(r.url()); });
  await page.goto(`${sunucu.adres}#ocr`);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'tarama.pdf');
  await expect(page.getByRole('button', { name: '3 sayfayı oku' })).toBeEnabled();
  await expect(page.getByLabel('Okunacak sayfalar')).toHaveValue('1-3');
  await expect(page.locator('.arac:not([hidden]) .kart small').nth(3)).toHaveText('Metin var');
  expect(istek).toEqual([]); // dil verisi ancak okuma başlayınca iner
  await page.getByRole('button', { name: '3 sayfayı oku' }).click();
  const r = await indir(page, 'e-ocr.pdf');
  expect(istek.length).toBeGreaterThan(0);
  expect(r.ad).toBe('tarama_aranabilir.pdf');
  for (const s of incele('bilgi', r.yol).sayfalar.slice(0, 3)) {
    expect(s.metin.join(' ')).toContain('Öğrenciler ölçüm sonuçlarını deftere yazdı.');
  }
  expect(incele('fark', r.yol, g('tarama.pdf'))).toBeLessThan(0.01);
  await sunucu.kapat();
  await page.getByLabel('Okunacak sayfalar').fill('2, 4');
  await expect(page.getByText('1 sayfada zaten metin var; atlanacak.')).toBeVisible();
  await page.getByRole('button', { name: '1 sayfayı oku' }).click();
  expect(incele('bilgi', (await indir(page, 'e-ocr2.pdf')).yol).sayfalar[1].metin.join(' ')).toContain('Işık hızı');
});

test('OCR: iptal hiçbir şey kaydetmez, sonra yeniden çalışır', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu, 'ocr', 'tarama.pdf');
  await page.getByRole('button', { name: '3 sayfayı oku' }).click();
  await expect(page.locator('dialog.ilerleme')).toContainText('sayfa okunuyor', { timeout: 60000 });
  await page.getByRole('button', { name: 'İptal' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);
  await page.getByLabel('Okunacak sayfalar').fill('1');
  await page.getByRole('button', { name: '1 sayfayı oku' }).click();
  expect((await indir(page, 'e-ocr3.pdf')).boyut).toBeGreaterThan(1000);
});
