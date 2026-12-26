// Not taslakları: PDF dosyası ve yapılan değişiklikler yalnız bu cihazda, IndexedDB'de saklanır.
// Dosya bir kez yazılır; her değişiklikte yalnız küçük kayıt güncellenir.
const AD = 'pdf-araclari';

const soz = (istek) => new Promise((coz, ret) => {
  istek.onsuccess = () => coz(istek.result);
  istek.onerror = () => ret(istek.error);
});
let acilan = null;
function ac() {
  acilan ||= new Promise((coz, ret) => {
    const i = indexedDB.open(AD, 1);
    i.onupgradeneeded = () => {
      i.result.createObjectStore('taslak', { keyPath: 'id' });
      i.result.createObjectStore('dosya');
    };
    i.onsuccess = () => {
      i.result.onversionchange = () => { i.result.close(); acilan = null; };
      i.result.onclose = () => { acilan = null; }; // iPadOS arka planda bağlantıyı kapatabilir
      coz(i.result);
    };
    i.onerror = () => { acilan = null; ret(i.error); };
  });
  return acilan;
}
async function islem(depolar, tur, f) {
  const db = await ac();
  const t = db.transaction(depolar, tur);
  const bitti = new Promise((coz, ret) => {
    t.oncomplete = coz;
    t.onerror = () => ret(t.error);
    t.onabort = () => ret(t.error || new Error('yazılamadı'));
  });
  bitti.catch(() => {});
  const s = await f(...depolar.map((d) => t.objectStore(d)));
  await bitti;
  return s;
}

export const listele = async () => (await islem(['taslak'], 'readonly', (t) => soz(t.getAll()))).sort((a, b) => b.tarih - a.tarih);
export const yaz = (kayit) => islem(['taslak'], 'readwrite', (t) => soz(t.put(kayit)));
export async function dosyaYaz(id, dosya) {
  try {
    await islem(['dosya'], 'readwrite', (d) => soz(d.put(dosya, id)));
  } catch (e) {
    if (e?.name === 'QuotaExceededError') throw e;
    // Bazı kiplerde (özel sekme) Blob saklanamaz; içerik olarak yazılır
    const veri = await dosya.arrayBuffer();
    await islem(['dosya'], 'readwrite', (d) => soz(d.put({ veri, ad: dosya.name }, id)));
  }
}
export async function dosyaOku(id) {
  const d = await islem(['dosya'], 'readonly', (s) => soz(s.get(id)));
  if (!d) return null;
  return d.veri ? new File([d.veri], d.ad, { type: 'application/pdf' }) : d;
}
export const sil = (id) => islem(['taslak', 'dosya'], 'readwrite', (t, d) => Promise.all([soz(t.delete(id)), soz(d.delete(id))]));
/** Tarayıcıdan verinin yer açmak için silinmemesini ister (kesin güvence değildir). */
export const kalici = () => navigator.storage?.persist?.().catch(() => false);
