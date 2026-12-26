import { execFileSync } from 'node:child_process';
import { test, expect, dosyaVer, indir, sayfalar, incele, g } from './temel.js';
import fs from 'node:fs';

const sayfa = (page, n) => page.locator('.arac:not([hidden]) .kart').nth(n - 1);
const kaydet = (page, ad) => page.getByRole('button', { name: ad }).click();
const A = (...n) => n.map((i) => `SayfaA${i}`);

/** Gerçek dokunuşa yakın işaretçi olayları: dokun/kalem sürüklemesi. */
async function surukle(page, bas, son, { tur = 'touch', bekle = 0 } = {}) {
  await page.evaluate(async ([a, b, tur_, ms]) => {
    const uyku = (t) => new Promise((c) => { setTimeout(c, t); });
    const h = document.elementFromPoint(a.x, a.y);
    const yolla = (ad, p) => (h.isConnected ? h : document.body).dispatchEvent(new PointerEvent(ad, {
      bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: tur_, isPrimary: true, button: ad === 'pointermove' ? -1 : 0, buttons: 1, clientX: p.x, clientY: p.y,
    }));
    yolla('pointerdown', a);
    await uyku(ms);
    for (let i = 1; i <= 8; i += 1) { yolla('pointermove', { x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 }); await uyku(10); }
    yolla('pointerup', b);
  }, [bas, son, tur, bekle]);
}
const orta = async (l, fx = 0.5, fy = 0.4) => { const b = await l.boundingBox(); return { x: b.x + b.width * fx, y: b.y + b.height * fy }; };
const sira = (page) => page.locator('.arac:not([hidden]) .kart small').allTextContents();

test('Kes: dokunma, aralık modu ve ifade iki yönlü eşleşir; çıktı doğru', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  const ifade = page.getByLabel('Sayfa ifadesi');
  await sayfa(page, 1).tap();
  await expect(ifade).toHaveValue('1');
  await page.getByRole('button', { name: 'Aralık', exact: true }).tap();
  await sayfa(page, 3).tap();
  await expect(page.getByText('3 seçildi. Şimdi aralığın son sayfasına dokunun.')).toBeVisible();
  await sayfa(page, 6).tap();
  await expect(ifade).toHaveValue('1, 3-6');
  await sayfa(page, 4).tap();
  await expect(ifade).toHaveValue('1, 3, 5-6');
  await ifade.fill('11-son, 2');
  await expect(sayfa(page, 11)).toHaveAttribute('aria-selected', 'true');
  await expect(sayfa(page, 1)).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByText('Sayfalar yazdığınız sırayla kaydedilir.')).toBeVisible();
  await kaydet(page, '3 sayfayı kaydet');
  const r = await indir(page, 'e-kes.pdf');
  expect(r.ad).toBe('a_kesit.pdf');
  expect(sayfalar(r.yol)).toEqual(A(11, 12, 2));
  // hatalı ifade
  await ifade.fill('10-5');
  await expect(page.getByText(/ters aralık/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sayfa seçin' })).toBeDisabled();
  // hızlı seçim
  await page.getByLabel('Son kaç sayfa').fill('2');
  await page.getByRole('button', { name: 'Son sayfaları seç' }).click();
  await expect(ifade).toHaveValue('11-12');
});

test('Kes: klavyeyle gezinme ve Shift ile aralık', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  await sayfa(page, 1).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+Space');
  await expect(page.getByLabel('Sayfa ifadesi')).toHaveValue('1-5');
});

test('Kes: eşit parçalara böl, ZIP', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  await page.getByLabel('Eşit parçalara böl').check();
  await page.getByLabel('Her dosyada kaç sayfa').fill('5');
  await expect(page.getByText('3 dosya olur; son dosyada 2 sayfa kalır.')).toBeVisible();
  await kaydet(page, '3 dosyaya böl');
  const r = await indir(page, 'e-bol.zip');
  const s = JSON.parse(execFileSync('python', ['-c', 'import zipfile,sys,json,pymupdf;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps({n:[p.get_text().split()[0] for p in pymupdf.open(stream=z.read(n))] for n in z.namelist()}))', r.yol], { encoding: 'utf8' }));
  expect(s).toEqual({ 'a_bolum_01.pdf': A(1, 2, 3, 4, 5), 'a_bolum_02.pdf': A(6, 7, 8, 9, 10), 'a_bolum_03.pdf': A(11, 12) });
});

test('Düzenle: tutamaçtan ve basılı tutarak sürükleme, düğmeler, geri al, çıktı', async ({ page, sunucu, uyg }) => {
  await page.goto(`${sunucu.adres}#duzen`);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'b.pdf', 'a.pdf');
  await expect(sayfa(page, 15)).toBeAttached();
  // 1. sayfayı tutamaçtan 3. sayfanın sağına (kalem)
  await surukle(page, await orta(sayfa(page, 1).locator('.tutamac'), 0.5, 0.5), await orta(sayfa(page, 3), 0.9), { tur: 'pen' });
  expect((await sira(page)).slice(0, 4)).toEqual(['b · s. 2', 'b · s. 3', 'b · s. 1', 'a · s. 1']);
  // kısa dokunuşla sürükleme kaydırmadır, sıra değişmez
  await surukle(page, await orta(sayfa(page, 1)), await orta(sayfa(page, 3), 0.9));
  expect((await sira(page))[0]).toBe('b · s. 2');
  // basılı tutunca taşınır; seçili iki sayfa birlikte gider
  await sayfa(page, 1).tap();
  await sayfa(page, 2).tap();
  await surukle(page, await orta(sayfa(page, 2)), await orta(sayfa(page, 4), 0.95), { bekle: 450 });
  expect((await sira(page)).slice(0, 4)).toEqual(['b · s. 1', 'a · s. 1', 'b · s. 2', 'b · s. 3']);
  await page.getByRole('button', { name: 'Geri al' }).tap();
  expect((await sira(page))[0]).toBe('b · s. 2');
  await page.getByRole('button', { name: 'Yinele' }).tap();
  expect((await sira(page))[0]).toBe('b · s. 1');
  await page.getByRole('button', { name: 'Seçilenleri bir geri taşı' }).tap();
  expect((await sira(page)).slice(0, 4)).toEqual(['b · s. 1', 'b · s. 2', 'b · s. 3', 'a · s. 1']);
  // a dosyasının 3-12 arasını sil, ilkini döndür
  await page.getByRole('button', { name: 'Seçimi temizle' }).tap();
  await page.getByRole('button', { name: 'Aralık', exact: true }).tap();
  await sayfa(page, 6).tap();
  await sayfa(page, 15).tap();
  await page.getByRole('button', { name: 'Seçilenleri sil' }).tap();
  await expect(page.locator('.arac:not([hidden]) .kart')).toHaveCount(5);
  await sayfa(page, 4).tap();
  await page.getByRole('button', { name: 'Sağa 90° döndür' }).tap();
  await page.getByRole('switch', { name: /Numara ekle/ }).check();
  await page.getByLabel('Başlangıç sayısı').fill('41');
  await kaydet(page, '5 sayfayı tek PDF yap');
  const r = await indir(page, 'e-duzen.pdf');
  expect(r.ad).toBe('b_birlesik.pdf');
  expect(sayfalar(r.yol)).toEqual(['SayfaB1', 'SayfaB2', 'SayfaB3', 'SayfaA1', 'SayfaA2']);
  const b = incele('bilgi', r.yol).sayfalar;
  expect(b.map((s) => s.don)).toEqual([0, 90, 270, 90, 0]);
  expect(b.map((s) => s.metin.at(-1))).toEqual(['41', '42', '43', '44', '45']);
});

test('Resimden PDF: sıralama, döndürme, boyut; bozuk resim atlanır', async ({ page, sunucu, uyg }) => {
  await page.goto(`${sunucu.adres}#resim`);
  await dosyaVer(page, page.getByRole('button', { name: 'Resim seç' }), 'yon6.jpg', 'dik.png', 'bozuk.pdf');
  await expect(page.getByText(/bozuk\.pdf: Resim açılamadı/)).toBeVisible();
  await sayfa(page, 2).tap();
  await page.getByRole('button', { name: 'Seçilenleri bir geri taşı' }).tap();
  await page.getByRole('button', { name: 'Sola 90° döndür' }).tap();
  await page.getByLabel('Resim boyutu').check();
  await kaydet(page, '2 resmi PDF yap');
  const r = await indir(page, 'e-resim.pdf');
  const b = incele('bilgi', r.yol);
  expect(b.sayfalar.map((s) => [s.w, s.h])).toEqual([[192, 115], [192, 115]]);
  // dik.png sola döndü: sağ üstteki yeşil sol üste gelir
  expect(incele('ornekle', r.yol, 1, '0.25,0.25')).toEqual([[0, 160, 0]]);
  expect(incele('ornekle', r.yol, 2, '0.25,0.25')[0][0]).toBeGreaterThan(240);
});

test('Filigran: metin ve logo, önizleme çıktıyla aynı yerde', async ({ page, sunucu, uyg }) => {
  await page.goto(`${sunucu.adres}#filigran`);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'kirpik.pdf');
  const metin = page.getByRole('textbox', { name: 'Metin' });
  await metin.fill('ğüşıöçİ');
  await page.getByRole('button', { name: 'Kırmızı' }).tap();
  await page.getByRole('slider', { name: 'Opaklık' }).fill('100');
  await page.getByRole('slider', { name: 'Açı' }).fill('0');
  await page.getByRole('button', { name: 'Sonraki sayfa' }).tap();
  await page.waitForTimeout(500);
  const on = await page.locator('canvas.katman').evaluate((t) => {
    const p = t.getContext('2d').getImageData(0, 0, t.width, t.height).data;
    let [a, b, c, d] = [1e9, 1e9, 0, 0];
    for (let i = 3; i < p.length; i += 4) if (p[i] > 128) { const k = (i - 3) / 4; const x = k % t.width; const y = Math.floor(k / t.width); a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + 1); d = Math.max(d, y + 1); }
    return [a / t.width, b / t.height, c / t.width, d / t.height];
  });
  await kaydet(page, 'Filigranı ekle');
  const r = await indir(page, 'e-filigran.pdf');
  expect(incele('bilgi', r.yol).sayfalar.every((s) => s.metin.includes('ğüşıöçİ'))).toBe(true);
  const k = incele('renk', r.yol, '198,40,40', 90)[1];
  [k.kutu[0] / k.w, k.kutu[1] / k.h, k.kutu[2] / k.w, k.kutu[3] / k.h].forEach((v, i) => expect(Math.abs(v - on[i])).toBeLessThan(0.008));
  // yazı tipinde olmayan karakter
  await metin.fill('Tamam 😀');
  await expect(page.getByText(/😀.*yazı tipinde yok/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filigranı ekle' })).toBeDisabled();
  // logo
  await page.getByLabel('Logo', { exact: true }).check();
  await dosyaVer(page, page.getByRole('button', { name: 'Logo seç', exact: true }), 'saydam.png');
  await expect(page.getByAltText('Seçilen logo')).toBeVisible();
  await kaydet(page, 'Filigranı ekle');
  const l = await indir(page, 'e-logo.pdf');
  for (const x of incele('renk', l.yol, '255,0,0', 40)) expect(Math.abs((x.kutu[0] + x.kutu[2]) / 2 - x.w / 2)).toBeLessThan(2);
});

test('Şifreli, kısıtlı ve bozuk dosyada anlaşılır mesaj; açık iş kaybolmaz', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  await sayfa(page, 2).tap();
  for (const [ad, m] of [['sifreli.pdf', /şifreli/], ['kisitli.pdf', /kısıtlanmış/], ['bozuk.pdf', /Bozuk|bozuk/]]) {
    await dosyaVer(page, page.getByRole('button', { name: 'Başka PDF aç' }), ad);
    await expect(page.locator('.bildirim.hata')).toContainText(m);
    await expect(page.getByLabel('Sayfa ifadesi')).toHaveValue('2');
  }
  await dosyaVer(page, page.getByRole('button', { name: 'Başka PDF aç' }), 'yarim.pdf'); // yarım inmiş: kurtarılan sayfalar açılır
  await expect(page.locator('.dosya-bilgi b').first()).toHaveText('yarim.pdf');
});

test('Uzun belge: yalnız görünen küçük resimler bellekte', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'uzun.pdf');
  await expect(sayfa(page, 300)).toBeAttached();
  const dolu = () => page.locator('.kart.dolu').count();
  await expect.poll(dolu).toBeGreaterThan(5);
  await page.locator('.kaydir').evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await expect.poll(() => sayfa(page, 300).evaluate((e) => e.classList.contains('dolu'))).toBe(true);
  expect(await dolu()).toBeLessThan(40);
  await expect(sayfa(page, 1)).not.toHaveClass(/dolu/);
  expect(await sayfa(page, 1).locator('canvas').evaluate((c) => c.width)).toBe(0);
});

test('İptal: iş durur, belge açık kalır', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'uzun.pdf');
  await page.getByLabel('Eşit parçalara böl').check();
  await page.getByLabel('Her dosyada kaç sayfa').fill('1');
  await kaydet(page, '300 dosyaya böl');
  await page.getByRole('button', { name: 'İptal' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);
  await page.getByLabel('Sayfa seç', { exact: true }).check();
  await page.getByLabel('Sayfa ifadesi').fill('300');
  await kaydet(page, '1 sayfayı kaydet');
  expect(sayfalar((await indir(page, 'e-iptal.pdf')).yol)).toEqual(['S300']);
});

test('Paylaşım: ayrı dokunuşla navigator.share çağrılır; vazgeçince pencere kalır', async ({ page, sunucu, uyg }) => {
  await page.addInitScript(() => {
    window.paylasilan = [];
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
    navigator.canShare = (v) => v.files?.length > 0;
    navigator.share = async (v) => { window.paylasilan.push([v.files[0].name, v.files[0].type, navigator.userActivation?.isActive ?? true]); if (window.paylasilan.length === 1) throw new DOMException('x', 'AbortError'); };
  });
  await page.goto(sunucu.adres);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), 'a.pdf');
  await sayfa(page, 1).tap();
  await kaydet(page, '1 sayfayı kaydet');
  const d = page.getByRole('button', { name: 'Kaydet / Paylaş' });
  await d.tap();
  await expect(page.locator('dialog.sonuc')).toBeVisible();
  await d.tap();
  await expect(page.getByText('Paylaşım tamamlandı.')).toBeVisible();
  expect(await page.evaluate(() => window.paylasilan)).toEqual([['a_kesit.pdf', 'application/pdf', true], ['a_kesit.pdf', 'application/pdf', true]]);
});

test('Dosya sürükleyip bırakma', async ({ page, sunucu, uyg }) => {
  await page.goto(sunucu.adres);
  const veri = fs.readFileSync(g('a.pdf')).toString('base64');
  await page.evaluate((b) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], 'bırak.pdf', { type: 'application/pdf' }));
    for (const ad of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(ad, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, veri);
  await expect(page.locator('.dosya-bilgi b').first()).toHaveText('bırak.pdf');
});
