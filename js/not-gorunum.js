// Not Al görüntüleyicisi: sayfaları gösterir, yakınlaştırır; kalem, parmak ve fareyi ayırt eder.
// Bellek: yalnız görünen sayfaların tuvali vardır; yakınlaşınca yalnız görünen bölge keskin çizilir.
import { el, tuvaleBas } from './ui.js';
import { notCiz, notKutusu, isabet, tasinmis, parcala, basincliKalinlik, sadelestir, FOSFOR_OPAK } from './not-geometri.js';

const ARA = 12;
const TABAN_PIKSEL = 2.6e6; // bütün sayfa tuvali
const DETAY_PIKSEL = 5.5e6; // yakınlaşınca görünen bölge
const EN_AZ = 0.2;
const EN_COK = 8;
const DOKUNMA = 7; // px: bundan az hareket dokunuş sayılır
const CIZER = new Set(['kalem', 'fosfor', 'silgi', 'vurgu', 'alti']);
const y2 = (v) => Math.round(v * 100) / 100;

/**
 * s: { sayfaCiz(no, gizli, olcek, bolge) → {w,h,piksel}, notlar(no) → [{id, not, ham}] (ham: PDF'in çizdiği),
 *   resim(id) → { boylar: [tuval, yarısı, …], kutu } | null: başka programın notunun özgün görünümü, gizli(no) → indeksler, ayar(arac) → {renk, kalinlik}, ekle(no, not), sil(ids, no), sec(id|null), degistir(id, not),
 *   dokun(arac, no, x, y), metinSec(no, p, q) → dörtlüler, kalemGeldi(), olcekDegisti(), sayfaDegisti(no), sayfaGorundu(no), hata(e) }
 */
export class NotGorunum {
  constructor(s) {
    this.s = s;
    this.arac = 'sec';
    this.parmakCiz = true;
    this.boyutlar = [];
    this.sayfalar = new Map(); // no → görünen sayfa kaydı
    this.olcek = 1;
    this.sigdir = true;
    this.secili = null;
    this.aktif = null;
    this.kalemZamani = -1e9;
    this.ic = el('.not-ic');
    this.kap = el('.not-kap', { tabIndex: 0, role: 'region', 'aria-label': 'Belge sayfaları' }, this.ic);
    this.canli = el('canvas.not-canli', { 'aria-hidden': 'true' });
    this.kok = el('.not-sahne', {}, this.kap, this.canli);
    this.secimKutu = el('.not-secim', { hidden: true }, el('i.tutamak', { hidden: true }));

    this.kap.addEventListener('scroll', () => this.kaydi(), { passive: true });
    for (const [ad, f] of [['pointerdown', 'bas'], ['pointermove', 'hareket'], ['pointerup', 'birak'], ['pointercancel', 'vazgec']]) this.kap.addEventListener(ad, (e) => this[f](e));
    this.kap.addEventListener('touchstart', (e) => this.dokunmaBas(e), { passive: false });
    this.kap.addEventListener('touchmove', (e) => this.dokunmaHareket(e), { passive: false });
    for (const ad of ['touchend', 'touchcancel']) this.kap.addEventListener(ad, (e) => { if (e.touches.length < 2) this.kistirBitir(); });
    for (const ad of ['gesturestart', 'gesturechange']) this.kap.addEventListener(ad, (e) => e.preventDefault()); // Safari sayfayı büyütmesin
    this.kap.addEventListener('contextmenu', (e) => e.preventDefault());
    this.kap.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      this.olcekle(this.olcek * Math.exp(-e.deltaY / 300), e.clientX, e.clientY);
    }, { passive: false });
    new ResizeObserver(() => this.boyutDegisti()).observe(this.kap);
  }

  // ---- yerleşim ----
  belge(boyutlar) {
    this.temizle();
    this.boyutlar = boyutlar;
    this.enGenis = Math.max(1, ...boyutlar.map((b) => b[0]));
    this.sigdir = true;
    this.ust = null;
    this.sonNo = 0;
    this.kap.scrollTop = 0;
    this.boyutDegisti();
  }

  temizle() {
    for (const no of [...this.sayfalar.keys()]) this.kaldir(no);
    this.boyutlar = [];
    this.secim(null);
    this.canliTemizle();
  }

  sigan() { return Math.max(EN_AZ, Math.min(2.5, (this.kap.clientWidth - 2 * ARA) / this.enGenis)); }

  boyutDegisti() {
    const { clientWidth: w, clientHeight: h } = this.kap;
    if (!w || !h || !this.boyutlar.length) return;
    const o = Math.min(devicePixelRatio || 1, 2);
    if (this.canli.width !== Math.round(w * o) || this.canli.height !== Math.round(h * o)) {
      this.canli.width = Math.round(w * o);
      this.canli.height = Math.round(h * o);
      this.canli.style.width = `${w}px`;
      this.canli.style.height = `${h}px`;
      this.canliOlcek = o;
    }
    const no = this.gorunenNo();
    const pay = this.ust ? (this.kap.scrollTop - this.ust[no]) / this.olcek : null;
    if (this.sigdir) this.olcek = this.sigan();
    this.yerlestir();
    this.kap.scrollTop = pay === null ? 0 : this.ust[no] + pay * this.olcek;
    this.kaydi();
    this.s.olcekDegisti();
  }

  yerlestir() {
    this.ust = [];
    let y = ARA;
    for (const [, h] of this.boyutlar) { this.ust.push(y); y += h * this.olcek + ARA; }
    this.icEn = Math.max(this.kap.clientWidth, this.enGenis * this.olcek + 2 * ARA);
    this.ic.style.width = `${this.icEn}px`;
    this.ic.style.height = `${y}px`;
    for (const k of this.sayfalar.values()) this.kaydiYerlestir(k);
    this.secimYerlestir();
  }

  sol(no) { return (this.icEn - this.boyutlar[no][0] * this.olcek) / 2; }

  kaydiYerlestir(k) {
    const [w, h] = this.boyutlar[k.no];
    Object.assign(k.el.style, { left: `${this.sol(k.no)}px`, top: `${this.ust[k.no]}px`, width: `${w * this.olcek}px`, height: `${h * this.olcek}px` });
    for (const t of [k.taban, k.detay]) {
      if (!t.bolge) continue;
      const [a, b, c, d] = t.bolge;
      Object.assign(t.tuval.style, { left: `${a * this.olcek}px`, top: `${b * this.olcek}px`, width: `${(c - a) * this.olcek}px`, height: `${(d - b) * this.olcek}px` });
    }
  }

  olcekle(o, cx, cy) {
    if (!this.boyutlar.length) return;
    const yeni = Math.max(EN_AZ, Math.min(EN_COK, o));
    const k = this.kap.getBoundingClientRect();
    const [x, y] = [(cx ?? k.left + k.width / 2) - k.left, (cy ?? k.top + k.height / 2) - k.top];
    const oran = yeni / this.olcek;
    const no = this.noBul(this.kap.scrollTop + y);
    const [sx, sy] = [this.kap.scrollLeft + x - this.sol(no), this.kap.scrollTop + y - this.ust[no]];
    this.sigdir = false;
    this.olcek = yeni;
    this.yerlestir();
    this.kap.scrollLeft = this.sol(no) + sx * oran - x;
    this.kap.scrollTop = this.ust[no] + sy * oran - y;
    this.kaydi();
    this.s.olcekDegisti();
  }

  genislet() { this.sigdir = true; this.boyutDegisti(); }

  noBul(y) {
    let [a, b] = [0, this.ust.length - 1];
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (this.ust[m] - ARA / 2 <= y) a = m;
      else b = m - 1;
    }
    return a;
  }

  gorunenNo() { return this.ust?.length === this.boyutlar.length ? this.noBul(this.kap.scrollTop + this.kap.clientHeight / 3) : 0; }

  git(no, y = 0) {
    this.kap.scrollTop = this.ust[no] - ARA + Math.max(0, y * this.olcek - this.kap.clientHeight / 3);
    this.kaydi();
  }

  // ---- görünen sayfalar ----
  kaydi() {
    if (!this.boyutlar.length || !this.kap.clientHeight) return;
    const [t, h] = [this.kap.scrollTop, this.kap.clientHeight];
    const pay = h * 0.6;
    const ilk = this.noBul(t - pay);
    const son = this.noBul(t + h + pay);
    for (const no of [...this.sayfalar.keys()]) if (no < ilk - 1 || no > son + 1) this.kaldir(no);
    for (let no = ilk; no <= son; no += 1) if (!this.sayfalar.has(no)) this.koy(no);
    const g = this.gorunenNo();
    if (g !== this.sonNo) { this.sonNo = g; this.s.sayfaDegisti(g); }
    this.isle();
    clearTimeout(this.durma);
    this.durma = setTimeout(() => this.isle(true), 140);
  }

  koy(no) {
    const kat = (sinif) => ({ tuval: el(`canvas.${sinif}`, { width: 0, height: 0 }), alt: null, bolge: null, olcek: 0, istenen: 0, surum: 0 });
    const k = { no, taban: kat('taban'), detay: kat('detay') };
    k.el = el('.not-sayfa', { role: 'img', 'aria-label': `Sayfa ${no + 1}` }, k.taban.tuval, k.detay.tuval);
    this.sayfalar.set(no, k);
    this.kaydiYerlestir(k);
    this.ic.append(k.el);
    if (this.secili?.no === no) k.el.append(this.secimKutu);
    this.s.sayfaGorundu(no);
  }

  kaldir(no) {
    const k = this.sayfalar.get(no);
    for (const t of [k.taban, k.detay]) this.bosalt(t);
    k.el.remove();
    this.sayfalar.delete(no);
  }

  bosalt(t) { // iPad'de tuval belleği hemen geri verilir
    for (const c of [t.tuval, t.alt]) if (c) { c.width = 0; c.height = 0; }
    t.alt = null;
    t.bolge = null;
    t.istenen += 1;
  }

  /** Ekranda görünen bölge (sayfa noktası) ya da null */
  gorunenBolge(no) {
    const [w, h] = this.boyutlar[no];
    const [x, y] = [this.kap.scrollLeft - this.sol(no), this.kap.scrollTop - this.ust[no]];
    const b = [x, y, x + this.kap.clientWidth, y + this.kap.clientHeight].map((v) => v / this.olcek);
    const r = [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(w, b[2]), Math.min(h, b[3])];
    return r[2] > r[0] && r[3] > r[1] ? r : null;
  }

  sonraki() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const liste = [...this.sayfalar.values()].map((k) => ({ k, g: this.gorunenBolge(k.no) }));
    liste.sort((a, b) => !!b.g - !!a.g || Math.abs(a.k.no - (this.sonNo || 0)) - Math.abs(b.k.no - (this.sonNo || 0)));
    for (const { k } of liste) {
      const [w, h] = this.boyutlar[k.no];
      const o = Math.min(this.olcek * dpr, Math.sqrt(TABAN_PIKSEL / (w * h)));
      const t = k.taban;
      if (!t.bolge || t.kirli || (this.durdu && (t.olcek < o * 0.85 || t.olcek > o * 2))) return { k, t, olcek: o, bolge: [0, 0, w, h] };
    }
    if (!this.durdu) return null;
    for (const { k, g } of liste) {
      const t = k.detay;
      if (!g || this.olcek * dpr < k.taban.olcek * 1.15) { if (t.bolge) this.bosalt(t); continue; }
      const kapsar = t.bolge && g.every((v, i) => (i < 2 ? t.bolge[i] <= v + 0.5 : t.bolge[i] >= v - 0.5));
      if (kapsar && !t.kirli && Math.abs(t.olcek / t.hedef - 1) < 0.01 && Math.abs(t.hedefOlcek / this.olcek - 1) < 0.05) continue;
      const [w, h] = this.boyutlar[k.no];
      const [px, py] = [(g[2] - g[0]) * 0.12, (g[3] - g[1]) * 0.12];
      const bolge = [Math.max(0, g[0] - px), Math.max(0, g[1] - py), Math.min(w, g[2] + px), Math.min(h, g[3] + py)];
      const olcek = Math.min(this.olcek * dpr, Math.sqrt(DETAY_PIKSEL / ((bolge[2] - bolge[0]) * (bolge[3] - bolge[1]))));
      t.hedef = olcek;
      t.hedefOlcek = this.olcek;
      return { k, t, olcek, bolge };
    }
    return null;
  }

  async isle(durdu = false) {
    this.durdu = durdu;
    if (this.mesgul) return;
    this.mesgul = true;
    try {
      for (let is = this.sonraki(); is; is = this.sonraki()) {
        const { k, t, olcek, bolge } = is;
        const no = (t.istenen += 1);
        t.kirli = false;
        const g = await this.s.sayfaCiz(k.no, this.s.gizli(k.no), olcek, bolge);
        if (this.sayfalar.get(k.no) !== k || t.istenen !== no) continue;
        t.alt ||= document.createElement('canvas');
        tuvaleBas(t.alt, g);
        t.tuval.width = g.w;
        t.tuval.height = g.h;
        t.bolge = bolge.map((v) => Math.round(v * olcek) / olcek);
        t.olcek = olcek;
        this.katmanCiz(k.no, t);
        this.kaydiYerlestir(k);
        k.el.classList.add('dolu');
      }
    } catch (e) { this.s.hata(e); } finally { this.mesgul = false; }
  }

  katmanCiz(no, t) {
    if (!t.alt) return;
    const c = t.tuval.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(t.alt, 0, 0);
    c.setTransform(t.olcek, 0, 0, t.olcek, -t.bolge[0] * t.olcek, -t.bolge[1] * t.olcek);
    for (const { id, not, ham } of this.s.notlar(no)) if (!ham && id !== this.haric) this.ciz(c, id, not);
  }

  /** Başka programın notu, biçimi değişmedikçe kendi görünümüyle çizilir. */
  ciz(c, id, not) {
    const r = not.ozgun && this.s.resim(id);
    if (!r) { if (!not.ozgun || not.cizgi) notCiz(c, not); return; }
    const [a, b, x, y] = r.kutu;
    const px = (x - a) * c.getTransform().a;
    const tuval = r.boylar.findLast((t) => t.width >= px) || r.boylar[0]; // çok küçültünce ince yazı kopuyor
    c.drawImage(tuval, a + not.ozgun[0], b + not.ozgun[1], x - a, y - b);
  }

  /** Sayfanın notları değişti. tabanDa: PDF'in kendi çizdiği açıklamalar da değişti. */
  notDegisti(no, tabanDa) {
    const k = this.sayfalar.get(no);
    if (!k) return;
    for (const t of [k.taban, k.detay]) {
      if (tabanDa && t.bolge) t.kirli = true;
      this.katmanCiz(no, t);
    }
    if (tabanDa) this.isle(true);
    this.secimYerlestir();
  }

  // ---- seçim kutusu ----
  secim(no, id, not) {
    this.secili = not ? { no, id, not } : null;
    if (not) this.sayfalar.get(no)?.el.append(this.secimKutu);
    this.secimKutu.hidden = !not;
    this.secimKutu.querySelector('.tutamak').hidden = not?.tur !== 'metin' || not.sabit;
    this.secimYerlestir();
  }

  secimYerlestir(not = this.secili?.not) {
    if (!not) return;
    const k = notKutusu(not);
    const p = 4 / this.olcek;
    const [a, b, c, d] = [k[0] - p, k[1] - p, k[2] + p, k[3] + p].map((v) => v * this.olcek);
    Object.assign(this.secimKutu.style, { left: `${a}px`, top: `${b}px`, width: `${c - a}px`, height: `${d - b}px` });
  }

  // ---- işaretçi ----
  yer(e, no) {
    const r = this.kap.getBoundingClientRect();
    const [X, Y] = [e.clientX - r.left - this.kap.clientLeft + this.kap.scrollLeft, e.clientY - r.top - this.kap.clientTop + this.kap.scrollTop];
    const s = no ?? this.noBul(Y);
    const [w, h] = this.boyutlar[s];
    const [x, y] = [(X - this.sol(s)) / this.olcek, (Y - this.ust[s]) / this.olcek];
    return { no: s, x: Math.max(0, Math.min(w, x)), y: Math.max(0, Math.min(h, y)), icinde: x >= 0 && y >= 0 && x <= w && y <= h };
  }

  /** Bu işaretçi seçili araçla çizer mi? Kalem ve fare her zaman, parmak yalnız “Parmakla çiz” açıkken. */
  cizer(tur) { return CIZER.has(this.arac) && (tur !== 'touch' || this.parmakCiz); }

  avuc() { return this.aktif?.tip === 'pen' || performance.now() - this.kalemZamani < 350; }

  aracAyarla(a) {
    this.arac = a;
    this.dokunmaAyarla();
  }

  dokunmaAyarla() { this.kap.classList.toggle('parmak', this.cizer('touch')); this.kap.dataset.arac = this.arac; }

  bas(e) {
    if (!this.boyutlar.length || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.pointerType === 'pen') {
      this.kalemZamani = performance.now();
      this.s.kalemGeldi();
      if (this.aktif && this.aktif.tip !== 'pen') this.vazgec(); // avuç önce değmişse iz silinir
      this.kistirBitir(); // avucun iki noktası “iki parmak” sanılmış olabilir
    }
    if (this.aktif || this.kistir || (e.pointerType === 'touch' && this.avuc())) return;
    const p = this.yer(e);
    const a = { id: e.pointerId, tip: e.pointerType, no: p.no, bx: e.clientX, by: e.clientY, x: p.x, y: p.y, arac: this.arac };
    if (this.arac === 'sec') {
      const s = this.secili;
      const r = 14 / this.olcek;
      if (s && s.no === p.no && s.not.tur === 'metin' && !s.not.sabit && Math.abs(p.x - s.not.kutu[2]) < r && Math.abs(p.y - (s.not.kutu[1] + s.not.kutu[3]) / 2) < r * 1.6) a.is = 'boy';
      else if (s && s.no === p.no && !s.not.dortlu && isabet(s.not, p.x, p.y, 8 / this.olcek)) a.is = 'tasi';
      else a.is = 'dokun';
    } else if (this.cizer(e.pointerType)) {
      if (!p.icinde) return;
      a.is = 'ciz';
    } else a.is = 'dokun';
    this.aktif = a;
    this.tutuldu = a.is !== 'dokun';
    if (this.tutuldu) {
      try { this.kap.setPointerCapture(e.pointerId); } catch { /* işaretçi çoktan kalktı */ }
      if (e.pointerType === 'pen') this.kap.classList.add('kilitli');
      if (e.pointerType === 'mouse') e.preventDefault();
      this.kap.focus({ preventScroll: true });
    }
    if (a.is === 'ciz') this.cizBas(a, e);
  }

  hareket(e) {
    const a = this.aktif;
    if (e.pointerType === 'pen') this.kalemZamani = performance.now();
    if (!a || a.id !== e.pointerId) return;
    if (a.is === 'dokun') {
      if (Math.hypot(e.clientX - a.bx, e.clientY - a.by) > DOKUNMA) this.aktif = null;
      return;
    }
    const ara = e.getCoalescedEvents?.() || [];
    if (a.is === 'ciz') this.cizHareket(a, ara.length ? ara : [e]);
    else this.tasiHareket(a, e);
  }

  birak(e) {
    const a = this.aktif;
    if (!a || a.id !== e.pointerId) return;
    this.bitir();
    if (a.is === 'dokun') {
      if (this.arac !== 'sec' && e.pointerType === 'touch' && !this.parmakCiz) {
        if (CIZER.has(this.arac)) return;
      }
      const p = this.yer(e);
      if (this.arac === 'sec') this.sec(p);
      else if (p.icinde) this.s.dokun(this.arac, p.no, p.x, p.y);
    } else if (a.is === 'ciz') this.cizBitir(a);
    else this.tasiBitir(a);
  }

  vazgec(e) {
    const a = this.aktif;
    if (!a || (e && a.id !== e.pointerId)) return;
    // Sistem çizgiyi keserse (ör. bildirim) o ana kadarki iz kaybolmaz; iki parmağa dönüşürse atılır.
    if (e && a.tip === 'pen' && a.is === 'ciz') { this.bitir(); this.cizBitir(a); return; }
    this.bitir();
    this.canliTemizle();
    if (a.silinen?.length) this.s.silBitti();
    if (this.haric) { this.haric = null; this.notDegisti(a.no); }
    this.secimYerlestir();
  }

  bitir() {
    if (this.aktif?.tip === 'pen') this.kalemZamani = performance.now();
    this.aktif = null;
    this.tutuldu = false;
    this.kap.classList.remove('kilitli');
  }

  sec({ no, x, y }) {
    const l = this.s.notlar(no);
    const r = 10 / this.olcek;
    for (let i = l.length - 1; i >= 0; i -= 1) if (isabet(l[i].not, x, y, r)) { this.s.sec(no, l[i].id); return; }
    this.s.sec(null);
  }

  // ---- çizim ----
  basinc(e, a) {
    if (e.pointerType !== 'pen' || !(e.pressure > 0)) return 0.5;
    const p = Math.min(1, e.pressure ** 0.65); // kalemin hafif basışları da ayırt edilsin
    a.sonBasinc = a.sonBasinc === undefined ? p : a.sonBasinc * 0.6 + p * 0.4;
    return a.sonBasinc;
  }

  canliHazirla(no) {
    const c = this.canli.getContext('2d');
    const o = this.canliOlcek;
    c.setTransform(o * this.olcek, 0, 0, o * this.olcek, o * (this.sol(no) - this.kap.scrollLeft), o * (this.ust[no] - this.kap.scrollTop));
    return c;
  }

  canliTemizle() {
    const c = this.canli.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canli.width, this.canli.height);
    this.canli.classList.remove('carp');
  }

  cizBas(a, e) {
    a.ayar = { ...this.s.ayar(this.arac) };
    a.nokta = [];
    if (this.arac === 'silgi') a.silinen = [];
    if (this.arac === 'fosfor' || this.arac === 'vurgu') this.canli.classList.add('carp');
    this.cizHareket(a, [e]);
  }

  cizHareket(a, olaylar) {
    for (const o of olaylar) {
      const p = this.yer(o, a.no);
      const son = a.nokta.at(-1);
      if (son && Math.hypot(p.x - son[0], p.y - son[1]) * this.olcek < 0.4) continue;
      a.nokta.push([y2(p.x), y2(p.y), y2(this.basinc(o, a))]);
    }
    if (a.arac === 'kalem') this.kalemCiz(a);
    else if (a.arac === 'fosfor') this.fosforCiz(a);
    else if (a.arac === 'silgi') this.silgi(a);
    else this.metinSec(a);
  }

  /** Yalnız yeni parçayı çizer; gecikme en aza iner. */
  kalemCiz(a) {
    const n = a.nokta;
    const bas = a.cizilen || 0;
    if (n.length < 2 && bas) return;
    const c = this.canliHazirla(a.no);
    c.lineCap = 'round';
    c.strokeStyle = a.ayar.renk;
    let onceki = a.uc || n[0];
    for (let i = Math.max(1, bas); i < n.length; i += 1) {
      const orta = [(n[i - 1][0] + n[i][0]) / 2, (n[i - 1][1] + n[i][1]) / 2];
      c.lineWidth = basincliKalinlik(a.ayar.kalinlik, n[i - 1][2]);
      c.beginPath();
      c.moveTo(onceki[0], onceki[1]);
      c.quadraticCurveTo(n[i - 1][0], n[i - 1][1], orta[0], orta[1]);
      c.stroke();
      onceki = orta;
    }
    a.uc = onceki;
    a.cizilen = n.length;
  }

  fosforCiz(a) {
    if (a.bekler) return;
    a.bekler = requestAnimationFrame(() => {
      a.bekler = 0;
      if (this.aktif !== a) return;
      const c0 = this.canli.getContext('2d');
      c0.setTransform(1, 0, 0, 1, 0, 0);
      c0.clearRect(0, 0, this.canli.width, this.canli.height);
      const c = this.canliHazirla(a.no);
      Object.assign(c, { lineCap: 'round', lineJoin: 'round', strokeStyle: a.ayar.renk, lineWidth: a.ayar.kalinlik, globalAlpha: FOSFOR_OPAK });
      c.beginPath();
      c.moveTo(a.nokta[0][0], a.nokta[0][1]);
      parcala(a.nokta, (_, d, b) => c.quadraticCurveTo(d[0], d[1], b[0], b[1]));
      c.stroke();
      c.globalAlpha = 1;
    });
  }

  silgi(a) {
    const r = 9 / this.olcek;
    const bas = Math.max(0, (a.silBas || 1) - 1);
    const yeni = [];
    for (const { id, not } of this.s.notlar(a.no)) {
      if (not.kutu) continue; // metin kutusu ve yapışkan not seçilerek silinir
      const n = a.nokta;
      let degdi = false;
      for (let i = bas; i < n.length && !degdi; i += 1) {
        const [p, q] = [n[Math.max(0, i - 1)], n[i]];
        const adim = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / r));
        for (let t = 0; t <= adim && !degdi; t += 1) degdi = isabet(not, p[0] + ((q[0] - p[0]) * t) / adim, p[1] + ((q[1] - p[1]) * t) / adim, r);
      }
      if (degdi) yeni.push(id);
    }
    a.silBas = a.nokta.length;
    if (yeni.length) { a.silinen.push(...yeni); this.s.sil(yeni, a.no); }
  }

  async metinSec(a) {
    a.yeni = true;
    if (a.sorgu) return;
    a.sorgu = (async () => {
      while (a.yeni) {
        a.yeni = false;
        const son = a.nokta.at(-1);
        a.dortlu = await this.s.metinSec(a.no, a.nokta[0].slice(0, 2), son.slice(0, 2));
        if (this.aktif === a) {
          this.canliTemizle();
          this.canli.classList.toggle('carp', a.arac === 'vurgu');
          if (a.dortlu.length) notCiz(this.canliHazirla(a.no), { tur: a.arac, renk: a.ayar.renk, dortlu: a.dortlu });
        }
      }
    })().catch((e) => { a.dortlu = []; this.s.hata(e); });
    await a.sorgu;
    a.sorgu = null;
  }

  async cizBitir(a) {
    const { renk, kalinlik } = a.ayar;
    if (a.arac === 'kalem' || a.arac === 'fosfor') {
      if (a.bekler) cancelAnimationFrame(a.bekler);
      this.s.ekle(a.no, { tur: a.arac, renk, kalinlik, cizgi: [sadelestir(a.nokta, Math.min(0.25, 0.35 / this.olcek))] });
      this.canliTemizle();
    } else if (a.arac === 'silgi') {
      if (a.silinen.length) this.s.silBitti();
    } else {
      while (a.sorgu) await a.sorgu;
      this.canliTemizle();
      this.s.metinSecildi(a.no, a.arac, renk, a.dortlu || []);
    }
  }

  // ---- seçileni taşıma, metin kutusunu genişletme ----
  tasiHareket(a, e) {
    const s = this.secili;
    if (!s) return;
    const [dx, dy] = [(e.clientX - a.bx) / this.olcek, (e.clientY - a.by) / this.olcek];
    if (!a.basladi) {
      if (Math.hypot(e.clientX - a.bx, e.clientY - a.by) < DOKUNMA) return;
      a.basladi = true;
      this.haric = s.id;
      this.notDegisti(a.no);
    }
    if (a.is === 'boy') a.sonuc = this.s.genislikVer(s.not, Math.max(40, s.not.kutu[2] + dx - s.not.kutu[0]));
    else {
      const [w, h] = this.boyutlar[a.no];
      const k = notKutusu(s.not);
      const sinir = (d, alt, ust) => Math.max(Math.min(0, alt), Math.min(Math.max(0, ust), d));
      a.sonuc = tasinmis(s.not, sinir(dx, -k[0], w - k[2]), sinir(dy, -k[1], h - k[3]));
    }
    this.canliTemizle();
    this.ciz(this.canliHazirla(a.no), s.id, a.sonuc);
    this.secimYerlestir(a.sonuc);
  }

  tasiBitir(a) {
    this.haric = null;
    this.canliTemizle();
    if (!a.basladi) { if (a.is === 'tasi') this.s.dokunuldu(this.secili); return; }
    if (a.sonuc && this.secili) this.s.degistir(this.secili.id, a.sonuc);
    else this.notDegisti(a.no);
  }

  // ---- iki parmak ----
  dokunmaBas(e) {
    const t = [...e.touches];
    const kalem = [...e.changedTouches].some((x) => x.touchType === 'stylus');
    if (kalem) { if (this.arac !== 'sec' || this.tutuldu) e.preventDefault(); return; }
    if (this.avuc()) { e.preventDefault(); return; }
    if (t.length === 2) {
      e.preventDefault();
      this.vazgec();
      this.kistir = { u: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), olcek: this.olcek, x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 };
    } else if (this.tutuldu || this.cizer('touch')) e.preventDefault();
  }

  kistirBitir() {
    if (this.kistir?.bekler) cancelAnimationFrame(this.kistir.bekler);
    this.kistir = null;
  }

  dokunmaHareket(e) {
    if (this.tutuldu || this.aktif?.tip === 'pen') { e.preventDefault(); return; }
    const k = this.kistir;
    if (!k || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const [a, b] = e.touches;
    k.yeni = [Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2];
    k.bekler ||= requestAnimationFrame(() => {
      k.bekler = 0;
      const [u, x, y] = k.yeni;
      this.kap.scrollLeft -= x - k.x;
      this.kap.scrollTop -= y - k.y;
      k.x = x;
      k.y = y;
      const o = k.olcek * (u / k.u);
      if (Math.abs(o / this.olcek - 1) > 0.004) this.olcekle(o, x, y);
    });
  }
}
