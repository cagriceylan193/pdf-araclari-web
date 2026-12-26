// PDF işlerini arayüzü dondurmadan yapan Web Worker.
import * as c from './cekirdek.js';
import { kucult } from './kucult.js';
import * as nt from './not-pdf.js';
import { Stream } from '../vendor/mupdf/mupdf.js';

const yanit = await fetch(new URL('../fonts/NotoSans-PDF.ttf', import.meta.url));
c.yaziTipiKur(new Uint8Array(await yanit.arrayBuffer()));

// Yükleme bitti: bu iş parçacığının bundan sonra ağa çıkma yolu yok.
for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport']) {
  try { Object.defineProperty(self, k, { value: undefined, configurable: false }); } catch { /* yoksa sorun değil */ }
}

const PARCA = 1 << 19;
const okuyucu = new FileReaderSync();

function oku(dosya) {
  try { return new Uint8Array(okuyucu.readAsArrayBuffer(dosya)); } catch {
    throw new c.PdfHatasi('Dosya artık okunamıyor. Yeniden seçin.', 'okunamadi');
  }
}

/** Dosyayı belleğe tümden almadan, gerektikçe parça parça okur. */
function akis(dosya) {
  const parcalar = new Map();
  return new Stream({
    fileSize: () => dosya.size,
    read(bellek, yer, uzunluk, konum) {
      const no = Math.floor(konum / PARCA);
      let p = parcalar.get(no);
      if (!p) {
        p = oku(dosya.slice(no * PARCA, (no + 1) * PARCA));
        if (parcalar.size >= 8) parcalar.delete(parcalar.keys().next().value);
        parcalar.set(no, p);
      }
      const bas = konum - no * PARCA;
      const n = Math.min(uzunluk, p.length - bas);
      if (n <= 0) return 0;
      bellek.set(p.subarray(bas, bas + n), yer);
      return n;
    },
    close() { parcalar.clear(); },
  });
}

const ac = (dosya) => {
  if (!dosya.size) throw new c.PdfHatasi('Dosya boş.', 'bozuk');
  return c.belgeAc(akis(dosya));
};

// Küçük resimler için açık tutulan belgeler; en eskisi kapatılır.
const acik = new Map();
function belge({ id, dosya }) {
  let d = acik.get(id);
  if (d) acik.delete(id);
  else {
    d = ac(dosya);
    if (acik.size >= 6) {
      const [k, eski] = acik.entries().next().value;
      eski.destroy();
      acik.delete(k);
    }
  }
  acik.set(id, d);
  return d;
}

const isler = {
  bilgi: ({ belge: b }) => c.belgeBilgisi(belge(b)),
  goruntu: ({ belge: b, sayfa, en }) => c.sayfaGoruntusu(belge(b), sayfa - 1, en),
  birak: ({ id }) => { acik.get(id)?.destroy(); acik.delete(id); },
  kes({ belge: b, sayfalar }) {
    const d = ac(b.dosya);
    try { return c.kes(d, sayfalar); } finally { d.destroy(); }
  },
  bol: ({ belge: b, toplam, n }, ilerleme) => c.bol(() => ac(b.dosya), toplam, n, ilerleme),
  duzenle: ({ belgeler, ogeler, numara }, ilerleme) => c.duzenle((id) => ac(belgeler.find((b) => b.id === id).dosya), ogeler, numara, ilerleme),
  resim: ({ resimler, boyut }, ilerleme) => c.resimdenPdf(resimler.map((r) => ({ ...r, veri: () => oku(r.dosya) })), boyut, ilerleme),
  filigran({ belge: b, ayar }, ilerleme) {
    const d = ac(b.dosya);
    try { return c.filigranla(d, ayar, ilerleme); } finally { d.destroy(); }
  },
  sifreBilgi({ belge: b }) {
    const durum = c.sifreDurumu(akis(b.dosya));
    return { durum, sayfa: durum === 'yok' ? c.belgeBilgisi(belge(b)).sayfa : 0 };
  },
  sifrele({ belge: b, sifre }) {
    const d = ac(b.dosya);
    try { return c.sifrele(d, sifre); } finally { d.destroy(); }
  },
  sifreKaldir: ({ belge: b, sifre }) => c.sifreKaldir(akis(b.dosya), sifre),
  kucult: ({ belge: b, boyut, duzey }, ilerleme) => kucult(() => ac(b.dosya), boyut, duzey, ilerleme),
  metinVar: ({ belge: b, bas, son }) => Array.from({ length: son - bas }, (_, i) => c.metniVar(belge(b), bas + i)),
  ocrGoruntu: ({ belge: b, sayfa }) => c.ocrGoruntusu(belge(b), sayfa - 1),
  ocrYaz({ belge: b, sayfalar }) {
    const d = ac(b.dosya);
    try { return c.metinKatmani(d, sayfalar); } finally { d.destroy(); }
  },
  notlar: ({ belge: b, sayfalar }) => sayfalar.map((no) => nt.notlariOku(belge(b), no)),
  notSayfasi: ({ belge: b, sayfa, gizli, olcek, bolge }) => nt.notSayfasi(belge(b), sayfa, gizli, olcek, bolge),
  notResmi: ({ belge: b, sayfa, indeks }) => nt.notResmi(belge(b), sayfa, indeks),
  metinSec: ({ belge: b, sayfa, p, q }) => nt.metinSec(belge(b), sayfa, p, q),
  yaziDenetle: ({ yazi }) => { for (const s of yazi.split('\n')) c.glifler(s); },
  notKaydet({ belge: b, degisen, duz }, ilerleme) {
    const d = ac(b.dosya);
    try { return nt.notlariYaz(d, degisen, duz, ilerleme); } finally { d.destroy(); }
  },
  filigranKatmani: ({ w, h, ayar, en }) => c.filigranKatmani(w, h, ayar, en),
};

const tamponlar = (s) => (s instanceof Uint8Array ? [s.buffer] : Array.isArray(s) ? s.flatMap(tamponlar) : [s?.piksel, s?.pgm, s?.veri].flatMap((x) => (ArrayBuffer.isView(x) ? [x.buffer] : [])));

function hataYaz(e) {
  if (e instanceof c.PdfHatasi) return { mesaj: e.message, tur: e.tur, ek: e.ek };
  if (e?.constructor?.name === 'SayfaHatasi') return { mesaj: e.message, tur: 'sayfa' };
  const m = String(e?.message || e);
  if (/memory|malloc|allocat|out of bounds/i.test(m)) {
    return { mesaj: 'Bellek yetmedi. Diğer uygulamaları kapatın ya da daha az sayfayla deneyin.', tur: 'bellek', oldu: true };
  }
  return { mesaj: 'İşlem tamamlanamadı. Dosya bozuk olabilir.', tur: 'hata', ayrinti: m };
}

self.onmessage = ({ data: { no, is, veri } }) => {
  try {
    const sonuc = isler[is](veri, (oran, yazi) => self.postMessage({ no, ilerleme: [oran, yazi] }));
    self.postMessage({ no, sonuc }, tamponlar(sonuc));
  } catch (e) {
    self.postMessage({ no, hata: hataYaz(e) });
  }
};
self.postMessage({ hazir: true });
