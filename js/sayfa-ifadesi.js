// Sayfa seçimi kuralları. Arayüzden bağımsızdır; masaüstü uygulamasıyla aynı davranır.

export class SayfaHatasi extends Error {}

export const ORNEK = 'Örnek: 1-10, 15, 20-25';
const PARCA = /^(\d+|son)?(-)?(\d+|son)?$/;

const sayi = (s, varsayilan, toplam) => (!s ? varsayilan : s === 'son' ? toplam : Number(s));

function denetle(no, toplam, parca) {
  if (no < 1) throw new SayfaHatasi(`“${parca}”: sayfa numaraları 1'den başlar, 0 geçersiz.`);
  if (no > toplam) throw new SayfaHatasi(`“${parca}”: ${no}. sayfa yok. Bu PDF'te ${toplam} sayfa var.`);
}

/**
 * '1-10, 15, 8-, -5, 10-son' → 1 tabanlı sayfa listesi.
 * Yazılan sıra korunur ('5, 1-3' → 5,1,2,3); tekrar eden sayfa bir kez alınır.
 */
export function ifadeCoz(ifade, toplam) {
  if (toplam < 1) throw new SayfaHatasi("PDF'te hiç sayfa yok.");
  const metin = String(ifade ?? '').replace(/[‐‑‒–—−]/g, '-').replace(/;/g, ',').toLowerCase();
  const sonuc = new Set();
  let adet = 0;
  for (const ham of metin.split(',')) {
    const etiket = ham.trim();
    const parca = etiket.replace(/\s*-\s*/g, '-');
    if (!parca) continue;
    if (/\s/.test(parca)) {
      throw new SayfaHatasi(`“${etiket}”: sayılar arasında virgül olmalı (ör. 5, 10).`);
    }
    adet += 1;
    const m = PARCA.exec(parca);
    if (!m || parca === '-' || (!m[2] && m[3])) {
      throw new SayfaHatasi(`“${etiket}” anlaşılamadı. ${ORNEK}`);
    }
    const [, bas, tire, bit] = m;
    const a = sayi(bas, 1, toplam);
    const b = tire ? sayi(bit, toplam, toplam) : a;
    denetle(a, toplam, etiket);
    denetle(b, toplam, etiket);
    if (a > b) {
      throw new SayfaHatasi(`“${etiket}”: ters aralık, başlangıç bitişten büyük. ${b}-${a} yazın.`);
    }
    for (let s = a; s <= b; s += 1) sonuc.add(s);
  }
  if (!adet) throw new SayfaHatasi(`Sayfa ifadesi boş. ${ORNEK}`);
  return [...sonuc];
}

function adetDenetle(n, toplam) {
  if (toplam < 1) throw new SayfaHatasi("PDF'te hiç sayfa yok.");
  if (!Number.isInteger(n) || n < 1) throw new SayfaHatasi('Sayfa sayısı en az 1 olmalı.');
}

const dizi = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export function ilkN(n, toplam) {
  adetDenetle(n, toplam);
  return dizi(1, Math.min(n, toplam));
}

export function sonN(n, toplam) {
  adetDenetle(n, toplam);
  return dizi(Math.max(1, toplam - n + 1), toplam);
}

/** [1,2,3,4,7,9,10] → '1-4, 7, 9-10' */
export function ozet(sayfalar, azami = Infinity) {
  const grup = [];
  for (const s of sayfalar) {
    const son = grup[grup.length - 1];
    if (son && s === son[1] + 1) son[1] = s;
    else grup.push([s, s]);
  }
  const yazi = grup.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`));
  return yazi.length > azami ? `${yazi.slice(0, azami).join(', ')}, …` : yazi.join(', ');
}

/** Her n sayfada bir bölmede 1 tabanlı [ilk, son] aralıkları; son parça kısa kalabilir. */
export function bolmeAraliklari(toplam, n) {
  if (toplam < 2) throw new SayfaHatasi('Tek sayfalık PDF bölünemez.');
  if (!Number.isInteger(n) || n < 1) throw new SayfaHatasi('Her dosyada en az 1 sayfa olmalı.');
  if (n >= toplam) {
    throw new SayfaHatasi(`Bu PDF ${toplam} sayfa. Daha küçük bir sayı yazın (en fazla ${toplam - 1}).`);
  }
  const sonuc = [];
  for (let a = 1; a <= toplam; a += n) sonuc.push([a, Math.min(a + n - 1, toplam)]);
  return sonuc;
}

/** kok_01.pdf, kok_02.pdf … (sıralama bozulmasın diye sıfır dolgulu) */
export function bolmeAdlari(kok, adet) {
  const hane = Math.max(2, String(adet).length);
  return Array.from({ length: adet }, (_, i) => `${kok}_${String(i + 1).padStart(hane, '0')}.pdf`);
}
