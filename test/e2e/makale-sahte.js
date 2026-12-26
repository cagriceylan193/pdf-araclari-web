// Makale Getir için sahte dış yanıtlar. Hiçbir istek gerçek ağa çıkmaz.
import fs from 'node:fs';
import { g } from './temel.js';

export const KAYNAK = ['https://api.crossref.org', 'https://api.openalex.org', 'https://api.datacite.org', 'https://api.semanticscholar.org', 'https://arxiv.org'];
const CORS = { 'access-control-allow-origin': '*' };
export const cevap = (v, ek = {}) => ({ status: 200, headers: CORS, contentType: 'application/json', body: typeof v === 'string' ? v : JSON.stringify(v), ...ek });
export const pdf = (ad = 'a.pdf') => ({ status: 200, headers: CORS, contentType: 'application/pdf', body: fs.readFileSync(g(ad)) });
export const cr = (title, ek = {}) => ({ message: { title: [title], author: [{ given: 'Ada', family: 'Örnek' }, { given: 'B.', family: 'İkinci' }], 'container-title': ['Deneme Dergisi'], volume: '7', issued: { 'date-parts': [[2021]] }, type: 'journal-article', ...ek } });
export const oa = (locations = [], ek = {}) => ({ title: 'OA başlığı', publication_year: 2021, authorships: [], locations, is_retracted: false, ...ek });
export const surum = (version, pdf_url, ad = 'Kurum Arşivi') => ({ is_oa: true, version, pdf_url, landing_page_url: null, source: { display_name: ad } });
export const ARXIV = surum('submittedVersion', 'https://arxiv.org/pdf/2101.00001', 'arXiv');

const YOK = { status: 404, headers: CORS, contentType: 'application/json', body: '{}' };
/** makaleler: { doi: { cr, oa, s2, ters } }; değer yanıt, 'kes' ya da (sıra) => yanıt. Dönen dizi: yapılan istekler. */
export async function sahteAg(page, makaleler, { arxiv = pdf() } = {}) {
  const istek = [];
  const sayac = new Map();
  await page.context().route((u) => !/^(localhost|127\.)/.test(u.hostname) && /^https?:$/.test(u.protocol), async (yol) => {
    const r = yol.request();
    const u = new URL(r.url());
    istek.push({ url: r.url(), basliklar: await r.allHeaders(), tur: r.resourceType(), yontem: r.method() });
    const ad = decodeURIComponent(u.pathname + u.search).toLowerCase();
    const m = Object.entries(makaleler).find(([d]) => ad.includes(d.toLowerCase()))?.[1] || {};
    const tur = { 'api.crossref.org': 'cr', 'api.openalex.org': 'oa', 'api.semanticscholar.org': 's2', 'api.datacite.org': u.search ? 'ters' : 'dc', 'arxiv.org': 'arxiv' }[u.hostname];
    let y = tur === 'arxiv' ? arxiv : m[tur];
    const n = (sayac.get(r.url()) || 0) + 1;
    sayac.set(r.url(), n);
    if (typeof y === 'function') y = await y(n);
    if (y === 'kes') return yol.abort('failed').catch(() => {});
    if (!y) y = tur === 'ters' ? cevap({ data: [] }) : YOK;
    return yol.fulfill(y).catch(() => {}); // iptal edilmiş istek
  });
  return istek;
}
export async function ara(page, metin) {
  await page.getByLabel('DOI ya da arXiv numarası').fill(metin);
  await page.getByRole('button', { name: 'Bul', exact: true }).click();
}
