// Ekran görüntüleri: yerel/ekran/ (git dışı). Yatay taşma ve küçük dokunma hedefi de burada denetlenir.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, dosyaVer, EKRAN } from './temel.js';

test.use({ stilUyarisi: false });

const BOYUT = {
  'ipad-yatay': [1180, 820], 'ipad-dikey': [820, 1180], 'ipad-buyuk': [1366, 1024], dar: [375, 1024], telefon: [390, 844], 'telefon-yatay': [844, 390], kucuk: [320, 568],
};
fs.mkdirSync(EKRAN, { recursive: true });

async function denetle(page, ad) {
  const s = await page.evaluate(() => {
    const kutu = document.querySelector('dialog[open]') || document;
    const kucuk = [...kutu.querySelectorAll('button, a, input, label.anahtar')].filter((e) => {
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: false }) || e.closest('p, li a')) return false;
      const r = e.getBoundingClientRect();
      const tel = 44;
      return r.width > 0 && (r.width < tel - 0.5 || r.height < 43.5) && !e.closest('[inert]');
    }).map((e) => `${e.tagName} ${e.getAttribute('aria-label') || e.textContent.slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
    const tasan = [...kutu.querySelectorAll('button, input, h1, h2, p, b, small, output, .kutu, .bolmeli span')].filter((e) => {
      if (!e.checkVisibility() || e.closest('.kaydir, .not-ozellik') || getComputedStyle(e).position === 'absolute') return false;
      const r = e.getBoundingClientRect();
      return r.width > 1 && (r.right > innerWidth + 0.5 || r.left < -0.5) && !e.closest('.ust > div:first-child');
    }).map((e) => `${e.tagName}.${e.className} ${e.textContent.slice(0, 30)}`);
    const [t, y] = ['.onizleme canvas', '.dosya-yazi'].map((q) => [...kutu.querySelectorAll(q)].find((e) => e.checkVisibility())?.getBoundingClientRect());
    if (t && y && t.bottom > y.top + 0.5 && t.right > y.left + 0.5) tasan.push('önizleme yazının üstünde');
    return { en: document.documentElement.scrollWidth - innerWidth, kucuk, tasan };
  });
  await page.screenshot({ path: path.join(EKRAN, `${ad}.png`), animations: 'disabled' });
  expect.soft(s, ad).toEqual({ en: 0, kucuk: [], tasan: [] });
}
const cek = async (page, d) => {
  const b = page.getByRole('button', { name: 'Seçenekler' });
  if (await b.isVisible()) { await b.click(); await d(); await page.getByRole('button', { name: 'Bitti' }).click(); }
};
const yuklendi = (page, n) => expect.poll(() => page.locator('.arac:not([hidden]) .kart.dolu').count()).toBeGreaterThanOrEqual(n);

for (const [ad, [width, height]] of Object.entries(BOYUT)) {
  test(`görüntü ${ad}`, async ({ page, sunucu, uyg }) => {
    await page.setViewportSize({ width, height });
    await page.goto(sunucu.adres);
    await denetle(page, `${ad}-01-kes-bos`);
    if (width < 1000) {
      await page.getByRole('button', { name: /Araçlar menüsü/ }).click();
      await denetle(page, `${ad}-02-menu`);
      await page.keyboard.press('Escape');
    }
    await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
    await yuklendi(page, 2);
    for (const i of [1, 2, 4]) await page.getByRole('option').nth(i - 1).tap();
    await denetle(page, `${ad}-03-kes-secili`);
    await cek(page, () => denetle(page, `${ad}-04-kes-secenek`));

    await page.goto(`${sunucu.adres}#duzen`);
    await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf', 'b.pdf');
    await yuklendi(page, 2);
    await page.getByRole('option').nth(1).tap();
    await page.getByRole('button', { name: 'Sağa 90° döndür' }).click();
    await denetle(page, `${ad}-05-duzen`);
    if (width >= 1000) { await page.getByRole('switch', { name: /Numara ekle/ }).check(); await denetle(page, `${ad}-06-duzen-numara`); }
    await cek(page, async () => { await page.getByRole('switch', { name: /Numara ekle/ }).check(); await denetle(page, `${ad}-06-duzen-numara`); });

    await page.goto(`${sunucu.adres}#resim`);
    await dosyaVer(page, page.getByRole('button', { name: 'Resim seç' }), 'yon6.jpg', 'dik.png', 'saydam.png');
    await yuklendi(page, 2);
    await denetle(page, `${ad}-07-resim`);
    await page.getByRole('button', { name: '3 resmi PDF yap' }).click();
    await expect(page.locator('dialog.sonuc')).toBeVisible();
    await denetle(page, `${ad}-08-sonuc`);
    await page.getByRole('button', { name: 'Kapat' }).click();

    await page.goto(`${sunucu.adres}#filigran`);
    await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
    await page.getByLabel('Metin', { exact: true }).nth(1).fill('GİZLİ TASLAK');
    await expect.poll(() => page.locator('canvas.katman').evaluate((c) => c.width)).toBeGreaterThan(50);
    await denetle(page, `${ad}-09-filigran`);
    await page.getByLabel('Döşeme').check();
    await page.waitForTimeout(400);
    await denetle(page, `${ad}-10-filigran-doseme`);

    await page.goto(`${sunucu.adres}#ocr`);
    await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'tarama.pdf');
    await yuklendi(page, 2);
    await expect(page.getByRole('button', { name: '3 sayfayı oku' })).toBeEnabled();
    await denetle(page, `${ad}-12-ocr`);
    await cek(page, () => denetle(page, `${ad}-13-ocr-secenek`));

    await page.goto(`${sunucu.adres}#kucult`);
    await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'fotolu.pdf');
    await expect.poll(() => page.locator('.onizleme canvas').first().evaluate((c) => c.width)).toBeGreaterThan(50);
    await denetle(page, `${ad}-14-kucult`);
    await page.getByRole('button', { name: 'Küçült', exact: true }).click();
    await expect(page.locator('dialog.sonuc')).toBeVisible({ timeout: 60000 });
    await denetle(page, `${ad}-15-kucult-sonuc`);
    await page.getByRole('button', { name: 'Kapat' }).click();

    await page.goto(`${sunucu.adres}#sifre`);
    await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
    await page.getByLabel('Şifre', { exact: true }).fill('ornek');
    await denetle(page, `${ad}-16-sifre`);
    await dosyaVer(page, page.getByRole('button', { name: 'Başka PDF aç' }), 'sifreli.pdf');
    await page.getByLabel('Mevcut şifre').fill('yanlis');
    await page.getByRole('button', { name: 'Şifreyi kaldır' }).click();
    await expect(page.getByText('Şifre yanlış.')).toBeVisible();
    await denetle(page, `${ad}-17-sifre-kaldir`);

    await page.goto(`${sunucu.adres}#not`);
    await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
    await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
    await page.waitForTimeout(300);
    const k = await page.locator('.not-sayfa').first().boundingBox();
    const b = k.width / 595;
    const ciz = async (a, n) => {
      await page.getByRole('button', { name: a, exact: true }).click();
      await page.mouse.move(k.x + n[0][0] * b, k.y + n[0][1] * b);
      await page.mouse.down();
      for (const [x, y] of n.slice(1)) await page.mouse.move(k.x + x * b, k.y + y * b);
      await page.mouse.up();
      expect((await page.locator('.not-sayfa').first().boundingBox()).y, `${a}: sayfa yerinden oynamaz`).toBe(k.y);
    };
    await denetle(page, `${ad}-18-not-bos`);
    await ciz('Metni vurgula', [[74, 80], [200, 85]]);
    await ciz('Kalem', Array.from({ length: 60 }, (_, i) => [260 + i * 4, 85 - 14 * Math.sin(i / 4)]));
    await ciz('Fosforlu kalem', [[80, 140], [200, 141], [400, 140]]);
    await denetle(page, `${ad}-19-not-cizim`);
    await page.getByRole('button', { name: 'Metin kutusu', exact: true }).click();
    await page.mouse.click(k.x + 260 * b, k.y + (height < 500 ? 50 : 112) * b);
    await page.locator('textarea').fill('Işık hızı: ölçümü tekrarla');
    await denetle(page, `${ad}-20-not-yazi`);
    await page.getByRole('button', { name: 'Tamam' }).click();
    await expect(page.locator('.not-secim')).toBeVisible();
    await denetle(page, `${ad}-21-not-secili`);
    expect((await page.locator('.not-sayfa').first().boundingBox()).y).toBe(k.y);
    await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
    await denetle(page, `${ad}-22-not-kaydet`);
    await page.getByRole('button', { name: 'Vazgeç' }).click();
    await page.getByRole('button', { name: 'Not listesi' }).click();
    await expect(page.locator('.not-git').first()).toBeVisible();
    await denetle(page, `${ad}-23-not-liste`);
    await page.locator('dialog').getByRole('button', { name: 'Kapat' }).click();
    if (width >= 600) {
      await page.getByRole('button', { name: 'Tam ekran', exact: true }).click();
      await page.waitForTimeout(500);
      await denetle(page, `${ad}-24-not-tam`);
      await page.getByRole('button', { name: 'Tam ekrandan çık' }).click();
    }
    await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
    await expect(page.locator('.taslak-kutu')).toBeVisible();
    await page.waitForTimeout(6500); // bildirim kapansın
    await denetle(page, `${ad}-25-not-taslaklar`);

    if (width < 1000) await page.getByRole('button', { name: /Araçlar menüsü/ }).click();
    await page.getByRole('button', { name: 'Hakkında ve lisans' }).click();
    await denetle(page, `${ad}-11-hakkinda`);
  });
}
