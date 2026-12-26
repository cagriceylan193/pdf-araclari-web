// Makale Getir ekran görüntüleri; taşma ve dokunma hedefi denetimiyle.
import { test, expect } from './temel.js';
import { BOYUT, denetle } from './goruntu-ortak.js';
import { KAYNAK, cevap, cr, oa, surum, ARXIV, sahteAg, ara } from './makale-sahte.js';

test.use({ stilUyarisi: false, izinliDis: KAYNAK, serviceWorkers: 'block' });
for (const [ad, [width, height]] of Object.entries(BOYUT)) {
  test(`makale görüntü ${ad}`, async ({ page, sunucu, uyg }) => {
    await sahteAg(page, {
      '10.1000/acik': { cr: cevap(cr('Yüzey Durumlarında Spin-Yörünge Etkileşimi ve Çok Uzun Bir Başlığın Satırlara Bölünmesi')), oa: cevap(oa([surum('publishedVersion', 'https://dergi.example/x.pdf'), ARXIV])) },
      '10.1000/kurum': { cr: cevap(cr('Kurum Arşivinde Duran Makale')), oa: cevap(oa([surum('acceptedVersion', 'https://arsiv.example/y.pdf', 'Çok Uzun Adlı Bir Üniversitenin Açık Arşivi'), surum('submittedVersion', 'https://b.example/y.pdf', 'Başka Bir Uzun Adlı Üniversite Arşivi')])) },
      '10.1000/kapali': { cr: cevap(cr('Kapalı Erişimli Makale')), oa: cevap(oa()), s2: cevap({ externalIds: {} }) },
    });
    await page.setViewportSize({ width, height });
    await page.goto(`${sunucu.adres}#makale`);
    await expect(page.getByRole('heading', { name: 'Makale Getir' })).toBeVisible();
    await denetle(page, `${ad}-26-makale-bos`);
    await ara(page, '10.1000/acik\n10.1000/kurum\n10.1000/kapali\n10.1000/cokuzunbirnumarayladenemekicinyazilmisgecersizkayit.2021.000001');
    await expect(page.locator('.makale-durum')).toHaveText('3 makale bulundu, 1 makale bulunamadı.');
    await denetle(page, `${ad}-27-makale`);
    await page.locator('.makale-kap').evaluate((e) => { for (let x = e; x; x = x.parentElement) x.scrollTop = x.scrollHeight; });
    await page.waitForTimeout(150);
    await denetle(page, `${ad}-28-makale-alt`);
  });
}
