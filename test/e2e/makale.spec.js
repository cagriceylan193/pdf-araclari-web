import fs from 'node:fs';
import { test, expect, dosyaVer, indir, sayfalar, g } from './temel.js';
import { KAYNAK, cevap, pdf, cr, oa, surum, ARXIV, sahteAg, ara } from './makale-sahte.js';

// Service worker açıkken WebKit'te sahte yanıt atlanır, istek gerçek ağa çıkar; önbellek kuralı test/birim/sw.test.js'de
test.use({ izinliDis: KAYNAK, serviceWorkers: 'block' });
const SINIR = { status: 429, body: '{}' }; // gerçekte olduğu gibi CORS başlığı yok
const kart = (page, n = 0) => page.locator('.makale').nth(n);
const durum = (page) => page.locator('.makale-durum');
const not = (page) => page.getByRole('button', { name: 'Not Al’da aç' });
const git = async (page, sunucu) => { await page.goto(`${sunucu.adres}#makale`); await expect(page.getByRole('heading', { name: 'Makale Getir' })).toBeVisible(); };

test('Makale: arXiv sürümü bulunur, kaydedilir, Not Al’da açılır; yalnız numara gider', async ({ page, sunucu, uyg }) => {
  const istek = await sahteAg(page, { '10.1000/acik': { cr: cevap(cr('Açık Erişimli Bir Makale')), oa: cevap(oa([surum('publishedVersion', 'https://dergi.example/x.pdf'), ARXIV])) } });
  await git(page, sunucu);
  await page.getByLabel('DOI ya da arXiv numarası').fill('doi:10.1000/acik, https://doi.org/10.1000/ACIK bozuk');
  await page.waitForTimeout(300);
  expect(istek, 'Bul’a basmadan istek yok').toHaveLength(0);
  await page.getByRole('button', { name: 'Bul', exact: true }).click();
  await expect(durum(page)).toHaveText('1 makale bulundu. Tanınmayan: “bozuk”. 1 yinelenen atlandı.');
  await expect(kart(page)).toContainText('Ada Örnek, B. İkinci');
  await expect(kart(page)).toContainText('Deneme Dergisi · cilt 7 · 2021');
  await expect(kart(page)).toContainText('arXiv sürümü bulundu (2101.00001). Dergideki metinden farklı olabilir.');
  const dis = page.getByRole('link', { name: 'Yayımlanan sürüm (PDF)' });
  await expect(dis).toHaveAttribute('href', 'https://dergi.example/x.pdf');
  await expect(dis).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(dis).toHaveAttribute('target', '_blank');

  await page.getByRole('button', { name: 'Kaydet / Paylaş' }).click();
  const d = await indir(page, 'e-makale.pdf');
  expect(d.ad).toBe('Örnek_2021_Açık-Erişimli-Bir-Makale.pdf');
  expect(sayfalar(d.yol)[0]).toBe('SayfaA1');
  await not(page).click();
  await expect(page.getByRole('heading', { name: 'Not Al', exact: true })).toBeVisible();
  await expect(page.locator('.not-alan .dosya-bilgi')).toContainText('Örnek_2021_Açık');
  expect(istek.filter((i) => i.url.startsWith('https://arxiv.org')), 'inen PDF yeniden istenmez').toHaveLength(1);

  for (const i of istek) {
    expect(i.yontem).toBe('GET');
    expect(KAYNAK).toContain(new URL(i.url).origin);
    expect(i.basliklar.referer, i.url).toBeUndefined();
    expect(i.basliklar.cookie, i.url).toBeUndefined();
    expect(i.url).not.toMatch(/mail|@|key|token/i);
  }
});

test('Makale: CORS’a takılan PDF tarayıcıda açılır; kapalı makale ve yayıncı sayfası', async ({ page, sunucu, uyg }) => {
  await sahteAg(page, {
    '10.1000/kurum': { cr: cevap(cr('Kurumda')), oa: cevap(oa([surum('acceptedVersion', 'https://arsiv.example/y.pdf')])) },
    '10.1000/arx': { cr: cevap(cr('Arxivde')), oa: cevap(oa([ARXIV])) },
    '10.1000/kapali': { cr: cevap(cr('Kapalı')), oa: cevap(oa()), s2: cevap({ externalIds: {} }) },
    '10.1000/http': { cr: cevap(cr('Güvensiz')), oa: cevap(oa([surum('publishedVersion', 'http://a.example/x.pdf'), surum('publishedVersion', 'javascript:alert(1)'), surum('publishedVersion', 'https://sci-hub.example/x')])) },
  }, { arxiv: 'kes' });
  await git(page, sunucu);
  await ara(page, '10.1000/kurum 10.1000/arx 10.1000/kapali 10.1000/http 10.1000/hicyok');
  await expect(durum(page)).toHaveText('4 makale bulundu, 1 makale bulunamadı.');
  await expect(kart(page)).toContainText('Kabul edilmiş yazar sürümü açık erişimde: Kurum Arşivi.');
  await expect(kart(page)).toContainText('Dosyalar’a Kaydet');
  await expect(kart(page).getByRole('link', { name: 'PDF’i tarayıcıda aç' })).toHaveAttribute('href', 'https://arsiv.example/y.pdf');
  await expect(kart(page).getByRole('button', { name: 'Not Al’da aç' })).toHaveCount(0);
  for (const i of [2, 3]) {
    await expect(kart(page, i)).toContainText('Açık sürüm bulunamadı.');
    await expect(kart(page, i).getByRole('link')).toHaveCount(1);
  }
  await expect(kart(page, 2).getByRole('link', { name: 'Yayıncı sayfası' })).toHaveAttribute('href', 'https://doi.org/10.1000/kapali');
  await expect(kart(page, 4)).toContainText('Bu numarayla kayıt bulunamadı.');

  await not(page).click();
  await expect(page.locator('.bildirim')).toContainText('Kaynağa ulaşılamadı.');
  await expect(kart(page, 1).getByRole('link', { name: 'arXiv PDF’ini tarayıcıda aç' })).toHaveAttribute('href', 'https://arxiv.org/pdf/2101.00001');
  await expect(kart(page, 1)).toContainText('Dosyalar’a Kaydet');
});

test('Makale: 429, bozuk JSON ve çöken kaynak; diğerleri sürer, “yok” denmez', async ({ page, sunucu, uyg }) => {
  let duzeldi = false;
  await sahteAg(page, {
    '10.1000/once': { cr: (n) => (n < 3 ? { status: 503, headers: { 'access-control-allow-origin': '*' }, body: '' } : cevap(cr('Üçüncüde Gelen'))), oa: cevap(oa([ARXIV])) },
    '10.1000/bozuk': { cr: cevap('{"message": {"title'), oa: cevap(oa([ARXIV])) },
    '10.1000/sinir': { cr: cevap(cr('Sınırlanan')), oa: () => (duzeldi ? cevap(oa([ARXIV])) : SINIR), s2: SINIR, ters: SINIR },
    '10.1000/hepsi': { cr: 'kes', oa: SINIR },
  });
  await git(page, sunucu);
  await ara(page, '10.1000/once 10.1000/bozuk 10.1000/sinir 10.1000/hepsi');
  await expect(durum(page)).toHaveText('3 makale bulundu, 1 makale sorulamadı.', { timeout: 30000 });
  await expect(kart(page)).toContainText('Üçüncüde Gelen');
  await expect(kart(page, 1)).toContainText('OA başlığı');
  await expect(kart(page, 2)).toContainText('öğrenilemedi; kaynaklar yanıt vermedi');
  await expect(kart(page, 2)).not.toContainText('Açık sürüm bulunamadı');
  await expect(kart(page, 3)).toContainText('Kaynağa ulaşılamadı.');
  duzeldi = true;
  await kart(page, 2).getByRole('button', { name: 'Yeniden dene' }).click();
  await expect(kart(page, 2)).toContainText('arXiv sürümü bulundu');
});

test('Makale: arXiv numarası Semantic Scholar’dan ya da DataCite’tan; başka makalenin kaydı alınmaz', async ({ page, sunucu, uyg }) => {
  const ters = (doi, no) => cevap({ data: [{ attributes: { doi: `10.48550/arxiv.${no}`, relatedIdentifiers: [{ relationType: 'IsVersionOf', relatedIdentifierType: 'DOI', relatedIdentifier: doi }] } }] });
  await sahteAg(page, {
    '10.1000/s2den': { cr: cevap(cr('A')), oa: cevap(oa()), s2: cevap({ externalIds: { ArXiv: '2102.00002' } }), ters: 'kes' },
    '10.1000/dcden': { cr: cevap(cr('B')), oa: cevap(oa()), s2: SINIR, ters: ters('10.1000/DCDEN', '2103.00003') },
    '10.1000/baska': { cr: cevap(cr('C')), oa: cevap(oa()), s2: cevap({ externalIds: {} }), ters: ters('10.1000/baska.2', '2104.00004') },
    '10.48550/arxiv.2105.00005': { dc: cevap({ data: { attributes: { doi: '10.48550/arxiv.2105.00005', titles: [{ title: 'Ön Baskı' }], creators: [{ name: 'Kaya, Ayşe', familyName: 'Kaya', givenName: 'Ayşe' }], publicationYear: 2021, relatedIdentifiers: [] } } }) },
  });
  await git(page, sunucu);
  await ara(page, '10.1000/s2den 10.1000/dcden 10.1000/baska arXiv:2105.00005v2');
  await expect(durum(page)).toHaveText('4 makale bulundu.', { timeout: 30000 });
  await expect(kart(page)).toContainText('2102.00002');
  await expect(kart(page, 1)).toContainText('2103.00003');
  await expect(kart(page, 2)).toContainText('Açık sürüm bulunamadı.');
  await expect(kart(page, 3)).toContainText('Ayşe Kaya');
  await expect(kart(page, 3)).toContainText('arXiv sürümü (2105.00005v2).');
});

test('Makale: dış veri işaretleme olarak çalışmaz; geri çekilmiş makale uyarısı', async ({ page, sunucu, uyg }) => {
  const kotu = '&lt;img src=x onerror="window.oldu=1"&gt;<script>window.oldu=1</script> H<sub>2</sub>O';
  await sahteAg(page, { '10.1000/kotu': { cr: cevap(cr(kotu, { author: [{ family: '&lt;b&gt;Kötü&lt;/b&gt;' }], 'container-title': ['&lt;script&gt;1&lt;/script&gt;'] })), oa: cevap(oa([surum('publishedVersion', 'https://a.example/x.pdf', '&lt;i&gt;Depo&lt;/i&gt;'), ARXIV], { is_retracted: true })) } });
  await git(page, sunucu);
  await ara(page, '10.1000/kotu');
  await expect(kart(page).getByRole('heading')).toHaveText('<img src=x onerror="window.oldu=1">window.oldu=1 H2O');
  await expect(kart(page)).toContainText('Bu makale geri çekilmiş.');
  expect(await kart(page).locator('img, script, b, i').count()).toBe(0);
  expect(await page.evaluate(() => window.oldu)).toBeUndefined();
  await page.getByRole('button', { name: 'Kaydet / Paylaş' }).click();
  expect((await indir(page, 'e-kotu.pdf')).ad).toMatch(/^[\p{L}\p{N}_-]+\.pdf$/u);
});

test('Makale: çevrimdışı mesajı; bölüm yine açılır', async ({ page, sunucu, uyg }) => {
  const istek = await sahteAg(page, { '10.1000/acik': { cr: cevap(cr('Açık')), oa: cevap(oa([ARXIV])) } });
  await git(page, sunucu);
  const cevrim = (v) => page.evaluate((d) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => d }), v);
  await cevrim(false);
  await ara(page, '10.1000/acik');
  await expect(kart(page)).toContainText('İnternet bağlantısı yok. Bağlanınca yeniden deneyin.');
  await expect(durum(page)).toHaveText('0 makale bulundu, 1 makale sorulamadı.');
  expect(istek).toHaveLength(0);
  await cevrim(true);
  await page.getByRole('button', { name: 'Yeniden dene' }).click();
  await expect(kart(page)).toContainText('arXiv sürümü bulundu');
  await cevrim(false);
  await not(page).click();
  await expect(page.locator('.bildirim')).toContainText('İnternet bağlantısı yok.');
  await expect(not(page), 'geri dönünce yeniden denenebilir').toBeVisible();
});

test('Makale: Not Al’daki açık belge sormadan kapanmaz, notu taslakta kalır', async ({ page, sunucu, uyg }) => {
  await sahteAg(page, { '10.1000/acik': { cr: cevap(cr('Yeni Makale')), oa: cevap(oa([ARXIV])) } }, { arxiv: pdf('b.pdf') });
  await page.goto(`${sunucu.adres}#not`);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  const s = page.locator('.not-sayfa.dolu').first();
  await expect(s).toBeVisible();
  const k = await s.boundingBox();
  await page.mouse.move(k.x + 60, k.y + 90); await page.mouse.down(); await page.mouse.move(k.x + 200, k.y + 150, { steps: 6 }); await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Geri al' })).toBeEnabled();
  await page.evaluate(() => { location.hash = 'makale'; });
  await ara(page, '10.1000/acik');
  await not(page).click();
  await expect(page.getByText(/“a\.pdf” açık\. O belge kapanır, notlarınız taslak olarak saklanır\./)).toBeVisible();
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(page.getByRole('heading', { name: 'Makale Getir' })).toBeVisible();
  await page.evaluate(() => { location.hash = 'not'; });
  await expect(page.locator('.not-alan .dosya-bilgi')).toContainText('a.pdf');
  await expect(page.getByRole('button', { name: 'Geri al' })).toBeEnabled();
  await page.evaluate(() => { location.hash = 'makale'; });
  await not(page).click();
  await page.getByRole('button', { name: 'Kapat ve aç' }).click();
  await expect(page.locator('.not-alan .dosya-bilgi')).toContainText('Örnek_2021_Yeni-Makale.pdf');
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  await expect(page.locator('.arac:not([hidden])')).toContainText('a.pdf');
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  await expect(page.locator('dialog[open]')).toContainText('Bu dosyanın taslağı var');
});

test('Makale: arama iptali, PDF olmayan yanıt, BibTeX dosyası', async ({ page, sunucu, uyg }) => {
  const bekle = () => new Promise((c) => { setTimeout(() => c('kes'), 20000); });
  await sahteAg(page, {
    '10.1000/yavas': { cr: bekle, oa: bekle },
    '10.1000/bir': { cr: cevap(cr('Birinci Makale')), oa: cevap(oa([ARXIV])) }, '10.1000/iki': { cr: cevap(cr('Birinci Makale & Devamı')), oa: cevap(oa([ARXIV])) },
  }, { arxiv: { status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'text/html', body: '<html>robot denetimi</html>' } });
  await git(page, sunucu);
  await page.getByRole('button', { name: 'Bul', exact: true }).click();
  await expect(durum(page)).toHaveText('Önce bir DOI yazın ya da yapıştırın.');
  await ara(page, '10.1000/yavas');
  await page.getByRole('button', { name: 'İptal' }).click();
  await expect(durum(page)).toHaveText('İptal edildi. 0 makale bulundu, 1 makale sorulamadı.');
  await ara(page, '10.1000/bir\n10.1000/iki');
  await expect(durum(page)).toHaveText('2 makale bulundu.');
  await kart(page).getByRole('button', { name: 'Not Al’da aç' }).click();
  await expect(page.locator('.bildirim')).toContainText('Gelen dosya PDF değil.');
  await page.getByRole('button', { name: 'BibTeX kaydet' }).click();
  const d = await indir(page, 'e-makale.bib');
  expect(d.ad).toBe('makaleler.bib');
  const m = fs.readFileSync(d.yol, 'utf8');
  expect(m.match(/^@article\{\w+,/gm)).toEqual(['@article{Ornek2021Birinci,', '@article{Ornek2021Birincia,']);
  expect(m).toContain('Birinci Makale \\& Devamı');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.paylasilan = d.files.map((f) => [f.name, f.type]); } });
  });
  await page.getByRole('button', { name: 'BibTeX kaydet' }).click();
  await page.locator('dialog.sonuc').getByRole('button', { name: /Paylaş/ }).first().click();
  await expect.poll(() => page.evaluate(() => window.paylasilan)).toEqual([['makaleler.bib', 'text/plain']]);
});
