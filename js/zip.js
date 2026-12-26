// Birden çok PDF'i tek dosyada indirmek için sıkıştırmasız ZIP yazar.
const TABLO = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
export function crc32(v) {
  let c = 0xffffffff;
  for (let i = 0; i < v.length; i += 1) c = TABLO[(c ^ v[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** dosyalar: [{ ad, veri: Uint8Array }] → Blob parçaları */
export function zipYap(dosyalar, tarih = new Date()) {
  const kod = new TextEncoder();
  const saat = (tarih.getHours() << 11) | (tarih.getMinutes() << 5) | (tarih.getSeconds() >> 1);
  const gun = ((tarih.getFullYear() - 1980) << 9) | ((tarih.getMonth() + 1) << 5) | tarih.getDate();
  const govde = [];
  const dizin = [];
  let yer = 0;
  for (const { ad, veri } of dosyalar) {
    const a = kod.encode(ad);
    const ortak = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x0800], [4, 0], [6, saat], [8, gun]].forEach(([k, x]) => ortak.setUint16(k, x, true));
    [[10, crc32(veri)], [14, veri.length], [18, veri.length]].forEach(([k, x]) => ortak.setUint32(k, x, true));
    ortak.setUint16(22, a.length, true);
    const o = new Uint8Array(ortak.buffer);
    govde.push(new Uint8Array([0x50, 0x4b, 3, 4]), o, a, veri);
    const son = new DataView(new ArrayBuffer(16));
    son.setUint32(12, yer, true);
    dizin.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), o.subarray(0, 24), new Uint8Array([0, 0]), new Uint8Array(son.buffer).subarray(2), a);
    yer += 30 + a.length + veri.length;
  }
  const boy = dizin.reduce((t, p) => t + p.length, 0);
  const son = new DataView(new ArrayBuffer(22));
  son.setUint32(0, 0x06054b50, true);
  son.setUint16(8, dosyalar.length, true);
  son.setUint16(10, dosyalar.length, true);
  son.setUint32(12, boy, true);
  son.setUint32(16, yer, true);
  return [...govde, ...dizin, new Uint8Array(son.buffer)];
}
