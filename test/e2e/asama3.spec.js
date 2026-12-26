import { test, expect, dosyaVer, indir, incele, g } from './temel.js';

const sayfa = (page, n = 1) => page.locator('.not-sayfa').nth(n - 1);
const ac = async (page, sunucu, dosya = 'a.pdf') => {
  await page.goto(`${sunucu.adres}#not`);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), dosya);
  await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
};
const arac = (page, ad) => page.getByRole('group', { name: 'Not araçları' }).getByRole('button', { name: ad, exact: true }).click();
const adet = async (page) => {
  await page.getByRole('button', { name: 'Not listesi' }).click();
  const l = page.locator('.liste-pencere');
  await expect(l.getByText('Sayfalar okunuyor.')).toHaveCount(0);
  const n = await l.locator('.not-git b').allTextContents();
  await l.getByRole('button', { name: 'Kapat' }).click();
  return n;
};
/** Kalem/parmak işaretçi olayları: nokta [x, y, basınç], sayfanın sol üstüne göre pt. ara: birleşik (coalesced) olay sayısı */
async function iz(page, noktalar, { tur = 'pen', id = 5, birak = true, no = 1 } = {}) {
  const k = await sayfa(page, no).boundingBox();
  const o = k.width / 595;
  await page.evaluate(([n, k_, o_, tur_, id_, birak_]) => {
    const kap = document.querySelector('.not-kap');
    const olay = (ad, [x, y, p], ek = {}) => new PointerEvent(ad, { bubbles: true, cancelable: true, pointerId: id_, pointerType: tur_, isPrimary: true, button: ad === 'pointermove' ? -1 : 0, buttons: 1, clientX: k_.x + x * o_, clientY: k_.y + y * o_, pressure: p ?? 0.5, ...ek });
    kap.dispatchEvent(olay('pointerdown', n[0]));
    for (const p of n.slice(1)) kap.dispatchEvent(olay('pointermove', p));
    if (birak_) kap.dispatchEvent(olay('pointerup', n.at(-1), { pressure: 0, buttons: 0 }));
  }, [noktalar, k, o, tur, id, birak]);
}
const cizgi = (x0, y0, x1, y1, n = 20, p = () => 0.5) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, p(i / n)]);
async function kaydet(page, ad, duz = false) {
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  if (duz) await page.getByRole('radio', { name: 'Düzleştirilmiş kopya' }).check();
  await page.getByRole('button', { name: 'PDF hazırla' }).click();
  return indir(page, ad);
}

test('Not: kalem basıncı, avuç reddi, “Parmakla çiz”; geri al/yinele; çıktı standart açıklama', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu);
  const parmak = page.getByRole('button', { name: 'Parmakla çiz' });
  await expect(parmak).toHaveAttribute('aria-pressed', 'true');
  await iz(page, cizgi(80, 300, 280, 300), { tur: 'touch', id: 2 });
  expect(await adet(page)).toEqual(['Kalem', 'Metni vurgula']);
  // kalem gelince parmak artık çizmez
  await iz(page, cizgi(80, 400, 280, 400, 40, (t) => 0.05 + 0.9 * t));
  await expect(page.locator('.bildirim')).toContainText('Kalem algılandı');
  await expect(parmak).toHaveAttribute('aria-pressed', 'false');
  await iz(page, cizgi(80, 500, 280, 500), { tur: 'touch', id: 3 });
  expect((await adet(page)).filter((x) => x === 'Kalem').length).toBe(2);
  // kalem yazarken değen avuç: yok sayılır, çizgi bölünmez (parmakla çizim açıkken bile)
  await parmak.click();
  await iz(page, cizgi(80, 450, 180, 450), { birak: false });
  await iz(page, cizgi(300, 520, 330, 540), { tur: 'touch', id: 9 });
  await iz(page, [[180, 450, 0.5]].concat(cizgi(180, 450, 280, 450)).map((p) => p), { birak: true });
  expect((await adet(page)).filter((x) => x === 'Kalem').length).toBe(3);
  await page.getByRole('button', { name: 'Geri al' }).click();
  await page.getByRole('button', { name: 'Geri al' }).click();
  expect((await adet(page)).filter((x) => x === 'Kalem').length).toBe(1);
  await page.getByRole('button', { name: 'Yinele' }).click();
  const r = await kaydet(page, 'e-not.pdf');
  expect(r.ad).toBe('a_notlu.pdf');
  const b = incele('notlar', r.yol);
  expect(b[0].mu.map((a) => a[0])).toEqual(['Ink', 'Ink']);
  expect(b[2].mu.map((a) => a[0])).toEqual(['Highlight']); // eski açıklama durur
  // kalınlık basınçla artar: çizginin başı ince, sonu kalın
  const n = incele('nokta', r.yol, 0, 90, 401, 270, 401);
  expect(n[0][0]).toBeGreaterThan(200);
  expect(n[1][0]).toBeLessThan(120);
});

test('Not: bütün araçlar, silgi, taşıma; yeniden açınca düzenlenir; düz kopya', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu);
  await arac(page, 'Kalem');
  await page.getByRole('button', { name: 'Kırmızı' }).click();
  await iz(page, cizgi(80, 300, 280, 300));
  await arac(page, 'Fosforlu kalem');
  await iz(page, cizgi(80, 340, 280, 340));
  await arac(page, 'Metni vurgula');
  await iz(page, cizgi(74, 80, 200, 85));
  await expect.poll(async () => (await adet(page)).length).toBe(4);
  await arac(page, 'Metnin altını çiz');
  await iz(page, cizgi(74, 80, 200, 85));
  await expect.poll(async () => (await adet(page)).length).toBe(5);
  await iz(page, cizgi(300, 700, 400, 700));
  await expect(page.locator('.bildirim')).toContainText('seçilebilir metin yok');
  await arac(page, 'Metin kutusu');
  await iz(page, [[300, 200]], { tur: 'touch' });
  await page.waitForTimeout(400);
  await iz(page, [[300, 200]], { tur: 'touch' });
  await page.getByLabel('Metin', { exact: true }).last().fill('漢 olmaz');
  await page.getByRole('button', { name: 'Tamam' }).click();
  await expect(page.getByText(/karakteri kullanılan yazı tipinde yok/)).toBeVisible();
  await page.locator('textarea').fill('Işık ğüşıöçİ\nikinci satır');
  await page.getByRole('button', { name: 'Tamam' }).click();
  await arac(page, 'Yapışkan not');
  await page.waitForTimeout(400);
  await iz(page, [[450, 400]], { tur: 'touch' });
  await page.locator('textarea').fill('Hatırla: 漢字 ve İş');
  await page.getByRole('button', { name: 'Tamam' }).click();
  // seçili not taşınır
  await iz(page, cizgi(450, 400, 450, 500));
  await arac(page, 'Silgi');
  await iz(page, cizgi(180, 290, 180, 345));
  expect(await adet(page)).toEqual(['Metni vurgula', 'Metnin altını çiz', 'Metin kutusu', 'Yapışkan not', 'Metni vurgula']);
  await page.getByRole('button', { name: 'Geri al' }).click(); // silgi tek adımda geri gelir
  expect((await adet(page)).length).toBe(7);
  const r = await kaydet(page, 'e-not-hepsi.pdf');
  const b = incele('notlar', r.yol);
  expect(b[0].mu.map((a) => a[0]).sort()).toEqual(['FreeText', 'Highlight', 'Ink', 'Ink', 'Text', 'Underline']);
  expect(b[0].mu.find((a) => a[0] === 'FreeText')[1]).toBe('Işık ğüşıöçİ\nikinci satır');
  const y = b[0].mu.find((a) => a[0] === 'Text');
  expect(y[1]).toBe('Hatırla: 漢字 ve İş');
  expect(Math.abs((y[2][1] + y[2][3]) / 2 - 500)).toBeLessThan(3);
  const duz = await kaydet(page, 'e-not-duz.pdf', true);
  expect(duz.ad).toBe('a_duz.pdf');
  expect(incele('notlar', duz.yol).flatMap((s) => s.mu)).toEqual([]);
  expect(incele('fark', r.yol, duz.yol)).toBeLessThan(0.05);

  // çıktıyı yeniden aç: notlar tanınır, silinip rengi değişir
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  const [f] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'PDF seç' }).click()]);
  await f.setFiles(r.yol);
  await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
  expect((await adet(page)).slice(0, 2)).toEqual(['Kalem', 'Fosforlu kalem']);
  await arac(page, 'Seç ve kaydır');
  await page.waitForTimeout(400);
  await iz(page, [[180, 300]], { tur: 'touch' });
  await expect(page.locator('.not-secim')).toBeVisible();
  await page.getByRole('button', { name: 'Yeşil' }).click();
  await iz(page, [[180, 340]], { tur: 'touch' });
  await page.getByRole('button', { name: 'Sil', exact: true }).click();
  const son = await kaydet(page, 'e-not-son.pdf');
  const n = incele('nokta', son.yol, 0, 180, 300, 180, 340);
  expect(n[0][1]).toBeGreaterThan(n[0][0] + 60);
  expect(n[1]).toEqual([255, 255, 255]);
});

test('Not: taslak uygulama kapanınca sürer, silinebilir', async ({ page, sunucu, uyg, context }) => {
  await ac(page, sunucu);
  await iz(page, cizgi(80, 300, 280, 300));
  await arac(page, 'Metin kutusu');
  await page.waitForTimeout(400);
  await iz(page, [[300, 200]], { tur: 'touch' });
  await page.locator('textarea').fill('taslak yazısı');
  await page.getByRole('button', { name: 'Tamam' }).click();
  await expect(page.locator('.not-secim')).toBeVisible();
  await expect(page.getByText(/Taslak bu cihazda kayıtlı/)).toBeVisible();
  const yeni = await context.newPage(); // sayfa kapatılıp uygulama yeniden açılır
  await page.close({ runBeforeUnload: false });
  await yeni.goto(`${sunucu.adres}#not`);
  await expect(yeni.getByText(/2 değişiklik/)).toBeVisible();
  await yeni.getByRole('button', { name: 'a.pdf taslağını sürdür' }).click();
  await expect(yeni.locator('.not-sayfa.dolu').first()).toBeVisible();
  expect(await adet(yeni)).toEqual(['Kalem', 'Metin kutusu', 'Metni vurgula']);
  const r = await kaydet(yeni, 'e-not-taslak.pdf');
  expect(incele('notlar', r.yol)[0].mu.map((a) => a[0])).toEqual(['Ink', 'FreeText']);
  await yeni.getByRole('button', { name: 'Belgeyi kapat' }).click();
  await yeni.getByRole('button', { name: 'a.pdf taslağını sil' }).click();
  await yeni.getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(yeni.locator('.taslak-kutu')).toBeHidden();
  await yeni.reload();
  await expect(yeni.locator('.taslak-kutu')).toBeHidden();
});

test('Not: uzun belgede yalnız görünen sayfalar çizilir; yakınlaştırma keskin, tuval belleği sınırlı', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu, 'uzun.pdf');
  const tuval = () => page.locator('.not-sayfa').count();
  expect(await tuval()).toBeLessThan(6);
  await page.locator('.not-kap').evaluate((k) => { k.scrollTop = k.scrollHeight / 2; });
  await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
  expect(await tuval()).toBeLessThan(7);
  for (let i = 0; i < 5; i += 1) await page.getByRole('button', { name: 'Yakınlaştır' }).click();
  await expect.poll(() => page.locator('canvas.detay').evaluateAll((l) => Math.max(...l.map((c) => c.width)))).toBeGreaterThan(1000);
  const piksel = await page.locator('canvas').evaluateAll((l) => l.reduce((t, c) => t + c.width * c.height, 0));
  expect(piksel).toBeLessThan(30e6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Not: klavyeyle seçme, silme, geri alma; iki parmakla yakınlaştırma', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu);
  await iz(page, cizgi(80, 300, 280, 300));
  await page.getByRole('button', { name: 'Not listesi' }).click();
  await page.locator('.not-git').first().click();
  await expect(page.locator('.not-secim')).toBeVisible();
  await page.locator('.not-kap').focus();
  await page.keyboard.press('Delete');
  expect(await adet(page)).toEqual(['Metni vurgula']);
  await page.locator('.not-kap').focus();
  await page.keyboard.press('Control+z');
  expect((await adet(page)).length).toBe(2);
  const en = async () => (await sayfa(page).boundingBox()).width;
  const once = await en();
  await page.evaluate(async () => {
    const kap = document.querySelector('.not-kap');
    const r = kap.getBoundingClientRect();
    const olay = (ad, u) => {
      const e = new Event(ad, { bubbles: true, cancelable: true });
      const t = [-1, 1].map((s, i) => ({ identifier: i, clientX: r.x + r.width / 2 + s * u, clientY: r.y + 200, touchType: 'direct' }));
      Object.assign(e, { touches: ad === 'touchend' ? [] : t, changedTouches: t });
      kap.dispatchEvent(e);
    };
    olay('touchstart', 50);
    for (let u = 55; u <= 100; u += 5) { olay('touchmove', u); await new Promise((c) => { requestAnimationFrame(c); }); }
    olay('touchend', 100);
  });
  expect((await en()) / once).toBeGreaterThan(1.8);
  await page.getByRole('button', { name: 'Tam ekran' }).click();
  await expect(page.locator('#yan')).toBeHidden();
  await page.getByRole('button', { name: 'Tam ekrandan çık' }).click();
  await expect(page.locator('#yan')).toBeVisible();
});

test('Not: döndürülmüş ve kırpılmış sayfada çizgi görülen yere yazılır', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu, 'b.pdf');
  const olcu = incele('bilgi', g('b.pdf')).sayfalar;
  await arac(page, 'Kalem');
  await page.getByRole('button', { name: 'Kırmızı' }).click();
  for (let i = 0; i < olcu.length; i += 1) {
    await page.locator('.not-kap').evaluate((kap, n) => { kap.scrollTop = n; }, 0);
    // sayfa ekrana gelene dek kaydır
    const s = page.locator(`.not-sayfa[aria-label="Sayfa ${i + 1}"]`);
    for (let d = 0; d < 40 && !await s.count(); d += 1) await page.locator('.not-kap').evaluate((kap) => { kap.scrollTop += 300; });
    await s.evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(150);
    const k = await s.boundingBox();
    const o = k.width / olcu[i].w;
    await page.mouse.move(k.x + 40 * o, k.y + 60 * o);
    await page.mouse.down();
    await page.mouse.move(k.x + 90 * o, k.y + 60 * o, { steps: 8 });
    await page.mouse.up();
  }
  const r = await kaydet(page, 'e-not-donuk.pdf');
  for (let i = 0; i < olcu.length; i += 1) {
    const [c, bos] = incele('nokta', r.yol, i, 65, 60, 65, 72);
    expect(c[0], `sayfa ${i + 1}`).toBeGreaterThan(c[2] + 60);
    expect(bos[0] - bos[2], `sayfa ${i + 1} çizgi dışı`).toBeLessThan(30);
  }
});

test('Not: çevrimdışı not alınır, taslak sürer', async ({ page, sunucu }) => {
  await page.goto(sunucu.adres);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await sunucu.kapat();
  await ac(page, sunucu);
  await iz(page, cizgi(80, 300, 280, 300));
  await expect(page.getByText(/Taslak bu cihazda kayıtlı/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'a.pdf taslağını sürdür' }).click();
  await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
  const r = await kaydet(page, 'e-not-cevrimdisi.pdf');
  expect(incele('notlar', r.yol)[0].mu.map((a) => a[0])).toEqual(['Ink']);
});

/** Yapay dokunma olayı: noktalar [x, y] (sayfanın sol üstüne göre px). Sonuç: engellendi mi */
const dokun = (page, ad, noktalar, tur = 'direct') => page.evaluate(([a, n, t]) => {
  const kap = document.querySelector('.not-kap');
  const r = kap.getBoundingClientRect();
  const l = n.map(([x, y], i) => ({ identifier: 20 + i, clientX: r.x + x, clientY: r.y + y, touchType: t }));
  const e = new Event(a, { bubbles: true, cancelable: true });
  Object.assign(e, { touches: a === 'touchend' ? [] : l, changedTouches: l });
  kap.dispatchEvent(e);
  return e.defaultPrevented;
}, [ad, noktalar, tur]);

test('Not: iki avuç noktası ekrandayken de kalem yazar; süren iki parmak hareketi biter', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu);
  await arac(page, 'Kalem');
  await dokun(page, 'touchstart', [[300, 400], [380, 430]]);
  await iz(page, cizgi(80, 300, 180, 300), { birak: false });
  const once = (await sayfa(page).boundingBox()).width;
  await dokun(page, 'touchmove', [[250, 380], [430, 450]]); // avuç kayar: yakınlaştırmamalı
  await page.waitForTimeout(100);
  expect((await sayfa(page).boundingBox()).width).toBe(once);
  await iz(page, [[180, 300, 0.5]]);
  expect((await adet(page)).filter((x) => x === 'Kalem').length).toBe(1);
});

test('Not: kalem yazarken gelen avuç dokunuşu (touchstart) engellenir', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu);
  await arac(page, 'Seç ve kaydır'); // bu araçta iki parmak dışında engellenecek başka neden yok
  expect(await dokun(page, 'touchstart', [[300, 400]])).toBe(false);
  await dokun(page, 'touchend', [[300, 400]]);
  await iz(page, [[100, 500, 0.5]], { birak: false });
  expect(await dokun(page, 'touchstart', [[300, 400]])).toBe(true);
  const once = (await sayfa(page).boundingBox()).width;
  await dokun(page, 'touchstart', [[300, 400], [380, 430]]);
  await iz(page, [[100, 500, 0.5]]);
  await dokun(page, 'touchmove', [[200, 380], [480, 450]]);
  await page.waitForTimeout(100);
  expect((await sayfa(page).boundingBox()).width).toBe(once);
});

test('Not: başka programın notu taşınınca ekranda ve dosyada aynı kalır; biçimi değiştirilemez', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu, 'yabanci.pdf');
  const iz6 = (n, a = {}) => iz(page, n.map(([x, y, p]) => [(x * 595) / 600, (y * 595) / 600, p]), a); // sayfa 600 pt
  const renk = (x, y) => page.evaluate(([x_, y_]) => {
    const t = document.querySelector('.not-sayfa canvas.taban');
    return [...t.getContext('2d').getImageData(Math.round((x_ / 600) * t.width), Math.round((y_ / 600) * t.height), 1, 1).data].slice(0, 3);
  }, [x, y]);
  const yakin = async (x, y, r) => expect.poll(async () => (await renk(x, y)).every((v, i) => Math.abs(v - r[i]) < 12)).toBe(true);
  await arac(page, 'Seç ve kaydır');
  await iz6([[200, 170]]); // zeminli kutu
  await expect(page.getByText(/Başka programda yapılmış/)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Renk' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Yazıyı düzenle' })).toBeHidden();
  await iz6([[200, 170], [230, 200], [300, 270]]);
  await yakin(300, 270, [255, 255, 128]); // zemin ekranda durur
  await yakin(200, 150, [255, 255, 255]);
  await iz6([[110, 60]]); // yarı saydam çizgi
  await iz6([[110, 60], [150, 60], [310, 60]]);
  await yakin(310, 60, [255, 153, 153]);
  const r = await kaydet(page, 'e-not-yabanci.pdf');
  const n = incele('nokta', r.yol, 0, 300, 270, 310, 60, 160, 170);
  expect(Math.max(...n[0].map((v, i) => Math.abs(v - [255, 255, 128][i])))).toBeLessThan(3);
  expect(Math.abs(n[1][1] - 153)).toBeLessThan(3);
  expect(n[2]).toEqual([255, 255, 255]);
  // sade kutu düzenlenir
  await iz6([[90, 410]]);
  await page.getByRole('button', { name: 'Yeşil' }).click();
  await expect(page.getByRole('button', { name: 'Yazıyı düzenle' })).toBeVisible();
});

test('Not: yazılamayan karakter kaydı durdurunca hata yeri söylenir ve not seçilir', async ({ page, sunucu, context }) => {
  await ac(page, sunucu, 'b.pdf');
  await arac(page, 'Metin kutusu');
  await iz(page, [[200, 100]], { en: 842 });
  await page.locator('textarea').fill('deneme');
  await page.getByRole('button', { name: 'Tamam' }).click();
  await expect(page.getByText(/Taslak bu cihazda kayıtlı/)).toBeVisible();
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  // Eski bir sürümden kalmış gibi: taslaktaki yazıya yazı tipinde olmayan harf konur
  await page.evaluate(() => new Promise((coz) => {
    indexedDB.open('pdf-araclari').onsuccess = ({ target: { result: db } }) => {
      const t = db.transaction('taslak', 'readwrite');
      const s = t.objectStore('taslak');
      s.getAll().onsuccess = (e) => { const [k] = e.target.result; Object.assign(k.degisen[0][1].not, { yazi: 'kötü 漢', satirlar: ['kötü 漢'] }); s.put(k); };
      t.oncomplete = () => { db.close(); coz(); };
    };
  }));
  await page.getByRole('button', { name: 'b.pdf taslağını sürdür' }).click();
  await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
  await page.locator('.not-kap').evaluate((k) => { k.scrollTop = k.scrollHeight; });
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await page.getByRole('button', { name: 'PDF hazırla' }).click();
  await expect(page.locator('.bildirim')).toContainText('1. sayfadaki “kötü 漢” metin kutusu yazılamadı');
  await expect(page.locator('.not-secim')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Yazıyı düzenle' })).toBeVisible();
});

test('Not: yazı tipi geç yüklense de dosyadaki metin kutusunun satırları değişmez', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu);
  await arac(page, 'Metin kutusu');
  await iz(page, [[300, 200]]);
  await page.locator('textarea').fill('Uzunca bir metin kutusu satırlara bölünsün diye yazıldı; WWWW MMMM iiii llll ölçüsü yazı tipine göre değişir, ğüşıöç harfleri de vardır.');
  await page.getByRole('button', { name: 'Tamam' }).click();
  const once = await kaydet(page, 'e-font-1.pdf', true);
  const r = await kaydet(page, 'e-font-2.pdf');
  await page.addInitScript(() => { // yazı tipi 1,5 sn geç gelir
    const asil = FontFace.prototype.load;
    FontFace.prototype.load = function load() { return new Promise((c) => { setTimeout(c, 1500); }).then(() => asil.call(this)); };
  });
  await page.goto('about:blank');
  await page.goto(`${sunucu.adres}#not`);
  const [f] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'PDF seç' }).click()]);
  await f.setFiles(r.yol);
  await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
  await arac(page, 'Seç ve kaydır');
  await page.getByRole('button', { name: 'Not listesi' }).click();
  await page.locator('.not-git').first().click();
  await expect(page.locator('.not-secim')).toBeVisible();
  await page.waitForTimeout(400);
  await iz(page, [[330, 215], [330, 240], [330, 315]]); // yalnız taşı
  const son = await kaydet(page, 'e-font-3.pdf', true);
  const satir = (y) => Object.values(Object.groupBy(incele('bilgi', y).sayfalar[0].kelime, (k) => Math.round(k[2]))).map((l) => l.map((k) => k[0]).join(' ')).filter((s) => !/^Sayfa/.test(s));
  expect(satir(once.yol).length).toBeGreaterThan(2);
  expect(satir(son.yol)).toEqual(satir(once.yol));
});
