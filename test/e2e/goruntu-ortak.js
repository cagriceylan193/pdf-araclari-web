// Görüntü testlerinin ortak boyutları ve yerleşim denetimi
import fs from 'node:fs';
import path from 'node:path';
import { expect, EKRAN } from './temel.js';

export const BOYUT = {
  'ipad-yatay': [1180, 820], 'ipad-dikey': [820, 1180], 'ipad-buyuk': [1366, 1024], dar: [375, 1024], telefon: [390, 844], 'telefon-yatay': [844, 390], kucuk: [320, 568],
};
fs.mkdirSync(EKRAN, { recursive: true });

export async function denetle(page, ad) {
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
