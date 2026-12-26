import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('service worker başka kökene ve GET dışına karışmaz, dış yanıtı önbelleğe almaz', async () => {
  const dinle = {};
  const onbellek = [];
  const kap = { put: async (r) => onbellek.push(r.url || r), addAll: async () => {}, match: async () => undefined, keys: async () => [] };
  const kok = 'https://ornek.test/pdf-araclari-web/';
  const self = { addEventListener: (t, f) => { dinle[t] = f; }, location: new URL(`${kok}sw.js`), registration: { scope: kok }, clients: {}, skipWaiting() {} };
  const ortam = { self, location: self.location, URL, Request, Response, Promise, console, caches: { open: async () => kap, match: async () => undefined, keys: async () => [], delete: async () => true }, fetch: async () => new Response('x') };
  vm.runInNewContext(fs.readFileSync(new URL('../../sw.js', import.meta.url), 'utf8'), ortam);
  const iste = async (url, method = 'GET') => {
    let y = null;
    dinle.fetch({ request: { url, method, mode: 'cors', headers: new Headers(), destination: '' }, respondWith: (p) => { y = p; }, waitUntil() {} });
    if (y) await Promise.resolve(y).catch(() => {});
    return !!y;
  };
  for (const u of ['https://api.crossref.org/works/10.1/x', 'https://api.openalex.org/works/doi:10.1/x', 'https://api.datacite.org/dois/x', 'https://api.semanticscholar.org/graph/v1/paper/x', 'https://arxiv.org/pdf/1602.03837']) assert.equal(await iste(u), false, u);
  assert.equal(await iste(`${kok}js/app.js`, 'POST'), false);
  assert.equal(await iste(`${kok}js/app.js`), true, 'kendi dosyasını sunar (denetim anlamlı)');
  assert.deepEqual(onbellek.filter((u) => !String(u).startsWith(kok) && /^https?:/.test(String(u))), []);
});
