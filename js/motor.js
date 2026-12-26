// Worker'la konuşan taraf. Worker çökerse ya da iş iptal edilirse yenisi açılır; bekleyen
// diğer istekler yeniden gönderilir (her istek kendi dosyasını taşır).

export class Hata extends Error {
  constructor({ mesaj, tur, ayrinti, ek }) {
    super(mesaj);
    this.tur = tur;
    this.ayrinti = ayrinti;
    this.ek = ek;
  }
}
export class Iptal extends Error {}

class Motor {
  constructor(yol, tur) {
    this.yol = yol;
    this.tur = tur;
    this.no = 0;
    this.bekleyen = new Map();
    this.isci = null;
  }

  baslat() {
    const isci = new Worker(this.yol, { type: this.tur });
    this.isci = isci;
    this.hazir = false;
    isci.onmessage = ({ data }) => {
      if (this.isci !== isci) return;
      if (data.hazir) {
        this.hazir = true;
        for (const [no, b] of this.bekleyen) isci.postMessage({ no, is: b.is, veri: b.veri });
        return;
      }
      const b = this.bekleyen.get(data.no);
      if (!b) return;
      if (data.ilerleme) { b.ilerleme?.(...data.ilerleme); return; }
      this.bekleyen.delete(data.no);
      if (data.hata) {
        if (data.hata.ayrinti) console.warn('PDF motoru:', data.hata.ayrinti);
        b.ret(new Hata(data.hata));
        if (data.hata.oldu) this.yenile();
      } else b.coz(data.sonuc);
    };
    isci.onerror = (e) => {
      if (this.isci !== isci) return;
      e.preventDefault?.();
      const mesaj = this.hazir
        ? 'İşlem yarıda kaldı; bellek yetmemiş olabilir. Daha az sayfayla deneyin.'
        : 'PDF motoru yüklenemedi. İnternete bağlanıp sayfayı yenileyin.';
      const hepsi = [...this.bekleyen.values()];
      this.bekleyen.clear();
      this.kapat();
      for (const b of hepsi) b.ret(new Hata({ mesaj, tur: 'motor' }));
    };
  }

  kapat() {
    this.isci?.terminate();
    this.isci = null;
  }

  yenile() {
    this.kapat();
    if (this.bekleyen.size) this.baslat();
  }

  istek(is, veri, { ilerleme, sinyal } = {}) {
    return new Promise((coz, ret) => {
      if (sinyal?.aborted) { ret(new Iptal()); return; }
      const no = (this.no += 1);
      this.bekleyen.set(no, { is, veri, ilerleme, coz, ret });
      sinyal?.addEventListener('abort', () => {
        if (!this.bekleyen.delete(no)) return;
        ret(new Iptal());
        this.yenile(); // eşzamanlı WASM işi ancak worker kapatılarak durur
      }, { once: true });
      if (!this.isci) this.baslat();
      else if (this.hazir) this.isci.postMessage({ no, is, veri });
    });
  }
}

export const motor = new Motor(new URL('./isci.js', import.meta.url), 'module');
export const ocrMotor = new Motor(new URL('./ocr-isci.js', import.meta.url), 'classic');

let belgeNo = 0;
/** Seçilen PDF dosyasını açıp sayfa bilgisini okur. */
export async function belgeOku(dosya) {
  const b = { id: `b${(belgeNo += 1)}`, dosya };
  const bilgi = await motor.istek('bilgi', { belge: b });
  return { ...b, ad: dosya.name.normalize('NFC'), boyut: dosya.size, ...bilgi };
}
export const kimlik = ({ id, dosya }) => ({ id, dosya });
export function belgeBirak(b) {
  if (b && motor.isci) motor.istek('birak', { id: b.id }).catch(() => {});
}
