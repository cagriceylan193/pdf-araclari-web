# PDF Araçları (web)

iPad ve tarayıcı için PDF araçları. Dosyalar cihazda işlenir, hiçbir yere yüklenmez; hesap ve analitik yoktur.
Dışarıya yalnız Makale Getir bölümü, “Bul”a basılınca ve yalnız DOI/arXiv numarası göndererek bağlanır.
Bir kez açıldıktan sonra internetsiz de çalışır; iPad'de ana ekrana eklenince uygulama gibi açılır.

| Bölüm | Ne yapar |
|---|---|
| PDF Kes | Sayfa seçip (dokunma, aralık, `1-10, 15, 8-, -5, 10-son`) yeni PDF yapar; her N sayfada bir böler |
| Birleştir ve Düzenle | Birden çok PDF'in sayfalarını sıralar, döndürür, siler; geri al/yinele; sayfa numarası |
| Not Al | Kalem (basınçlı), fosforlu kalem, silgi, metin vurgulama ve altını çizme, metin kutusu, yapışkan not; otomatik taslak; düzenlenebilir ya da düzleştirilmiş PDF |
| Makale Getir | DOI ya da arXiv numarasından künye, BibTeX ve yasal açık sürüm; arXiv PDF'ini doğrudan Not Al'da açar |
| Resimden PDF | JPG, PNG ve tarayıcının çözebildiği HEIC resimlerini tek PDF'te toplar |
| Metin Tanıma (OCR) | Taranmış sayfalara görünmez metin katmanı ekler (Türkçe, İngilizce); metni olan sayfaları atlar |
| Küçült | Üç düzeyde resimleri yeniden sıkıştırır; küçülmeyen dosyayı kaydetmez |
| PDF Şifrele | AES-256 ile şifreler; yalnız doğru şifreyle şifre kaldırır |
| Filigran | Metin ya da logo; ortada tek ya da döşeme; canlı önizleme |

## Çalıştırma

Derleme adımı yoktur; dosyalar olduğu gibi sunulur.

    npm run basla          # http://localhost:8080/pdf-araclari-web/

Yayınlanan bir dosya değişince `npm run surum` çalıştırın: `sw.js` içindeki dosya listesini ve sürümü yeniler.
Bu yapılmazsa kullanıcılar eski sürümde kalır (testler bunu denetler).

## iPad'de kullanma

1. Siteyi **Safari**'de açın (iPadOS 16.4 ve üstü; HEIC için 17 ve üstü).
2. Paylaş düğmesi > **Ana Ekrana Ekle**. Safari'de başlanmış not taslakları ana ekrandaki uygulamada görünmeyebilir; önce PDF olarak kaydedin.
3. İş bitince **Kaydet / Paylaş** > **Dosyalar'a Kaydet**.

Çevrimdışı çalışma ve paylaşım sayfası yalnız `https://` (ya da `localhost`) adresinde vardır.

## Yayınlama

Statik barındırma yeterlidir; alt yolda çalışır, özel HTTP başlığı gerekmez (CSP `index.html` içindedir, çok iş parçacıklı WASM kullanılmaz).

- **GitHub Pages:** Settings > Pages > Deploy from a branch > kök klasör. `.nojekyll` hazırdır. Ücretsiz hesapta Pages için repo herkese açık olmalıdır.
- **Başka statik barındırma:** repo kökünü olduğu gibi yükleyin. Yol `/pdf-araclari-web/` değilse `manifest.webmanifest` içindeki `id` değerini o yola göre değiştirin.

## Test

    npm ci
    npx playwright install webkit
    pip install pymupdf pypdf pillow
    npm test               # birim testleri; çıktılar PyMuPDF ile bağımsız okunur
    npm run test:e2e       # WebKit ile uçtan uca, iPad ve telefon boyutları
    npm run test:hepsi     # sürüm listesi denetimi + ikisi

Ekran görüntüleri `yerel/ekran/` altına yazılır (git dışı). Playwright'taki WebKit, iPad'deki Safari'nin kendisi değildir:
paylaşım sayfası, HEIC, ekran klavyesi, bellek sınırı ve gerçek dokunma ancak iPad'de denenir. Kalem basıncı, avuç reddi ve
iki parmakla yakınlaştırma testlerde yapay olaylarla denenir; Apple Pencil gecikmesi ölçülmemiştir.

## Kütüphaneler ve lisans

Bu depo **AGPL-3.0-or-later** lisanslıdır (`LICENSE`), çünkü PDF motoru AGPL'dir.

| Bileşen | Lisans | Yer |
|---|---|---|
| MuPDF.js 1.28.6 (Artifex) | AGPL-3.0-or-later | `vendor/mupdf/` |
| Tesseract 5 + Leptonica (tesseract.js-core 6.1.2, tek iş parçacığı) | Apache-2.0, BSD-2 | `vendor/tesseract/` |
| Dil verisi tur, eng ([tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) 8741641) | Apache-2.0 | `vendor/tesseract/` |
| Noto Sans (alt küme) | SIL OFL 1.1 | `fonts/` |

**Neden MuPDF.js:** çizim, sayfa düzenleme, AES-256 şifreleme, resim yeniden sıkıştırma ve standart açıklama (not alma) tek motorda var;
masaüstü uygulamasıyla aynı motor olduğu için çıktılar tutarlı. pdf-lib + pdf.js daha serbest lisanslıdır, ama şifreli dosya açamaz,
resimleri yeniden sıkıştıramaz ve açıklamalar için iki ayrı kütüphane gerektirir.

**AGPL ne gerektirir:** site başkalarının kullanımına açılırsa kullanıcılara, çalışan sürümün tam kaynak kodu aynı lisansla sunulmalıdır.
Uygulamadaki "Hakkında ve lisans" penceresi bu depoya bağlantı verir; bağlantının çalışması için depo herkese açık olmalıdır.
Depoyu kapalı tutup siteyi herkese açmak lisansa uymaz.

## Yapı

    js/cekirdek.js     PDF işlemleri (arayüzden bağımsız; Node'da da çalışır)
    js/isci.js         Web Worker; dosyayı parça parça okur
    js/motor.js        Worker istekleri, iptal ve yeniden başlatma
    js/izgara.js       sayfa ızgarası (tembel küçük resim, seçim, sürükleme)
    js/arac-*.js       bölümler
    js/not-pdf.js      notları standart PDF açıklaması olarak okur ve yazar
    js/not-gorunum.js  sayfa görüntüleyici, kalem ve parmak girişi
    js/makale-oku.js   DOI ayıklama, künye, sürüm seçimi, dosya adı, BibTeX (ağ yok)
    js/makale-ag.js    dışarıya istek yapan tek dosya (Crossref, OpenAlex, DataCite, Semantic Scholar, arXiv)
    js/taslak.js       not taslakları (IndexedDB; sekme kilidi, sürüm denetimi, kapanış yedeği)
    sw.js              çevrimdışı önbellek (tools/surum.js üretir)

## Sınırlar

- Şifreli ya da sahibi tarafından kısıtlanmış PDF diğer bölümlerde açılmaz; önce PDF Şifrele bölümünde şifresi kaldırılır.
- Şifre unutulursa dosya açılamaz. Şifre hiçbir yere kaydedilmez.
- Not Al: taslaklar yalnız cihazda (IndexedDB) durur. Safari uzun süre açılmayan sitelerin verisini silebilir; biten iş PDF olarak
  kaydedilmelidir. Taslak, PDF'in bir kopyasını da saklar. Uygulama ansızın kapatılırsa en çok son 2 saniyenin çizgileri gidebilir.
- Not Al: aynı taslak iki sekmede birden düzenlenemez; ikinci sekmede ayrı bir kopyası açılabilir.
- Başka programın çizgi, metin kutusu ve yapışkan notları özgün görünümüyle taşınır. Zeminli, çerçeveli, zengin metinli, dönük ya da yazı
  tipimizde olmayan harfli kutular yalnız taşınır ve silinir. Kilitli açıklamalar ve yorum yanıtları değiştirilmez.
- Not Al: silgi çizginin tamamını siler. Metin kutusunda emoji ve Noto Sans alt kümesinde olmayan yazılar kullanılamaz (yapışkan notta kullanılır).
- Düzleştirilmiş kopyada yapışkan notun yalnız simgesi kalır. Kalem basıncı PDF'te bu uygulamaya özgü bir alanda tutulur;
  başka okuyucular çizgiyi doğru gösterir, ama orada düzenlenirse basınç bilgisi kaybolabilir.
- Makale Getir: yayıncıların ve kurum arşivlerinin çoğu PDF'in başka siteden okunmasına izin vermez (CORS); bunlar tarayıcıda açılır,
  Dosyalar'a kaydedilip Not Al'da seçilir. Aracı sunucu kullanılmaz. Uygulamaya yalnız arXiv PDF'leri iner (en çok 100 MB).
- Makale Getir: istekler çerezsiz ve referrer'sız gider; e-posta ya da anahtar gönderilmez. Kaynaklar, her sitede olduğu gibi, IP adresini görür.
  Semantic Scholar anahtarsız istekleri sık sınırlar; o zaman arXiv sürümü OpenAlex ve DataCite'tan aranır,
  bulunamazsa “öğrenilemedi” denir.
- OCR verisi (12 MB) ilk okumada iner; OCR'ı çevrimdışı kullanmak için bir kez internetle çalıştırın. El yazısı okunmaz,
  yan duran sayfa düzeltilmeden okunmaz.
- Küçültme yalnız resimleri sıkıştırır; siyah beyaz (1 bit) resimlere ve maskelere dokunmaz.
- Birden çok dosya birleşince form alanları sayfaya işlenir (değerler görünür, düzenlenemez); tek dosyada alanlar korunur.
- Dijital imzalı PDF'in kopyasında imza geçerliliğini yitirir.
- JPG ve PNG yeniden sıkıştırılmaz; fotoğraftaki konum ve cihaz bilgisi çıkarılır. HEIC, WEBP gibi biçimler JPG'ye çevrilir ve
  16 megapikselden büyükse küçültülür.
- iPad'de bellek sınırlıdır: yüzlerce MB'lık dosyada Safari sayfayı yeniden yükleyebilir.
