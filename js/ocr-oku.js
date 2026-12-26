// Tesseract'ı kurar ve bir sayfanın kelimelerini okur. Klasik betiktir: hem OCR işçisi
// (importScripts) hem testler kullanır.
self.ocrKur = function ocrKur(M, dil) {
  const api = new M.TessBaseAPI();
  if (api.Init(null, dil, 1) !== 0) throw new Error('Tesseract kurulamadı'); // 1: LSTM
  api.SetVariable('user_defined_dpi', '300');
  const KELIME = 3; // RIL_WORD
  const SATIR = 2; // RIL_TEXTLINE

  /** pgm → [{ m, x0, x1, taban, satir, son }] (piksel) */
  return function oku(pgm) {
    M.FS.writeFile('/input', pgm); // SetImageFile'ın okuduğu sabit ad
    try {
      if (api.SetImageFile(1, 0, false) !== 0) throw new Error('Sayfa görüntüsü okunamadı');
    } finally { M.FS.unlink('/input'); }
    if (api.Recognize(null) !== 0) throw new Error('Sayfa tanınamadı');
    const sonuc = [];
    const it = api.GetIterator();
    if (it.ptr === 0) return sonuc;
    it.Begin();
    do {
      const m = (it.GetUTF8Text(KELIME) || '').trim();
      if (!m || it.Confidence(KELIME) < 20) continue;
      const k = it.getBoundingBox(KELIME);
      const t = it.getBaseline(KELIME);
      const satirKutu = it.getBoundingBox(SATIR);
      const r = it.getRowAttributes().row_height || satirKutu.y1 - satirKutu.y0;
      sonuc.push({
        m,
        x0: k.x0,
        x1: Math.max(k.x1, k.x0 + 1),
        taban: t.has_baseline && t.x1 > t.x0 ? [t.x0, t.y0, t.x1, t.y1] : [k.x0, k.y1, k.x1, k.y1],
        satir: Math.min(r, (k.y1 - k.y0) * 2.5),
        son: !!it.IsAtFinalElement(SATIR, KELIME),
      });
    } while (it.Next(KELIME));
    M.destroy?.(it);
    api.Clear();
    return sonuc;
  };
};
