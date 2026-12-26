// Uçtan uca testlerin ortak kurulumu: her test kendi sunucusunu açar, dış ağ isteği hata sayılır.
import { test as temel, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { sunucuAc, ALT } from '../../tools/sunucu.js';
import { GIRDI, CIKTI, KOK, girdiHazirla, incele } from '../ortak.js';

export { expect, incele };
export const g = (ad) => path.join(GIRDI, ad);
export const EKRAN = path.join(KOK, 'yerel', 'ekran');

export const test = temel.extend({
  // Playwright ekran görüntüsü alırken sayfaya stil ekler; CSP bunu reddeder. Yalnız görüntü testleri yok sayar.
  stilUyarisi: [true, { option: true }],
  sunucu: async ({}, kullan) => {
    girdiHazirla();
    const durum = { degistir: null };
    // WebKit 10080'e kadar bazı portları yasaklar (ör. 6566); işletim sistemi onlardan birini verebilir
    let s;
    do {
      s?.close();
      s = await sunucuAc(0, { degistir: (p, v) => durum.degistir?.(p, v) });
    } while (s.address().port <= 10080);
    await kullan({ adres: `http://localhost:${s.address().port}${ALT}`, durum, kapat: () => new Promise((c) => { s.closeAllConnections(); s.close(c); }) });
    s.closeAllConnections();
    s.close();
  },
  // Yalnız Makale Getir testleri doldurur: (url) => izinli mi. Varsayılan boş: her dış istek hatadır.
  izinliDis: [null, { option: true }],
  uyg: async ({ page, sunucu, stilUyarisi, izinliDis }, kullan) => {
    const sorun = [];
    const izinli = (u) => !!izinliDis && izinliDis.some((k) => u.startsWith(`${k}/`));
    const kok = new URL(sunucu.adres).origin;
    page.on('request', (r) => { if (!r.url().startsWith(kok) && !/^(blob|data):/.test(r.url()) && !izinli(r.url())) sorun.push(`dış istek: ${r.url()}`); });
    page.on('pageerror', (e) => sorun.push(`hata: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !izinli(m.location().url || '') && !(izinliDis && /access control|Access-Control-Allow-Origin/.test(m.text())) && (stilUyarisi || !/apply a stylesheet/.test(m.text()))) sorun.push(`konsol: ${m.text()}`); });
    page.on('response', (r) => { if (r.status() >= 400 && !izinli(r.url())) sorun.push(`${r.status()}: ${r.url()}`); });
    await kullan({ sorun });
    expect(sorun).toEqual([]);
  },
});

export async function dosyaVer(page, dugme, ...adlar) {
  const [s] = await Promise.all([page.waitForEvent('filechooser'), dugme.click()]);
  await s.setFiles(adlar.map(g));
}

/** Sonuç penceresinden indirir, dosyayı diske yazıp yolunu verir. */
export async function indir(page, ad) {
  const p = page.locator('dialog.sonuc');
  await expect(p).toBeVisible({ timeout: 60000 });
  const [d] = await Promise.all([page.waitForEvent('download'), p.getByRole('button', { name: /[İi]ndir$/ }).click()]);
  const y = path.join(CIKTI, ad);
  await d.saveAs(y);
  const onerilen = d.suggestedFilename();
  await p.getByRole('button', { name: 'Kapat' }).click();
  return { yol: y, ad: onerilen, boyut: fs.statSync(y).size };
}
export const sayfalar = (yol) => incele('bilgi', yol).sayfalar.map((s) => s.metin.find((m) => /^(Sayfa|S\d)/.test(m)));
