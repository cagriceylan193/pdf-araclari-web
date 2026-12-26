// Notların ortak geometrisi: ekrandaki çizim ile PDF'e yazılan görünüm aynı hesaptan çıkar.
// Koordinatlar görünen sayfanın noktasıdır (pt), sol üst köşe 0,0, y aşağı doğru.
//
// not: { tur, renk: '#rrggbb', … }
//   kalem, fosfor: cizgi [[[x, y, basınç 0-1], …], …], kalinlik
//   vurgu, alti:   dortlu [[x0,y0, x1,y1, x2,y2, x3,y3], …] (sol üst, sağ üst, sol alt, sağ alt)
//   metin:         kutu [x0,y0,x1,y1], yazi, satirlar, boy
//   yapiskan:      kutu, yazi
// Başka programın notunda ayrıca: ozgun [dx, dy] (özgün görünüm bu kadar kaydı), opak, sabit (not-pdf.js)

export const FOSFOR_OPAK = 0.4;
export const VURGU_OPAK = 0.45;
export const SATIR = 1.3; // satır yüksekliği / yazı boyu
export const IC = 3; // metin kutusu iç boşluğu
export const TABAN = 1.02; // satır üstünden taban çizgisine / yazı boyu
export const YAPISKAN = 24;

/** Basınçsız araçta (fare, parmak) 0,5 sayılır ve seçilen kalınlık aynen çıkar. */
export const basincliKalinlik = (k, p) => k * (0.5 + p);

/** Uç titremesini alır ve gereksiz noktaları atar. */
export function sadelestir(n, esik = 0.18) {
  if (n.length < 3) return n;
  const tut = new Uint8Array(n.length);
  tut[0] = 1;
  tut[n.length - 1] = 1;
  const yigin = [[0, n.length - 1]];
  while (yigin.length) {
    const [a, b] = yigin.pop();
    const [ax, ay, ap] = n[a];
    const [dx, dy, dp] = [n[b][0] - ax, n[b][1] - ay, n[b][2] - ap];
    const uz = dx * dx + dy * dy;
    let en = 0;
    let yer = -1;
    for (let i = a + 1; i < b; i += 1) {
      const t = uz ? Math.max(0, Math.min(1, ((n[i][0] - ax) * dx + (n[i][1] - ay) * dy) / uz)) : 0;
      const u = Math.max(Math.hypot(n[i][0] - ax - t * dx, n[i][1] - ay - t * dy), Math.abs(n[i][2] - ap - t * dp) * 1.5);
      if (u > en) { en = u; yer = i; }
    }
    if (en > esik) { tut[yer] = 1; yigin.push([a, yer], [yer, b]); }
  }
  // Kalınlık parça parça değişir: basınç belirgin değiştikçe nokta tutulur, geçiş basamaklı görünmez.
  let son = n[0][2];
  return n.filter((x, i) => {
    if (!tut[i] && Math.abs(x[2] - son) < 0.05) return false;
    [, , son] = x;
    return true;
  });
}

const orta = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** Çizgiyi orta noktalardan geçen ikinci derece eğri parçalarına böler: ver(baş, denetim, son, basınç) */
export function parcala(n, ver) {
  if (n.length === 1) { ver(n[0], n[0], n[0], n[0][2]); return; }
  let bas = n[0];
  for (let i = 1; i < n.length; i += 1) {
    const son = i === n.length - 1 ? n[i] : orta(n[i], n[i + 1]);
    ver(bas, n[i], son, n[i][2]);
    bas = son;
  }
}

/** Notu tuvale çizer; ctx sayfa noktası ölçeğinde olmalı. */
export function notCiz(ctx, n) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = n.renk;
  ctx.fillStyle = n.renk;
  if (n.tur === 'kalem' && n.opak) {
    ctx.globalAlpha = n.opak;
    ctx.lineWidth = n.kalinlik;
    ctx.beginPath();
    for (const c of n.cizgi) {
      ctx.moveTo(c[0][0], c[0][1]);
      parcala(c, (a, d, b) => ctx.quadraticCurveTo(d[0], d[1], b[0], b[1] + (a === b ? 0.001 : 0)));
    }
    ctx.stroke();
  } else if (n.tur === 'kalem') {
    for (const c of n.cizgi) {
      parcala(c, (a, d, b, p) => {
        ctx.lineWidth = basincliKalinlik(n.kalinlik, p);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.quadraticCurveTo(d[0], d[1], b[0], b[1] + (a === b ? 0.001 : 0));
        ctx.stroke();
      });
    }
  } else if (n.tur === 'fosfor') {
    ctx.globalAlpha = FOSFOR_OPAK;
    ctx.globalCompositeOperation = 'multiply';
    ctx.lineWidth = n.kalinlik;
    ctx.beginPath();
    for (const c of n.cizgi) {
      ctx.moveTo(c[0][0], c[0][1]);
      parcala(c, (a, d, b) => ctx.quadraticCurveTo(d[0], d[1], b[0], b[1] + (a === b ? 0.001 : 0)));
    }
    ctx.stroke();
  } else if (n.tur === 'vurgu') {
    ctx.globalAlpha = VURGU_OPAK;
    ctx.globalCompositeOperation = 'multiply';
    ctx.beginPath();
    for (const q of n.dortlu) {
      ctx.moveTo(q[0], q[1]);
      ctx.lineTo(q[2], q[3]);
      ctx.lineTo(q[6], q[7]);
      ctx.lineTo(q[4], q[5]);
      ctx.closePath();
    }
    ctx.fill();
  } else if (n.tur === 'alti') {
    for (const q of n.dortlu) {
      const { a, b, en } = altCizgi(q);
      ctx.lineWidth = en;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.stroke();
    }
  } else if (n.tur === 'metin') {
    ctx.font = `${n.boy}px PANoto, sans-serif`;
    ctx.textBaseline = 'alphabetic';
    n.satirlar.forEach((s, i) => ctx.fillText(s, n.kutu[0] + IC, n.kutu[1] + IC + n.boy * (TABAN + SATIR * i)));
  } else if (n.tur === 'yapiskan') {
    const [x, y] = n.kutu;
    ctx.beginPath();
    yapiskanYol().forEach(([o, ...k]) => {
      if (o === 'm') ctx.moveTo(x + k[0], y + k[1]);
      else if (o === 'l') ctx.lineTo(x + k[0], y + k[1]);
      else ctx.closePath();
    });
    ctx.fill();
    ctx.strokeStyle = '#333333';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    for (const [a, b, c] of YAZI_CIZGI) { ctx.moveTo(x + a, y + c); ctx.lineTo(x + b, y + c); }
    ctx.stroke();
  }
  ctx.restore();
}

/** Altı çizili metnin çizgisi: dörtlünün alt kenarının biraz üstünde. */
export function altCizgi(q) {
  const boy = Math.hypot(q[4] - q[0], q[5] - q[1]);
  const t = 0.07;
  const ara = (i, j) => q[j] + (q[i] - q[j]) * t;
  return { a: [ara(0, 4), ara(1, 5)], b: [ara(2, 6), ara(3, 7)], en: Math.max(0.6, boy * 0.06) };
}

// Konuşma balonu biçimli yapışkan not (24x24)
export const yapiskanYol = () => [['m', 2, 2], ['l', 22, 2], ['l', 22, 17], ['l', 11, 17], ['l', 6, 22], ['l', 6, 17], ['l', 2, 17], ['k']];
export const YAZI_CIZGI = [[6, 18, 7], [6, 18, 11]];

/** Notun kapladığı kutu [x0,y0,x1,y1] */
export function notKutusu(n) {
  if (n.kutu) return n.kutu;
  const xs = [];
  const ys = [];
  if (n.cizgi) for (const c of n.cizgi) for (const [x, y] of c) { xs.push(x); ys.push(y); }
  else for (const q of n.dortlu) for (let i = 0; i < 8; i += 2) { xs.push(q[i]); ys.push(q[i + 1]); }
  const p = n.cizgi ? n.kalinlik * 0.8 : 0;
  const en = (d, f) => d.reduce((a, b) => f(a, b));
  return [en(xs, Math.min) - p, en(ys, Math.min) - p, en(xs, Math.max) + p, en(ys, Math.max) + p];
}

const uzaklik = (x, y, a, b) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const u = dx * dx + dy * dy;
  const t = u ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / u)) : 0;
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
};

/** Noktanın dörtlüye uzaklığı; içindeyse 0. Metin dönük, köşe sırası farklı olabilir: dört köşenin dış sınırına bakılır. */
function dortluUzakligi(q, x, y) {
  const k = [0, 2, 4, 6].map((i) => [q[i], q[i + 1]]);
  const yon = (a, b) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  let en = Infinity;
  for (let d = 0; d < 4; d += 1) { // köşelerden biri dışta kalan dört üçgen
    const [a, b, c] = k.filter((_, i) => i !== d);
    const s = [yon(a, b), yon(b, c), yon(c, a)];
    if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) return 0;
    en = Math.min(en, uzaklik(x, y, a, b), uzaklik(x, y, b, c), uzaklik(x, y, c, a));
  }
  return en;
}

/** (x, y) noktası r yakınlığında nota değiyor mu? */
export function isabet(n, x, y, r) {
  const k = notKutusu(n);
  if (x < k[0] - r || x > k[2] + r || y < k[1] - r || y > k[3] + r) return false;
  if (n.kutu) return true;
  if (n.cizgi) {
    const e = r + n.kalinlik / 2;
    return n.cizgi.some((c) => c.some((p, i) => uzaklik(x, y, c[Math.max(0, i - 1)], p) <= e));
  }
  return n.dortlu.some((q) => dortluUzakligi(q, x, y) <= r);
}

/** Notu (dx, dy) kadar kaydırılmış kopya olarak verir. */
export function tasinmis(n, dx, dy) {
  const y = { ...n };
  if (n.kutu) y.kutu = [n.kutu[0] + dx, n.kutu[1] + dy, n.kutu[2] + dx, n.kutu[3] + dy];
  if (n.cizgi) y.cizgi = n.cizgi.map((c) => c.map(([a, b, p]) => [a + dx, b + dy, p]));
  if (n.ozgun) y.ozgun = [n.ozgun[0] + dx, n.ozgun[1] + dy];
  return y;
}

/** Metni verilen genişliğe böler. olc(yazi) → 1 punto için genişlik */
export function satirla(yazi, en, olc) {
  const sonuc = [];
  for (const paragraf of yazi.replace(/\r\n?/g, '\n').split('\n')) {
    let satir = '';
    for (const parca of paragraf.split(/(?<= )/)) {
      let kalan = parca;
      if (satir && olc((satir + kalan).trimEnd()) > en) { sonuc.push(satir.trimEnd()); satir = ''; }
      while (olc(kalan.trimEnd()) > en && [...kalan].length > 1) { // tek başına sığmayan sözcük
        const h = [...kalan];
        let k = h.length - 1;
        while (k > 1 && olc(h.slice(0, k).join('')) > en) k -= 1;
        sonuc.push(h.slice(0, k).join(''));
        kalan = h.slice(k).join('');
      }
      satir += kalan;
    }
    sonuc.push(satir.trimEnd());
  }
  return sonuc;
}
