// Sayfa ızgarası: tembel küçük resimler, dokunarak seçme, aralık modu, sürükleyerek sıralama.
import { el, dugme, simgeDugme } from './ui.js';
import { ikon } from './ikonlar.js';

const BOYLAR = [104, 140, 180, 240];
const UZUN_BASMA = 320; // ms
const KUTU_ORAN = 1 / 1.3;

/**
 * secenek: { ad, ciz(oge, en) → Promise<{w,h,piksel}|CanvasImageSource>, oran(oge) → w/h (dönüşsüz),
 *   altyazi(oge, i), secimDegisti(), tasi(kimlikler, hedefSira)?, ipucu }
 */
export class Izgara {
  constructor(secenek) {
    this.s = secenek;
    this.ogeler = [];
    this.kartlar = new Map(); // id → kart
    this.secili = new Set();
    this.son = null; // Shift ve ok tuşları için son dokunulan
    this.aralikBas = undefined; // undefined: kapalı, null: ilk sayfa bekleniyor, id: son sayfa bekleniyor
    this.kilitli = false;
    this.boy = innerWidth < 600 ? 0 : 1;
    this.kuyruk = new Set();
    this.calisan = 0;

    this.liste = el('.izgara', { role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': secenek.ad });
    this.gosterge = el('.birak-cizgi', { hidden: true });
    this.kaydir = el('.kaydir', {}, this.liste, this.gosterge);
    this.ipucu = el('p.ipucu', { role: 'status' }, secenek.ipucu);
    this.aralikDugme = dugme('Aralık', 'aralik', () => this.aralikModu(this.aralikBas === undefined), 'dar-simge');
    this.aralikDugme.setAttribute('aria-pressed', 'false');
    this.tumuDugme = dugme('Tümü', 'tumu', () => this.sec(this.ogeler.map((o) => o.id)), 'dar-simge');
    this.tumuDugme.setAttribute('aria-label', 'Tümünü seç');
    this.temizleDugme = dugme('Temizle', 'hicbiri', () => this.sec([]), 'dar-simge');
    this.temizleDugme.setAttribute('aria-label', 'Seçimi temizle');
    this.kucukDugme = simgeDugme('Küçük resimleri küçült', 'kucuk', () => this.boyDegis(-1));
    this.buyukDugme = simgeDugme('Küçük resimleri büyüt', 'buyuk', () => this.boyDegis(1));

    this.gozcu = new IntersectionObserver((g) => {
      for (const x of g) {
        x.target.gorunur = x.isIntersecting;
        if (x.isIntersecting) this.iste(x.target);
        else this.bosalt(x.target);
      }
    }, { root: this.kaydir, rootMargin: '300px 0px' });

    this.liste.addEventListener('click', (e) => this.tikla(e));
    this.liste.addEventListener('keydown', (e) => this.tus(e));
    this.liste.addEventListener('contextmenu', (e) => { if (this.s.tasi) e.preventDefault(); });
    if (secenek.tasi) this.surukleKur();
    this.boyDegis(0);
  }

  // ---- içerik ----
  ayarla(ogeler) {
    this.ogeler = ogeler;
    const kalan = new Set(ogeler.map((o) => o.id));
    for (const [id, k] of this.kartlar) {
      if (!kalan.has(id)) {
        this.gozcu.unobserve(k);
        this.bosalt(k);
        k.remove();
        this.kartlar.delete(id);
        this.secili.delete(id);
      }
    }
    if (!kalan.has(this.son)) this.son = null;
    ogeler.forEach((o, i) => {
      let k = this.kartlar.get(o.id);
      if (!k) {
        k = this.kartYap(o);
        this.kartlar.set(o.id, k);
      }
      k.oge = o;
      if (this.liste.children[i] !== k) this.liste.insertBefore(k, this.liste.children[i] || null);
      this.kartTazele(k, i);
      this.gozcu.observe(k);
    });
    if (this.aralikBas !== undefined) this.aralikModu(false);
    this.odakAyarla();
  }

  kartYap(o) {
    const k = el('.kart', { role: 'option', tabIndex: -1 },
      el('.kutucuk', {}, el('canvas', { width: 0, height: 0 })),
      el('span.tik-isaret', {}, ikon('tik', 16)),
      el('.kart-alt', {}, el('b'), el('small'), this.s.tasi && el('span.tutamac', {}, ikon('tutamac', 20))));
    k.dataset.id = o.id;
    return k;
  }

  kartTazele(k, i) {
    const o = k.oge;
    const { no = String(i + 1), alt = '', etiket = `Sayfa ${i + 1}` } = this.s.altyazi(o, i);
    k.querySelector('b').textContent = no;
    k.querySelector('small').textContent = alt;
    k.classList.toggle('tek-sira', !alt);
    k.setAttribute('aria-label', `${etiket}${alt ? `, ${alt}` : ''}${o.don ? `, ${o.don}° döndürülmüş` : ''}`);
    this.secimYaz(k);
    const t = k.querySelector('canvas');
    const yan = (o.don || 0) % 180 !== 0;
    const r = yan ? 1 / this.s.oran(o) : this.s.oran(o); // görünen en/boy
    const [en, boy] = r > KUTU_ORAN ? [1, KUTU_ORAN / r] : [r / KUTU_ORAN, 1];
    const [we, he] = yan ? [boy / KUTU_ORAN, en * KUTU_ORAN] : [en, boy];
    t.style.width = `${we * 100}%`;
    t.style.height = `${he * 100}%`;
    t.style.transform = `translate(-50%, -50%) rotate(${o.don || 0}deg)`;
  }

  secimYaz(k) {
    const s = this.secili.has(k.dataset.id);
    k.classList.toggle('secili', s);
    k.setAttribute('aria-selected', String(s));
    k.classList.toggle('aralik-bas', this.aralikBas === k.dataset.id);
  }

  // ---- küçük resimler ----
  iste(k) {
    const t = k.querySelector('canvas');
    const en = Math.round(t.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (!en || (t.width && t.width >= en * 0.8 && t.width <= en * 2)) return;
    k.en = en;
    this.kuyruk.add(k);
    this.isle();
  }

  bosalt(k) {
    this.kuyruk.delete(k);
    const t = k.querySelector('canvas');
    if (t.width) { t.width = 0; t.height = 0; } // iPad'de tuval belleğini hemen bırakır
    k.classList.remove('dolu', 'resim-yok');
  }

  isle() {
    while (this.calisan < 2 && this.kuyruk.size) {
      const k = this.kuyruk.values().next().value;
      this.kuyruk.delete(k);
      this.calisan += 1;
      this.s.ciz(k.oge, k.en).then((g) => {
        if (!k.gorunur || !k.isConnected) return;
        const t = k.querySelector('canvas');
        if (g.piksel) {
          t.width = g.w;
          t.height = g.h;
          t.getContext('2d').putImageData(new ImageData(g.piksel, g.w, g.h), 0, 0);
        } else {
          t.width = g.width;
          t.height = g.height;
          t.getContext('2d').drawImage(g, 0, 0);
          g.width = 0;
        }
        k.classList.add('dolu');
      }).catch(() => k.classList.add('resim-yok')).finally(() => { this.calisan -= 1; this.isle(); });
    }
  }

  tazele() { for (const k of this.kartlar.values()) if (k.gorunur) this.iste(k); }

  boyDegis(yon) {
    this.boy = Math.min(BOYLAR.length - 1, Math.max(0, this.boy + yon));
    this.liste.style.setProperty('--kart', `${BOYLAR[this.boy]}px`);
    this.kucukDugme.disabled = this.boy === 0;
    this.buyukDugme.disabled = this.boy === BOYLAR.length - 1;
    if (yon) requestAnimationFrame(() => this.tazele());
  }

  // ---- seçim ----
  sec(kimlikler, bildirme = true) {
    this.secili = new Set(kimlikler);
    for (const k of this.kartlar.values()) this.secimYaz(k);
    if (bildirme) this.s.secimDegisti();
  }

  sirayla() { return this.ogeler.filter((o) => this.secili.has(o.id)); }

  sira(id) { return this.ogeler.findIndex((o) => o.id === id); }

  aradakiler(a, b) {
    const [i, j] = [this.sira(a), this.sira(b)].sort((x, y) => x - y);
    return this.ogeler.slice(i, j + 1).map((o) => o.id);
  }

  aralikModu(acik) {
    this.aralikBas = acik ? null : undefined;
    this.aralikDugme.setAttribute('aria-pressed', String(acik));
    this.ipucu.classList.toggle('canli', acik);
    this.ipucu.textContent = acik ? 'Aralığın ilk sayfasına dokunun.' : this.s.ipucu;
    for (const k of this.kartlar.values()) this.secimYaz(k);
  }

  sayfayaBas(id, shift) {
    if (this.kilitli) return;
    if (this.aralikBas === null) {
      this.aralikBas = id;
      this.son = id;
      this.ipucu.textContent = `${this.sira(id) + 1} seçildi. Şimdi aralığın son sayfasına dokunun.`;
      this.secimYaz(this.kartlar.get(id));
      return;
    }
    if (this.aralikBas !== undefined) {
      const ara = this.aradakiler(this.aralikBas, id);
      this.aralikModu(false);
      this.son = id;
      this.sec([...this.secili, ...ara]);
      return;
    }
    const yeni = new Set(this.secili);
    if (shift && this.son) for (const x of this.aradakiler(this.son, id)) yeni.add(x);
    else if (!yeni.delete(id)) yeni.add(id);
    this.son = id;
    this.sec(yeni);
  }

  tikla(e) {
    if (this.tiklamaYut) { this.tiklamaYut = false; return; }
    const k = e.target.closest('.kart');
    if (!k) return;
    this.odakla(k, false);
    this.sayfayaBas(k.dataset.id, e.shiftKey);
  }

  // ---- klavye ----
  odakAyarla() {
    const v = this.liste.querySelector('.kart[tabindex="0"]');
    if (!v && this.liste.firstChild) this.liste.firstChild.tabIndex = 0;
  }

  odakla(k, kaydir = true) {
    for (const x of this.liste.querySelectorAll('.kart[tabindex="0"]')) x.tabIndex = -1;
    k.tabIndex = 0;
    k.focus({ preventScroll: !kaydir });
    if (kaydir) k.scrollIntoView({ block: 'nearest' });
  }

  sutun() { return getComputedStyle(this.liste).gridTemplateColumns.split(' ').length; }

  tus(e) {
    const k = e.target.closest('.kart');
    if (!k) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      if (!this.kilitli) this.sec(this.ogeler.map((o) => o.id));
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      this.sayfayaBas(k.dataset.id, e.shiftKey);
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const adim = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -this.sutun(), ArrowDown: this.sutun(), Home: -1e9, End: 1e9 }[e.key];
    if (!adim) return;
    e.preventDefault();
    const i = this.sira(k.dataset.id) + adim;
    const hedef = this.ogeler[Math.min(this.ogeler.length - 1, Math.max(0, i))];
    if (hedef && (Math.abs(adim) > 1e6 || (i >= 0 && i < this.ogeler.length))) this.odakla(this.kartlar.get(hedef.id));
  }

  // ---- sürükleme (parmak: tutamaç ya da uzun basma; kalem ve fare aynı) ----
  surukleKur() {
    const L = this.liste;
    let bas = null;
    const vazgec = () => { clearTimeout(bas?.zaman); bas = null; };

    L.addEventListener('pointerdown', (e) => {
      const k = e.target.closest('.kart');
      if (!k || e.button !== 0 || this.surukle || !e.isPrimary) return;
      this.tiklamaYut = false;
      bas = { k, id: e.pointerId, x: e.clientX, y: e.clientY, fare: e.pointerType === 'mouse', tut: !!e.target.closest('.tutamac') };
      if (!bas.fare && !bas.tut) bas.zaman = setTimeout(() => { if (bas) this.surukleBasla(bas); }, UZUN_BASMA);
    });
    L.addEventListener('pointermove', (e) => {
      if (this.surukle) {
        if (e.pointerId === this.surukle.pid) this.surukleOynat(e.clientX, e.clientY);
        return;
      }
      if (!bas || e.pointerId !== bas.id) return;
      const yol = Math.hypot(e.clientX - bas.x, e.clientY - bas.y);
      if (bas.fare || bas.tut) {
        if (yol > 5) { this.surukleBasla(bas); if (this.surukle) this.surukleOynat(e.clientX, e.clientY); }
      } else if (yol > 10) vazgec(); // kaydırma
    });
    L.addEventListener('pointerup', (e) => {
      vazgec();
      if (this.surukle?.pid === e.pointerId) this.surukleBitir(true);
    });
    L.addEventListener('pointercancel', () => { vazgec(); if (this.surukle) this.surukleBitir(false); });
    // Uzun basmadan sonra sayfanın kaymasını yalnız touchmove engelleyebilir (Safari)
    L.addEventListener('touchmove', (e) => { if (this.surukle) e.preventDefault(); }, { passive: false });
    L.addEventListener('dragstart', (e) => e.preventDefault());
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.surukle) this.surukleBitir(false); });
    this.basmaBitti = vazgec;
  }

  surukleBasla(b) {
    clearTimeout(b.zaman);
    if (this.kilitli) return;
    const id = b.k.dataset.id;
    const kimlikler = this.secili.has(id) ? this.sirayla().map((o) => o.id) : [id];
    const t = b.k.querySelector('canvas');
    const r = t.getBoundingClientRect();
    const h = el('.hayalet', {});
    if (t.width) {
      const c = el('canvas', { width: t.width, height: t.height });
      c.getContext('2d').drawImage(t, 0, 0);
      c.style.transform = `rotate(${b.k.oge.don || 0}deg)`;
      h.append(c);
    }
    h.style.width = `${Math.min(r.width, 160)}px`;
    if (kimlikler.length > 1) h.append(el('b', {}, String(kimlikler.length)));
    document.body.append(h);
    for (const x of kimlikler) this.kartlar.get(x).classList.add('tasiniyor');
    this.surukle = { pid: b.id, kimlikler, h, x: b.x, y: b.y, hedef: null };
    try { this.liste.setPointerCapture(b.id); } catch { /* işaretçi bitmiş */ }
    this.ipucu.textContent = 'Bırakacağınız yere sürükleyin.';
    this.surukleOynat(b.x, b.y);
    const kay = () => {
      if (!this.surukle) return;
      const k = this.kaydir.getBoundingClientRect();
      const { y } = this.surukle;
      const hiz = y < k.top + 72 ? (y - k.top - 72) / 5 : y > k.bottom - 72 ? (y - k.bottom + 72) / 5 : 0;
      if (hiz) {
        this.kaydir.scrollTop += Math.max(-18, Math.min(18, hiz));
        this.surukleOynat(this.surukle.x, y);
      }
      requestAnimationFrame(kay);
    };
    requestAnimationFrame(kay);
  }

  surukleOynat(x, y) {
    const s = this.surukle;
    s.x = x;
    s.y = y;
    s.h.style.left = `${x}px`;
    s.h.style.top = `${y}px`;
    const ilk = this.liste.firstChild;
    const r = ilk.getBoundingClientRect();
    const stil = getComputedStyle(this.liste);
    const ax = parseFloat(stil.columnGap);
    const ay = parseFloat(stil.rowGap);
    const n = this.ogeler.length;
    const sut = this.sutun();
    const satir = Math.max(0, Math.min(Math.ceil(n / sut) - 1, Math.floor((y - r.top + ay / 2) / (r.height + ay))));
    const kol = Math.max(0, Math.min(sut, Math.round((x - r.left + ax / 2) / (r.width + ax))));
    s.hedef = Math.min(n, satir * sut + kol);
    const K = this.kaydir.getBoundingClientRect();
    const g = this.gosterge;
    g.hidden = false;
    g.style.left = `${r.left - K.left + Math.min(kol, s.hedef - satir * sut) * (r.width + ax) - ax / 2 - 2}px`;
    g.style.top = `${r.top - K.top + this.kaydir.scrollTop + satir * (r.height + ay)}px`;
    g.style.height = `${r.height}px`;
  }

  surukleBitir(birak) {
    const { kimlikler, h, hedef } = this.surukle;
    this.surukle = null;
    this.tiklamaYut = true;
    setTimeout(() => { this.tiklamaYut = false; }, 60);
    h.remove();
    this.gosterge.hidden = true;
    for (const k of this.liste.querySelectorAll('.tasiniyor')) k.classList.remove('tasiniyor');
    this.ipucu.textContent = this.s.ipucu;
    if (birak && hedef !== null) this.s.tasi(kimlikler, hedef);
  }
}
