// Birleştir ve Düzenle: birden çok PDF'in sayfalarını sıralama, döndürme, silme, numaralama.
import {
  el, dugme, alan, anahtar, bolmeli, kart, sayiGirdi, sayiOku, aracIskeleti, bosAlan, dosyaSec, kok, pdfAdi,
  calistir, sonucGoster, hataBildir, bildir, onay,
} from './ui.js';
import { motor, belgeOku, belgeBirak, kimlik } from './motor.js';
import { Duzen } from './duzen.js';

export function duzenKur() {
  const belgeler = new Map(); // id → belge (eklenme sırasıyla)
  let adDokunuldu = false;
  let ogeNo = 0;

  const duzen = new Duzen({
    ad: 'Birleştirilecek sayfalar',
    ipucu: 'Seçmek için dokunun. Sıralamak için basılı tutup ya da noktalı tutamaçtan sürükleyin.',
    ciz: (o, en) => motor.istek('goruntu', { belge: kimlik(belgeler.get(o.belge)), sayfa: o.sayfa, en }),
    oran: (o) => o.oran,
    altyazi: (o) => ({ alt: `${kok(belgeler.get(o.belge).ad)} · s. ${o.sayfa}` }),
    ozet: (o, n) => [`${o.length} sayfa · ${new Set(o.map((x) => x.belge)).size} dosya`, n ? `${n} seçili` : 'Seçim yok'],
    degisti: () => tazele(),
  });
  duzen.kok.hidden = true;

  const sec = () => dosyaSec('application/pdf,.pdf', true).then((f) => f.length && ekle(f));
  const bos = bosAlan({
    ikonAdi: 'katman', baslik: 'PDF dosyalarını ekleyin', dugmeAdi: 'PDF seç', sec,
    metin: 'Birden çok dosya seçebilirsiniz. Sayfaları sürükleyerek sıralar, döndürür, silersiniz.',
  });

  const liste = el('ul.dosya-liste.duz');
  const bastan = dugme('Baştan başla', 'cop', async () => {
    const e = await onay('Baştan başlansın mı?', 'Eklenen dosyalar ve yaptığınız düzen kaldırılır. Asıl dosyalar değişmez.', 'Kaldır', true);
    if (!e) return;
    iskelet.cekmece(false);
    for (const b of belgeler.values()) belgeBirak(b);
    belgeler.clear();
    adDokunuldu = false;
    duzen.sifirla();
  });

  const numara = { acik: false, dikey: 'alt', yatay: 'orta', ilkAtla: false };
  const baslangic = sayiGirdi('Başlangıç sayısı', 1, { oninput: () => tazele() });
  const numaraNot = el('p.not.hata', { role: 'status', hidden: true }, 'Başlangıç sayısını rakamla yazın.');
  const numaraAyar = el('.ic-ayar', { hidden: true },
    bolmeli('Dikey yer', [['ust', 'Üstte'], ['alt', 'Altta']], 'alt', (d) => { numara.dikey = d; }),
    bolmeli('Yatay yer', [['sol', 'Sol'], ['orta', 'Orta'], ['sag', 'Sağ']], 'orta', (d) => { numara.yatay = d; }),
    el('.satir', {}, el('span', {}, 'Başlangıç'), baslangic), numaraNot,
    anahtar('İlk sayfayı atla', 'Kapağa yazılmaz ama sayılır.', false, (a) => { numara.ilkAtla = a; }));

  const adGirdi = el('input', { type: 'text', autocomplete: 'off', spellcheck: false, oninput: () => { adDokunuldu = true; } });
  const kaydetBtn = dugme('Kaydet', 'katman', () => kaydet().catch(hataBildir), 'ana genis');
  const ekleBtn = dugme('PDF ekle', 'arti', sec);
  const iskelet = aracIskeleti({
    id: 'duzen', ad: 'Birleştir ve Düzenle', aciklama: "PDF'leri birleştirin; sayfaları sıralayın, döndürün, silin.",
    ust: [ekleBtn], alan: el('.alan-kap', {}, bos, duzen.kok),
    panel: [
      kart('Dosyalar', liste, bastan),
      kart('Sayfa numarası', anahtar('Numara ekle', 'Kaydederken sayfaların üstüne yazılır.', false, (a) => {
        numara.acik = a;
        numaraAyar.hidden = !a;
        tazele();
      }), numaraAyar),
      kart(null, alan('Dosya adı', adGirdi))],
    dok: [kaydetBtn],
  });

  function tazele() {
    const dolu = belgeler.size > 0;
    iskelet.classList.toggle('bosta', !dolu);
    bos.hidden = dolu;
    duzen.kok.hidden = !dolu;
    ekleBtn.hidden = !dolu;
    const o = duzen.ogeler;
    liste.replaceChildren(...[...belgeler.values()].map((b) => {
      const bunlar = o.filter((x) => x.belge === b.id);
      const s = dugme('Seç', null, () => {
        duzen.izgara.sec(bunlar.map((x) => x.id));
        iskelet.cekmece(false);
      }, 'yalin');
      s.disabled = !bunlar.length;
      s.setAttribute('aria-label', `${b.ad} sayfalarını seç`);
      return el('li', {}, el('span', {}, b.ad), el('small', {}, `${bunlar.length} sayfa`), s);
    }));
    const bozukNo = numara.acik && Number.isNaN(sayiOku(baslangic));
    numaraNot.hidden = !bozukNo;
    baslangic.setAttribute('aria-invalid', String(bozukNo));
    kaydetBtn.disabled = !o.length || bozukNo;
    kaydetBtn.querySelector('.yazi').textContent = o.length ? `${o.length} sayfayı tek PDF yap` : 'Sayfa kalmadı';
    if (!adDokunuldu && dolu) adGirdi.value = pdfAdi(`${kok([...belgeler.values()][0].ad)}_${belgeler.size > 1 ? 'birlesik' : 'duzenli'}`);
  }

  async function ekle(dosyalar) {
    const yeni = [];
    const hatalar = [];
    for (const f of dosyalar) {
      try {
        const b = await belgeOku(f);
        belgeler.set(b.id, b);
        b.boyutlar.forEach(([w, h], i) => yeni.push({ id: `o${(ogeNo += 1)}`, belge: b.id, sayfa: i + 1, don: 0, oran: w / h }));
      } catch (e) {
        if (!e.tur) { hataBildir(e); return; }
        hatalar.push(`${f.name}: ${e.message}`);
      }
    }
    if (yeni.length) {
      tazele(); // ızgara görünür olmadan küçük resim ölçüsü alınamaz
      duzen.ekle(yeni);
    }
    bildir(hatalar.join('\n'), 'hata');
  }

  async function kaydet() {
    iskelet.cekmece(false);
    const o = duzen.ogeler.map(({ belge, sayfa, don }) => ({ belge, sayfa, don }));
    const kullanilan = [...belgeler.values()].filter((b) => o.some((x) => x.belge === b.id)).map(kimlik);
    const { acik, ...no } = numara;
    const veri = await calistir('PDF hazırlanıyor', (s) => motor.istek('duzenle', {
      belgeler: kullanilan, ogeler: o, numara: acik ? { ...no, baslangic: sayiOku(baslangic) } : null,
    }, s));
    sonucGoster({ dosyalar: [{ ad: pdfAdi(adGirdi.value, 'birlesik'), veri }], aciklama: `${o.length} sayfa` });
  }

  tazele();
  return { kok: iskelet, dosyalar: ekle, isVar: () => belgeler.size > 0 };
}
