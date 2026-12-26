// Not Al taslakları: hiçbir durumda sessiz kayıp olmamalı.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, dosyaVer, g } from './temel.js';
import { CIKTI } from '../ortak.js';

const ac = async (page, sunucu, dosya = 'a.pdf') => {
  await page.goto(`${sunucu.adres}#not`);
  await dosyaVer(page, page.getByRole('button', { name: 'PDF seç' }), dosya);
  await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
};
/** n kısa çizgi çeker; ara: çizgiler arası ms. son: çizgilerden hemen sonra sayfada çalışır */
const ciz = (page, n, ara = 0, ilk = 0) => page.evaluate(async ([n_, ara_, ilk_]) => {
  const kap = document.querySelector('.not-kap');
  const r = document.querySelector('.not-sayfa').getBoundingClientRect();
  for (let i = 0; i < n_; i += 1) {
    const y = r.y + 80 + 14 * (i + ilk_);
    const olay = (ad, x) => kap.dispatchEvent(new PointerEvent(ad, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'pen', isPrimary: true, clientX: x, clientY: y, pressure: 0.5 }));
    olay('pointerdown', r.x + 60);
    for (let x = 70; x <= 160; x += 10) olay('pointermove', r.x + x);
    olay('pointerup', r.x + 160);
    if (ara_) await new Promise((c) => { setTimeout(c, ara_); });
  }
}, [n, ara, ilk]);
/** Uygulamadan bağımsız okur: [taslak sayısı, değişiklik sayıları, dosya sayısı] */
const depo = (page) => page.evaluate(() => new Promise((coz, ret) => {
  const i = indexedDB.open('pdf-araclari');
  i.onerror = () => ret(i.error);
  i.onsuccess = () => {
    const db = i.result;
    if (!db.objectStoreNames.length) { db.close(); coz({ adet: [], dosya: 0 }); return; }
    const t = db.transaction(['taslak', 'dosya']);
    const [a, b] = [t.objectStore('taslak').getAll(), t.objectStore('dosya').count()];
    t.oncomplete = () => { db.close(); coz({ adet: a.result.filter((x) => x.degisen.length).map((x) => x.degisen.length).sort(), dosya: b.result }); };
  };
}));
const yeniSekme = async (context, sunucu) => {
  const p = await context.newPage();
  await p.goto(`${sunucu.adres}#not`);
  await expect(p.getByRole('heading', { name: 'Not Al' })).toBeVisible();
  return p;
};
const surdur = (page, i = 0) => page.getByRole('button', { name: 'a.pdf taslağını sürdür' }).nth(i).click();
const kayitli = (page) => expect(page.getByText(/Taslak bu cihazda kayıtlı/)).toBeVisible();
const notSayisi = async (page) => {
  await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
  await page.getByRole('button', { name: 'Not listesi' }).click();
  const l = page.locator('.liste-pencere');
  await expect(l.getByText('Sayfalar okunuyor.')).toHaveCount(0);
  const n = (await l.locator('.not-git b').allTextContents()).filter((x) => x === 'Kalem').length;
  await l.getByRole('button', { name: 'Kapat' }).click();
  return n;
};

test('Taslak: aralıksız yazarken de kaydedilir; ani kapanışta en çok son 2 saniye gider', async ({ page, sunucu, uyg, context }) => {
  // Çökme gibi: gizlenme ve kapanma olayları uygulamaya hiç ulaşmaz
  await page.addInitScript(() => { for (const [h, o] of [[document, 'visibilitychange'], [window, 'visibilitychange'], [window, 'pagehide']]) h.addEventListener(o, (e) => e.stopImmediatePropagation(), { capture: true }); });
  await ac(page, sunucu);
  await ciz(page, 20, 250);
  await page.close({ runBeforeUnload: false }); // “kayıtlı” yazısı beklenmez
  const p = await yeniSekme(context, sunucu);
  await surdur(p);
  expect(await notSayisi(p)).toBeGreaterThanOrEqual(12);
});

test('Taslak: PDF kopyası açılışta yazılır; notsuz kapanan belgeden iz kalmaz', async ({ page, sunucu, uyg, context }) => {
  await ac(page, sunucu);
  await expect.poll(async () => (await depo(page)).dosya).toBe(1);
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  await expect.poll(async () => (await depo(page)).dosya).toBe(0);
  await ac(page, sunucu);
  await expect.poll(async () => (await depo(page)).dosya).toBe(1);
  await page.close({ runBeforeUnload: false });
  const p = await yeniSekme(context, sunucu);
  await expect.poll(async () => (await depo(p)).dosya).toBe(0);
  await expect(p.locator('.taslak-kutu')).toBeHidden();
});

test('Taslak: sayfa kapanırken veritabanı yetişmese de son çizgi kurtulur', async ({ page, sunucu, uyg, context }) => {
  // Uygulama öldürülürse kapanışta başlatılan veritabanı işi bitmez; burada kapanış anında veritabanı kapatılır.
  await page.addInitScript(() => {
    window.addEventListener('pagehide', () => { IDBDatabase.prototype.transaction = () => { throw new Error('uygulama kapandı'); }; }, { capture: true });
  });
  await ac(page, sunucu);
  await ciz(page, 1);
  await expect.poll(async () => (await depo(page)).adet).toEqual([1]);
  await ciz(page, 5, 0, 1);
  await page.goto('about:blank');
  const p = await yeniSekme(context, sunucu);
  await surdur(p);
  expect(await notSayisi(p)).toBe(6);
});

test('Taslak: PDF kopyası yazılamadan kapanırsa notlar durur, dosya yeniden seçilir', async ({ page, sunucu, context }) => {
  await page.addInitScript(() => {
    const asil = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function put(...a) { if (this.name === 'dosya') throw new DOMException('dolu', 'QuotaExceededError'); return asil.apply(this, a); };
  });
  await ac(page, sunucu);
  await expect(page.locator('.bildirim')).toContainText('Taslak bu cihaza kaydedilemedi');
  await ciz(page, 2);
  await expect(page.getByText(/Taslak saklanamadı/)).toBeVisible();
  await page.goto('about:blank');
  const p = await yeniSekme(context, sunucu);
  await expect(p.locator('.taslak-kutu')).toContainText(/Safari’deki taslaklar ana ekrandaki uygulamada görünmeyebilir.*önce PDF olarak kaydedin/);
  await surdur(p);
  const [f] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'PDF’i seç' }).click()]);
  await f.setFiles(g('a.pdf'));
  expect(await notSayisi(p)).toBe(2);
});

test('Taslak: uygulama gizlenince beklemeden yazılır', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu);
  await ciz(page, 1);
  await kayitli(page);
  await page.waitForTimeout(700);
  await ciz(page, 1, 0, 1); // hemen yazılır
  const s = await page.evaluate(() => new Promise((c) => { setTimeout(c, 60); })).then(async () => {
    await ciz(page, 1, 0, 2); // sınırlayıcı bekletir
    return page.evaluate(async () => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      const acil = Object.keys(localStorage).filter((k) => k.includes('acil')).length;
      await new Promise((c) => { setTimeout(c, 150); });
      return acil;
    });
  });
  expect((await depo(page)).adet).toEqual([3]);
  expect(s).toBe(1); // eşzamanlı yedek de yazıldı
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('acil')).length)).toBe(0);
});

test('Taslak: yalnız kapanma olayı gelse de eşzamanlı yedek yazılır', async ({ page, sunucu, uyg }) => {
  await ac(page, sunucu);
  await ciz(page, 1);
  await kayitli(page);
  const acil = await page.evaluate(() => {
    const kap = document.querySelector('.not-kap');
    const r = document.querySelector('.not-sayfa').getBoundingClientRect();
    for (const [ad, x] of [['pointerdown', 60], ['pointermove', 90], ['pointerup', 90]]) kap.dispatchEvent(new PointerEvent(ad, { bubbles: true, pointerId: 5, pointerType: 'pen', clientX: r.x + x, clientY: r.y + 200, pressure: 0.5 }));
    window.dispatchEvent(new Event('pagehide'));
    const k = Object.keys(localStorage).find((a) => a.includes('acil'));
    return k ? JSON.parse(localStorage.getItem(k)).degisiklik.length : 0;
  });
  expect(acil).toBe(1);
});

test('Taslak: kaydedilemezse açıkça uyarır, kapatırken sorar', async ({ page, sunucu }) => {
  await ac(page, sunucu);
  await ciz(page, 1);
  await kayitli(page);
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('dolu', 'QuotaExceededError'); }; });
  await ciz(page, 1, 0, 1);
  await expect(page.locator('.bildirim')).toContainText('Taslak bu cihaza kaydedilemedi');
  await expect(page.getByText(/Taslak saklanamadı/)).toBeVisible();
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  await expect(page.getByRole('heading', { name: 'Notlar kaybolacak' })).toBeVisible();
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  expect(await notSayisi(page)).toBe(2);
});

test('Taslak: aynı dosya sürdürülür; aynı adlı başka dosyanın taslağı önerilmez', async ({ page, sunucu, uyg }) => {
  const kur = (ad, kaynak, tarih) => {
    const y = path.join(CIKTI, 'ayni-ad', ad);
    fs.mkdirSync(y, { recursive: true });
    fs.copyFileSync(g(kaynak), path.join(y, 'a.pdf'));
    fs.utimesSync(path.join(y, 'a.pdf'), tarih, tarih);
    return path.join(y, 'a.pdf');
  };
  const [bir, tarihli, boyutlu] = [kur('1', 'a.pdf', 1.7e9 + 0.5), kur('2', 'a.pdf', 1.7e9 + 5000.5), kur('3', 'uzun.pdf', 1.7e9 + 0.5)];
  const sec = async (y) => {
    const [f] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'PDF seç' }).click()]);
    await f.setFiles(y);
  };
  await page.goto(`${sunucu.adres}#not`);
  await sec(bir);
  await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
  await ciz(page, 1);
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  for (const y of [tarihli, boyutlu]) {
    await sec(y);
    await expect(page.locator('.not-sayfa.dolu').first()).toBeVisible();
    await expect(page.locator('dialog')).toHaveCount(0);
    expect(await notSayisi(page)).toBe(0);
    await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  }
  await sec(bir);
  await expect(page.getByRole('heading', { name: 'Bu dosyanın taslağı var' })).toBeVisible();
  await page.getByRole('button', { name: 'Taslağı sürdür' }).click();
  expect(await notSayisi(page)).toBe(1);
});

test('İki sekme: açık taslak ikinci sekmede ezilemez; kopyası açılır; kilit kapanınca kalkar', async ({ page, sunucu, uyg, context }) => {
  await ac(page, sunucu);
  await ciz(page, 1);
  await kayitli(page);
  const b = await yeniSekme(context, sunucu);
  await b.getByRole('button', { name: 'a.pdf taslağını sil' }).click();
  await b.getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(b.locator('.bildirim')).toContainText('başka bir sekmede açık');
  await surdur(b);
  await expect(b.getByRole('heading', { name: 'Taslak başka bir sekmede açık' })).toBeVisible();
  await b.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(b.locator('.not-sayfa')).toHaveCount(0);
  await surdur(b);
  await b.getByRole('button', { name: 'Kopyasını aç' }).click();
  expect(await notSayisi(b)).toBe(1);
  await ciz(b, 2, 0, 5);
  await kayitli(b);
  await ciz(page, 1, 0, 1);
  await expect.poll(async () => (await depo(page)).adet).toEqual([2, 3]);
  // A bütün notlarını geri alır: B'nin taslağı ve dosyası durur
  await page.getByRole('button', { name: 'Geri al' }).click();
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect.poll(async () => (await depo(page)).adet).toEqual([3]);
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  await b.close({ runBeforeUnload: false }); // çökme gibi: kilit kendiliğinden kalkmalı
  await page.reload();
  await surdur(page);
  expect(await notSayisi(page)).toBe(3);
});

test('İki sekme: Web Locks yokken de hiçbir not kaybolmaz', async ({ page, sunucu, uyg, context }) => {
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'locks', { value: undefined }));
  await ac(page, sunucu);
  await ciz(page, 1);
  await kayitli(page);
  const b = await yeniSekme(context, sunucu);
  await surdur(b);
  expect(await notSayisi(b)).toBe(1);
  await ciz(b, 2, 0, 5);
  await kayitli(b);
  await ciz(page, 1, 0, 1); // A eski sürümün üstüne yazmaya kalkar
  await expect(page.locator('.bildirim')).toContainText('ayrı bir taslak');
  await expect.poll(async () => await depo(page)).toEqual({ adet: [2, 3], dosya: 2 });
  await page.getByRole('button', { name: 'Geri al' }).click();
  await page.getByRole('button', { name: 'Geri al' }).click();
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  await expect.poll(async () => await depo(page)).toEqual({ adet: [3], dosya: 1 });
  await b.close({ runBeforeUnload: false });
  await page.reload();
  await surdur(page);
  expect(await notSayisi(page)).toBe(3);
});

test('İki sekme: ikinci sekmenin açılışı, açık ama henüz notsuz belgenin taslağına dokunmaz', async ({ page, sunucu, uyg, context }) => {
  await ac(page, sunucu);
  await expect.poll(async () => (await depo(page)).dosya).toBe(1);
  const b = await yeniSekme(context, sunucu);
  await b.waitForTimeout(500);
  expect((await depo(b)).dosya).toBe(1);
  await ciz(page, 1);
  await kayitli(page);
  expect(await depo(b)).toEqual({ adet: [1], dosya: 1 });
});

test('İki sekme: Web Locks yokken silinen taslak, açık sekmede not eklenince dosyasıyla geri gelir', async ({ page, sunucu, uyg, context }) => {
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'locks', { value: undefined }));
  await ac(page, sunucu);
  await ciz(page, 1);
  await kayitli(page);
  const b = await yeniSekme(context, sunucu);
  await b.getByRole('button', { name: 'a.pdf taslağını sil' }).click();
  await b.getByRole('button', { name: 'Sil', exact: true }).click();
  await expect.poll(async () => await depo(b)).toEqual({ adet: [], dosya: 0 });
  await ciz(page, 1, 0, 1);
  await expect.poll(async () => await depo(b)).toEqual({ adet: [2], dosya: 1 });
});

test('İki sekme: bu arada silinmiş taslak anlaşılır mesaj verir', async ({ page, sunucu, uyg, context }) => {
  await ac(page, sunucu);
  await ciz(page, 1);
  await kayitli(page);
  const b = await yeniSekme(context, sunucu);
  await expect(b.locator('.taslak-kutu')).toBeVisible();
  await page.getByRole('button', { name: 'Geri al' }).click();
  await page.getByRole('button', { name: 'Belgeyi kapat' }).click();
  await expect.poll(async () => (await depo(page)).dosya).toBe(0);
  await surdur(b);
  await expect(b.locator('.bildirim')).toContainText('artık yok');
  await expect(b.locator('.taslak-kutu')).toBeHidden();
});
