// Not taslakları: PDF dosyası ve yapılan değişiklikler yalnız bu cihazda, IndexedDB'de saklanır.
// Dosya bir kez, belge açılınca yazılır; sonra yalnız küçük kayıt güncellenir.
//
// Kayıp olmaması için:
// - Açık taslağın kilidi vardır (Web Locks); sekme kapanınca ya da çökünce tarayıcı kilidi kaldırır.
// - Her yazma, kaydın beklenen sürümde olduğunu ve dosyanın durduğunu aynı işlemde denetler. Başkası
//   yazmışsa üstüne yazılmaz, bu sekmenin notları ayrı bir taslak olur.
// - Uygulama gizlenirken ya da kapanırken henüz yazılmamış değişiklikler eşzamanlı olarak
//   localStorage'a da konur; sonraki açılışta taslağa eklenir.
const AD = 'pdf-araclari';

class Cakisma extends Error {}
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
  let t;
  try { t = (await ac()).transaction(depolar, tur); } catch (e) {
    if (e?.name !== 'InvalidStateError') throw e;
    acilan = null; // bağlantı haber verilmeden kapanmış; bir kez yeniden açılır
    t = (await ac()).transaction(depolar, tur);
  }
  const bitti = new Promise((coz, ret) => {
    t.oncomplete = coz;
    t.onerror = () => ret(t.error);
    t.onabort = () => ret(t.error || new Error('yazılamadı'));
  });
  bitti.catch(() => {});
  let s;
  try { s = await f(...depolar.map((d) => t.objectStore(d))); } catch (e) {
    try { t.abort(); } catch { /* zaten bitti */ }
    throw e;
  }
  await bitti;
  return s;
}

/** Kaydı ve (yoksa) dosyayı tek işlemde yazar. kayit.surum beklenenin bir fazlasıdır. */
async function kaydiYaz(kayit, dosya) {
  const dene = (icerik) => islem(['taslak', 'dosya'], 'readwrite', async (t, d) => {
    const [eski, dosyaVar] = await Promise.all([soz(t.get(kayit.id)), soz(d.getKey(kayit.id))]);
    if (eski && (eski.surum || 0) !== kayit.surum - 1) throw new Cakisma('taslak başka sekmede değişti');
    await Promise.all([dosyaVar === undefined && soz(d.put(icerik, kayit.id)), soz(t.put(kayit))]);
  });
  try { await dene(dosya); } catch (e) {
    if (e instanceof Cakisma || e?.name === 'QuotaExceededError') throw e;
    // Bazı kiplerde (özel sekme) Blob saklanamaz; içerik olarak yazılır
    await dene({ veri: await dosya.arrayBuffer(), ad: dosya.name });
  }
}

export const listele = async () => (await islem(['taslak'], 'readonly', (t) => soz(t.getAll()))).filter((k) => k.adet).sort((a, b) => b.tarih - a.tarih);
/** → { kayit, dosya }; olmayan null */
export async function oku(id) {
  const [kayit, d] = await islem(['taslak', 'dosya'], 'readonly', (t, s) => Promise.all([soz(t.get(id)), soz(s.get(id))]));
  return { kayit: kayit || null, dosya: d ? (d.veri ? new File([d.veri], d.ad, { type: 'application/pdf' }) : d) : null };
}
/** Taslağı kapanış yedeğiyle birlikte siler. surum verilirse yalnız kayıt o sürümdeyse. */
export async function sil(id, surum) {
  const silindi = await islem(['taslak', 'dosya'], 'readwrite', async (t, d) => {
    if (surum !== undefined && ((await soz(t.get(id)))?.surum ?? surum) !== surum) return false;
    await Promise.all([soz(t.delete(id)), soz(d.delete(id))]);
    return true;
  });
  if (silindi) acilSil(id);
}

// ---- kilit ----
/** Kilidi alır; bırakma işlevini ya da (başkasındaysa) null verir. bekle: ms, yeni kapanan sekme için. */
export function kilitle(id, bekle = 0) {
  if (!navigator.locks) return Promise.resolve(() => {}); // sürüm denetimi yine korur
  return new Promise((coz) => {
    const c = new AbortController();
    const z = bekle && setTimeout(() => c.abort(), bekle);
    navigator.locks.request(`pdf-araclari-taslak-${id}`, bekle ? { signal: c.signal } : { ifAvailable: true }, (k) => {
      clearTimeout(z);
      if (!k) { coz(null); return null; }
      return new Promise((birak) => { coz(birak); });
    }).catch((e) => coz(e?.name === 'AbortError' ? null : () => {}));
  });
}

// ---- kapanış yedeği ----
const ACIL = 'pdf-araclari.acil.';
function acilSil(id) {
  try { localStorage.removeItem(ACIL + id); } catch { /* depolama kapalı */ }
}
/** Kapanışta kalan yedekleri taslaklara ekler, notsuz kapanmış belgelerin kopyalarını siler. */
export async function toparla() {
  const idler = [];
  try { for (let i = 0; i < localStorage.length; i += 1) if (localStorage.key(i).startsWith(ACIL)) idler.push(localStorage.key(i).slice(ACIL.length)); } catch { /* depolama kapalı */ }
  for (const id of idler) {
    const birak = await kilitle(id);
    if (!birak) continue; // sahibi açık; kendisi yazar
    try {
      const y = JSON.parse(localStorage.getItem(ACIL + id));
      if (y) {
        await islem(['taslak'], 'readwrite', async (t) => {
          const eski = await soz(t.get(id));
          const degisen = new Map(eski?.degisen || []);
          for (const [n, k] of y.degisiklik) if (k) degisen.set(n, k); else degisen.delete(n);
          await soz(t.put({ ...eski, ...y.kayit, id, surum: (eski?.surum || 0) + 1, adet: degisen.size, degisen: [...degisen] }));
        });
      }
      acilSil(id);
    } catch (e) { console.warn('Taslak yedeği eklenemedi:', e); } finally { birak(); }
  }
  for (const k of await islem(['taslak'], 'readonly', (t) => soz(t.getAll()))) {
    if (k.adet || (!navigator.locks && Date.now() - k.tarih < 864e5)) continue; // kilit yoksa açık olup olmadığı bilinmez
    const birak = await kilitle(k.id);
    if (birak) { await sil(k.id, k.surum).finally(birak); }
  }
}

// ---- açık belgenin taslağı ----
const ARA = 500; // iki yazma arası; kayıt büyükse uzar
const EN_UZUN = 1500;
export const yeniTaslakId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/**
 * kur() → { …bilgiler, degisen: [[id, kayıt]] }; durum(ad): 'yaziliyor' | 'kayitli' | 'bos' | 'hata' | 'ayrildi'
 * Değişiklik ilk fırsatta yazılır; aralıksız değişince de en geç ARA (büyük taslakta EN_UZUN) sonra.
 */
export class Yazici {
  constructor({ id, surum = 0, dosya, birak, kur, durum }) {
    Object.assign(this, { id, surum, dosya, birak, kur, durum, kirli: new Set(), yazilan: new Set(), son: -1e9, ara: ARA });
  }

  degisti(id) {
    this.kirli.add(id);
    this.planla();
  }

  planla() {
    this.durum('yaziliyor');
    this.zaman ||= setTimeout(() => this.yaz(), Math.max(0, this.son + this.ara - performance.now()));
  }

  /** Bekleyen her şeyi yazar; söz, son durum yazılınca (ya da hata bildirilince) biter. */
  yaz() {
    clearTimeout(this.zaman);
    this.zaman = null;
    this.tekrar = true;
    this.yazan ||= (async () => {
      while (this.tekrar) { this.tekrar = false; await this.birKez(); }
      this.yazan = null;
    })();
    return this.yazan;
  }

  async birKez() {
    this.yazilan = this.kirli;
    this.kirli = new Set();
    this.son = performance.now();
    const k = this.kur();
    try {
      await kaydiYaz({ ...k, id: this.id, surum: this.surum + 1, tarih: Date.now(), adet: k.degisen.length }, this.dosya);
      if (this.surum) this.ara = Math.min(EN_UZUN, Math.max(ARA, 4 * (performance.now() - this.son)));
      this.surum += 1;
      this.yazilan = new Set();
      if (!this.kirli.size) acilSil(this.id);
      this.durum(this.kirli.size ? 'yaziliyor' : k.degisen.length ? 'kayitli' : 'bos');
    } catch (e) {
      for (const x of this.yazilan) this.kirli.add(x);
      this.yazilan = new Set();
      if (!(e instanceof Cakisma)) { console.warn('Taslak yazılamadı:', e); this.durum('hata'); return; }
      acilSil(this.id);
      this.birak();
      this.id = yeniTaslakId();
      this.surum = 0;
      this.birak = await kilitle(this.id);
      for (const [x] of k.degisen) this.kirli.add(x);
      this.durum('ayrildi');
      this.tekrar = true;
    }
  }

  /** Uygulama gizleniyor ya da kapanıyor: önce eşzamanlı yedek, sonra veritabanı. */
  acil() {
    if (!this.kirli.size && !this.yazilan.size) return;
    const { degisen, ...kayit } = this.kur();
    const m = new Map(degisen);
    try {
      localStorage.setItem(ACIL + this.id, JSON.stringify({ kayit: { ...kayit, tarih: Date.now() }, degisiklik: [...new Set([...this.yazilan, ...this.kirli])].map((x) => [x, m.get(x) || null]) }));
    } catch { /* yer yok ya da depolama kapalı; veritabanı denenir */ }
    this.yaz();
  }

  /** Belge kapanıyor. Not yoksa kopya da silinir. */
  async kapat() {
    // Son yazma sürerken eklenen değişiklik de yazılır; depolama hata veriyorsa sonsuza dek denenmez
    for (let i = 0; i < 4 && (this.zaman || this.kirli.size || this.yazan); i += 1) await this.yaz();
    clearTimeout(this.zaman);
    try { if (!this.kur().degisen.length) { await sil(this.id, this.surum); } } catch (e) { console.warn('Taslak silinemedi:', e); }
    this.birak();
  }
}

/** Tarayıcıdan verinin yer açmak için silinmemesini ister (kesin güvence değildir). */
export const kalici = () => navigator.storage?.persist?.().catch(() => false);
