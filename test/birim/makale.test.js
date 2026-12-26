import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ayristir, kimlikCoz, duzYazi, guvenliUrl, crossrefKunye, openalexKunye, dataciteKunye, disSurumler, arxivBul, makaleAdi, bibtex, doiUrl,
} from '../../js/makale-oku.js';

const deger = (m) => ayristir(m).ogeler.map((o) => o.deger);

test('DOI ayıklama: ayraçlar, bağlantı, önek, noktalama, yinelenen', () => {
  assert.deepEqual(deger('10.1103/PhysRevLett.116.061102'), ['10.1103/PhysRevLett.116.061102']);
  assert.deepEqual(deger('10.1/x'), [], 'önek en az dört rakam');
  assert.deepEqual(deger('10.1103/A.1,10.1038/nature12373; 10.1016/j.physletb.2012.08.020\n10.1000/182'), ['10.1103/A.1', '10.1038/nature12373', '10.1016/j.physletb.2012.08.020', '10.1000/182']);
  for (const m of ['https://doi.org/10.1038/nature12373', 'http://dx.doi.org/10.1038/nature12373', 'doi.org/10.1038/nature12373?x=1', 'doi:10.1038/nature12373.', 'DOI: 10.1038/nature12373,', '(doi: 10.1038/nature12373).', '“10.1038/nature12373”', '<https://doi.org/10.1038%2Fnature12373>', 'https://www.nature.example/articles/10.1038/nature12373/full']) assert.deepEqual(deger(m), ['10.1038/nature12373'], m);
  const r = ayristir('10.1038/NATURE12373 https://doi.org/10.1038/nature12373 bozuk 10.12/x http://example.org/a');
  assert.deepEqual([r.ogeler.length, r.yinelenen, r.gecersiz], [1, 1, ['bozuk', '10.12/x', 'http://example.org/a']]);
  assert.deepEqual(ayristir('  \n ,; '), { ogeler: [], gecersiz: [], yinelenen: 0 });
});

test('DOI ayıklama: parantezli ve noktalı virgüllü eski DOI bozulmaz', () => {
  const sici = '10.1002/(SICI)1097-4679(199601)52:1<1::AID-JCLP1>3.0.CO;2-S';
  assert.deepEqual(deger(sici), [sici]);
  assert.deepEqual(deger(`(${sici})`), [sici]);
  assert.deepEqual(deger('10.1016/0370-2693(91)90001-X)'), ['10.1016/0370-2693(91)90001-X']);
});

test('arXiv: yeni ve eski biçim, sürüm, bağlantı, arXiv DOI', () => {
  const b = { '1602.03837': '1602.03837', 'arXiv:1602.03837v2': '1602.03837v2', 'arXiv: 1602.03837 [gr-qc]': '1602.03837', 'https://arxiv.org/abs/1602.03837v1': '1602.03837v1', 'https://arxiv.org/pdf/1602.03837.pdf': '1602.03837', 'hep-th/9711200': 'hep-th/9711200', 'https://arxiv.org/abs/math.GT/0309136': 'math/0309136', 'math.GT/0309136': 'math/0309136', 'arXiv:math.GT/0309136v1': 'math/0309136v1', 'arXiv: cs.AI/0301001 [cs.AI]': 'cs/0301001', 'cond-mat.mes-hall/9901001': 'cond-mat/9901001', 'https://arxiv.org/pdf/quant-ph/9508027v2': 'quant-ph/9508027v2', '10.48550/arXiv.math/0309136': 'math/0309136', '10.48550/arXiv.1706.03762': '1706.03762', 'https://doi.org/10.48550/arXiv.1706.03762': '1706.03762' };
  for (const [g, c] of Object.entries(b)) {
    const { ogeler, gecersiz } = ayristir(g);
    assert.deepEqual([ogeler.map((o) => [o.tur, o.deger]), gecersiz], [[['arxiv', c]], []], g);
  }
  assert.equal(ayristir('1602.03837, 1706.03762').ogeler.length, 2);
  assert.equal(ayristir('1602.03837v1 arXiv:1602.03837').yinelenen, 1);
  assert.equal(kimlikCoz('1613.03837'), null, '13. ay yok');
  assert.deepEqual(deger('math.GT/0309136,cs.AI/0301001, math/0309136'), ['math/0309136', 'cs/0301001']);
  for (const x of ['example.org/0309136', 'site.co/0309136', 'uydurma/0309136']) assert.equal(kimlikCoz(x), null, x);
});

test('bioRxiv ve medRxiv: sürüm ve görünüm eki DOI’den ayrılır, başka önekte dokunulmaz', () => {
  const a = '10.1101/2020.01.30.927871';
  for (const e of ['', 'v1', 'v2', 'v1.full', 'v1.full.pdf', 'v2.full-text', 'v1.full.pdf+html', 'v3.abstract', 'v1.supplementary-material', 'v12.article-info', 'v1?versioned=true', 'v1.full#sec-2', '.full.pdf']) {
    assert.deepEqual(deger(`https://www.biorxiv.org/content/${a}${e}`), [a], e);
    if (!/[?#]/.test(e)) assert.deepEqual(deger(a + e), [a], `yalın ${e}`);
  }
  assert.deepEqual(deger('https://www.medrxiv.org/content/10.64898/2025.12.01.25341234v1.full.pdf'), ['10.64898/2025.12.01.25341234']);
  assert.deepEqual(deger('https://www.biorxiv.org/content/10.1101/123456v2.full'), ['10.1101/123456']);
  for (const x of ['10.1101/gr.123456.111', '10.1101/gad.1234567v1', '10.5555/2020.01.30.927871v1', '10.5555/kitapv1.full']) assert.deepEqual(deger(x), [x]);
});

test('başlık: HTML, MathML ve varlıklar düz yazı olur', () => {
  assert.equal(duzYazi('Bi<sub>2</sub>Se<sub>3</sub> &amp; <i>T</i><sub>c</sub>'), 'Bi2Se3 & Tc');
  assert.equal(duzYazi('A <mml:math xmlns:mml="x"><mml:mi>B</mml:mi><mml:annotation encoding="tex">B_0</mml:annotation></mml:math>\n  alanı'), 'A B alanı');
  assert.equal(duzYazi('p < 0.05 ve q > 1'), 'p < 0.05 ve q > 1');
  assert.equal(duzYazi('&lt;script&gt; &#39;x&#39; &#0;'), "<script> 'x'");
  assert.equal(duzYazi(undefined), '');
});

test('bağlantı: yalnız https', () => {
  for (const u of ['http://a.org/x', 'javascript:alert(1)', 'data:text/html,x', 'ftp://a/x', 'https://a:b@c.org', '', null, 'x']) assert.equal(guvenliUrl(u), null, String(u));
  assert.equal(guvenliUrl('https://a.org/x'), 'https://a.org/x');
  assert.equal(doiUrl('10.1002/(SICI)1:1<1::A>3.0;2-S'), 'https://doi.org/10.1002/(SICI)1%3A1%3C1%3A%3AA%3E3.0%3B2-S');
});

const yer = (version, pdf, ek = {}) => ({ is_oa: true, version, pdf_url: pdf, landing_page_url: null, source: { display_name: 'Depo' }, ...ek });
test('sürüm seçimi: yayımlanan önce, sürümü belirsiz en sonda; arXiv ayrı; http yükseltilir; kapalı ve korsan alınmaz', () => {
  const oa = { locations: [
    yer('submittedVersion', 'https://arxiv.org/pdf/1304.1068'), yer('acceptedVersion', 'https://pmc.example/a.pdf'),
    yer('publishedVersion', null, { landing_page_url: 'https://sayfa.example/x' }), yer('publishedVersion', 'https://dergi.example/x.pdf'),
    yer(null, 'https://zenodo.example/rastgele.pdf', { landing_page_url: 'http://zenodo.example/kayit/1' }), yer('garip', 'https://b.example/b.pdf'), yer('publishedVersion', 'https://kapali.example/x.pdf', { is_oa: false }),
    yer('submittedVersion', 'http://eski.example:80/x.pdf'), yer('publishedVersion', 'https://sci-hub.example/x.pdf'), yer('publishedVersion', 'javascript:alert(1)'), null,
  ] };
  assert.deepEqual(disSurumler(oa).map((s) => [s.tur, s.url, s.sayfa]), [
    ['yayin', 'https://dergi.example/x.pdf', false], ['kabul', 'https://pmc.example/a.pdf', false], ['on', 'https://eski.example/x.pdf', false], ['yayin', 'https://sayfa.example/x', true],
    ['belirsiz', 'https://b.example/b.pdf', false], ['belirsiz', 'https://zenodo.example/kayit/1', true]]);
  assert.equal(disSurumler(oa).atlanan, true, 'javascript: bağlantılı açık kopya');
  assert.equal(disSurumler({ locations: [yer('publishedVersion', null, { is_oa: false })] }).atlanan, false);
  assert.equal(arxivBul(oa), '1304.1068');
  assert.equal(arxivBul({ locations: [yer('submittedVersion', null, { landing_page_url: 'http://arxiv.org/abs/hep-th/9711200v2' })] }), 'hep-th/9711200v2');
  for (const x of [null, {}, { locations: 'bozuk' }]) assert.deepEqual([[...disSurumler(x)], arxivBul(x)], [[], '']);
});

const K = { title: ['Observation of Gravitational Waves from a Binary Black Hole Merger'], author: [{ given: 'B.\u2009P.', family: 'Abbott' }, { name: 'LIGO & Virgo' }], 'container-title': ['Physical Review Letters'], issued: { 'date-parts': [[2016, 2, 11]] }, volume: '116', issue: '6', 'article-number': '061102', type: 'journal-article', DOI: '10.1103/physrevlett.116.061102', publisher: 'APS' };
test('dosya adı', () => {
  assert.equal(makaleAdi(crossrefKunye(K)), 'Abbott_2016_Observation-of-Gravitational-Waves-from-a.pdf');
  const k = (soyad, baslik, yil = 2020) => makaleAdi({ yazarlar: soyad ? [{ soyad, ad: '' }] : [], baslik, yil });
  assert.equal(k('Şahin', 'Işık/ölçüm: "deneme" <x>?'), 'Şahin_2020_Işık-ölçüm-deneme-x.pdf');
  assert.equal(k('', '', null), 'makale.pdf');
  assert.equal(k('../..', '..\\..\\con'), '2020_con.pdf');
  assert.ok(k('A'.repeat(300), 'b'.repeat(300)).length < 110);
});

test('künye ve BibTeX: üç kaynak, kaçışlar, yinelenen anahtar', () => {
  const b = bibtex(crossrefKunye(K), '1602.03837v1');
  assert.match(b, /^@article\{Abbott2016Observation,\n/);
  for (const s of ['title = {{Observation of', 'author = {Abbott, B. P. and {LIGO \\& Virgo}}', 'journal = {Physical Review Letters}', 'year = {2016}', 'volume = {116}', 'pages = {061102}', 'doi = {10.1103/physrevlett.116.061102}', 'eprint = {1602.03837}', 'archivePrefix = {arXiv}']) assert.ok(b.includes(s), `${s}\n${b}`);
  const set = new Set();
  assert.deepEqual([0, 1, 2].map(() => /\{(\w+),/.exec(bibtex(crossrefKunye(K), '', set))[1]), ['Abbott2016Observation', 'Abbott2016Observationa', 'Abbott2016Observationb']);
  const kotu = bibtex(crossrefKunye({ ...K, title: ['100% {x}} \\input{/etc} $a_b$'], page: '12-19' }));
  assert.ok(kotu.includes('{{100\\% x \\textbackslash{}input/etc \\$a\\_b\\$}}') && kotu.includes('pages = {12--19}'), kotu);
  const d = dataciteKunye({ doi: '10.48550/arxiv.1706.03762', titles: [{ title: 'Attention' }], creators: [{ name: 'Vaswani, Ashish', familyName: 'Vaswani', givenName: 'Ashish', nameType: 'Personal' }, { name: 'Bir Kurum', nameType: 'Organizational' }], publicationYear: 2017, publisher: 'arXiv', relatedIdentifiers: [{ relationType: 'IsVersionOf', relatedIdentifierType: 'DOI', relatedIdentifier: '10.1103/x' }] });
  assert.deepEqual([d.dergi, d.dergiDoi, d.yazarlar[0].soyad, d.yazarlar[1].kurum], ['arXiv', '10.1103/x', 'Vaswani', true]);
  const o = openalexKunye({ doi: 'https://doi.org/10.1/x', title: 'T', publication_year: 2001, authorships: [{ author: { display_name: 'Ayşe Nur Kaya' } }], biblio: { first_page: '5', last_page: '9' }, primary_location: { source: { display_name: 'D', type: 'journal' } } });
  assert.deepEqual([o.yazarlar[0], o.sayfa, o.tur], [{ soyad: 'Kaya', ad: 'Ayşe Nur' }, '5-9', 'article']);
  for (const f of [crossrefKunye, openalexKunye, dataciteKunye]) { assert.equal(f(null), null); assert.equal(bibtex(f({ author: 5, creators: {}, title: 3 })).startsWith('@misc{makale'), true); }
});
