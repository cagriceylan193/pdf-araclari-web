// Tek dosyayla çalışan bölümlerin ortası: ilk sayfa, ad ve boyut.
import { el, boyutYaz, tuvaleBas } from './ui.js';
import { ikon } from './ikonlar.js';
import { motor, kimlik } from './motor.js';

export function dosyaKarti() {
  const tuval = el('canvas', { role: 'img', 'aria-label': 'İlk sayfanın önizlemesi', width: 0, height: 0 });
  const kilit = el('.kilit', { hidden: true }, ikon('kilit', 48));
  const ad = el('b');
  const bilgi = el('span.soluk');
  const etiket = el('p.etiket-kutu', { role: 'status', hidden: true });
  const onizleme = el('.onizleme', {}, tuval);
  const kok = el('.alan.dosya-karti', { hidden: true }, onizleme, kilit, el('.dosya-yazi', {}, ad, bilgi, etiket));
  let no = 0;
  return {
    kok,
    /** belge: belgeOku sonucu; sayfaları okunamıyorsa (şifreli) kilitli: true */
    async goster({ belge, isim, boyut, sayfa, yazi = '', kilitli = false }) {
      no += 1;
      const bu = no;
      kok.hidden = false;
      ad.textContent = isim;
      bilgi.textContent = [sayfa && `${sayfa} sayfa`, boyutYaz(boyut)].filter(Boolean).join(' · ');
      etiket.textContent = yazi;
      etiket.hidden = !yazi;
      kilit.hidden = !kilitli;
      onizleme.hidden = kilitli;
      tuval.width = 0;
      if (kilitli) return;
      const g = await motor.istek('goruntu', { belge: kimlik(belge), sayfa: 1, en: 480 });
      if (bu === no) tuvaleBas(tuval, g);
    },
  };
}
