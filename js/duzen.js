// Sıralama, döndürme, silme ve geri al/yinele: "Birleştir ve Düzenle" ile "Resimden PDF" ortak kullanır.
import { el, simgeDugme } from './ui.js';
import { Izgara } from './izgara.js';

export class Duzen {
  /** secenek: Izgara seçenekleri + degisti(), ozet(ogeler, seciliSayisi) → [başlık, alt başlık] */
  constructor(secenek) {
    this.s = secenek;
    this.gecmis = [];
    this.ileri = [];
    this.izgara = new Izgara({
      ...secenek,
      secimDegisti: () => this.tazele(),
      tasi: (kimlikler, hedef) => this.tasi(kimlikler, hedef),
    });
    const i = this.izgara;
    this.d = {
      geri: simgeDugme('Geri al', 'geri_al', () => this.geriAl()),
      yinele: simgeDugme('Yinele', 'yinele', () => this.yinele()),
      sola: simgeDugme('Seçilenleri bir geri taşı', 'sola', () => this.kaydir(-1)),
      saga: simgeDugme('Seçilenleri bir ileri taşı', 'saga', () => this.kaydir(1)),
      donSol: simgeDugme('Sola 90° döndür', 'don_sol', () => this.dondur(-90)),
      donSag: simgeDugme('Sağa 90° döndür', 'don_sag', () => this.dondur(90)),
      sil: simgeDugme('Seçilenleri sil', 'cop', () => this.sil()),
    };
    this.baslik = el('b.kirp');
    this.altBaslik = el('span.soluk');
    const ayrac = () => el('span.ayrac');
    this.kok = el('.alan', {},
      el('.arac-cubuk', {},
        el('.dosya-bilgi', { role: 'status' }, el('div', {}, this.baslik, this.altBaslik)),
        el('.dugme-grup', {}, i.aralikDugme, i.tumuDugme, i.temizleDugme, i.kucukDugme, i.buyukDugme)),
      el('.arac-cubuk.ikinci', { role: 'toolbar', 'aria-label': 'Sayfa işlemleri' },
        this.d.geri, this.d.yinele, ayrac(), this.d.sola, this.d.saga, ayrac(), this.d.donSol, this.d.donSag, ayrac(), this.d.sil),
      i.kaydir, i.ipucu);
    this.kok.addEventListener('keydown', (e) => this.tus(e));
    this.tazele();
  }

  get ogeler() { return this.izgara.ogeler; }

  uygula(yeni, kaydet = true) {
    if (kaydet) {
      this.gecmis.push(this.ogeler);
      if (this.gecmis.length > 100) this.gecmis.shift();
      this.ileri = [];
    }
    this.izgara.ayarla(yeni);
    this.tazele();
    this.s.degisti();
  }

  sifirla() {
    this.gecmis = [];
    this.ileri = [];
    this.izgara.sec([], false);
    this.uygula([], false);
  }

  geriAl() {
    if (!this.gecmis.length) return;
    this.ileri.push(this.ogeler);
    this.uygula(this.gecmis.pop(), false);
  }

  yinele() {
    if (!this.ileri.length) return;
    this.gecmis.push(this.ogeler);
    this.uygula(this.ileri.pop(), false);
  }

  ekle(yeni) { this.uygula([...this.ogeler, ...yeni]); }

  /** Seçilenleri, listedeki sıralarını koruyarak hedef konuma taşır. */
  tasi(kimlikler, hedef) {
    const s = new Set(kimlikler);
    const once = this.ogeler.slice(0, hedef).filter((o) => !s.has(o.id));
    const sonra = this.ogeler.slice(hedef).filter((o) => !s.has(o.id));
    const yeni = [...once, ...this.ogeler.filter((o) => s.has(o.id)), ...sonra];
    if (yeni.some((o, i) => o !== this.ogeler[i])) this.uygula(yeni);
  }

  kaydir(yon) {
    const y = [...this.ogeler];
    const s = this.izgara.secili;
    const sira = yon < 0 ? [...y.keys()] : [...y.keys()].reverse();
    let oldu = false;
    for (const i of sira) {
      const j = i + yon;
      if (s.has(y[i].id) && j >= 0 && j < y.length && !s.has(y[j].id)) {
        [y[i], y[j]] = [y[j], y[i]];
        oldu = true;
      }
    }
    if (!oldu) return;
    this.uygula(y);
    const ilk = y.find((o) => s.has(o.id));
    this.izgara.kartlar.get(ilk.id).scrollIntoView({ block: 'nearest' });
  }

  dondur(aci) {
    const s = this.izgara.secili;
    if (s.size) this.uygula(this.ogeler.map((o) => (s.has(o.id) ? { ...o, don: ((o.don || 0) + aci + 360) % 360 } : o)));
  }

  sil() {
    const s = this.izgara.secili;
    if (s.size) this.uygula(this.ogeler.filter((o) => !s.has(o.id)));
  }

  tus(e) {
    const mod = e.ctrlKey || e.metaKey;
    const t = e.key.toLowerCase();
    if (mod && t === 'z') {
      if (e.shiftKey) this.yinele();
      else this.geriAl();
    } else if (mod && t === 'y') this.yinele();
    else if (e.key === 'Delete' || e.key === 'Backspace') this.sil();
    else if (e.altKey && e.key === 'ArrowLeft') this.kaydir(-1);
    else if (e.altKey && e.key === 'ArrowRight') this.kaydir(1);
    else return;
    e.preventDefault();
  }

  tazele() {
    const n = this.izgara.secili.size;
    for (const k of ['sola', 'saga', 'donSol', 'donSag', 'sil']) this.d[k].disabled = !n;
    this.izgara.temizleDugme.disabled = !n;
    this.izgara.tumuDugme.disabled = !this.ogeler.length || n === this.ogeler.length;
    this.izgara.aralikDugme.disabled = this.ogeler.length < 2;
    this.d.geri.disabled = !this.gecmis.length;
    this.d.yinele.disabled = !this.ileri.length;
    const [b, a] = this.s.ozet(this.ogeler, n);
    this.baslik.textContent = b;
    this.altBaslik.textContent = a;
  }
}
