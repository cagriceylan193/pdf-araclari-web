"""Test girdilerini üretir (PyMuPDF + Pillow). Kullanım: python ornekler.py <klasör>"""
import io
import os
import sys

import pymupdf
from PIL import Image, ImageDraw

k = sys.argv[1]
os.makedirs(k, exist_ok=True)
y = lambda ad: os.path.join(k, ad)

# a.pdf: 12 sayfa, yer imleri, iç ve dış bağlantı, vurgu
d = pymupdf.open()
for i in range(12):
    d.new_page(width=595, height=842)
for i, p in enumerate(d, 1):
    p.insert_text((72, 90), f"SayfaA{i}", fontsize=28)
    for j in range(14):
        p.draw_line((72, 140 + 24 * j), (520 - (j * 37) % 120, 140 + 24 * j), color=(0.6, 0.6, 0.65), width=3)
    p.draw_rect((72, 560, 72 + 30 * i, 640), fill=(0.32, 0.38, 0.9), color=None)
d[1].insert_link({"kind": pymupdf.LINK_GOTO, "from": pymupdf.Rect(72, 700, 200, 720), "page": 4, "to": pymupdf.Point(0, 0)})
d[1].insert_link({"kind": pymupdf.LINK_URI, "from": pymupdf.Rect(72, 730, 200, 750), "uri": "https://example.org/"})
d[2].add_highlight_annot(d[2].search_for("SayfaA3"))
d.set_toc([[1, "Giriş", 1], [2, "Alt başlık", 2], [2, "İkinci", 5], [1, "Sonuç", 11]])
d.save(y("a.pdf"))

# b.pdf: yatay, döndürülmüş, kırpılmış; el yazısı açıklaması ve form alanı
d = pymupdf.open()
for i in range(1, 4):
    p = d.new_page(width=842, height=595)
    p.insert_text((100, 200), f"SayfaB{i}", fontsize=28)
d[1].set_rotation(90)
d[2].set_cropbox(pymupdf.Rect(50, 100, 650, 500))
d[2].set_rotation(270)
a = d[0].add_ink_annot([[(100, 300), (200, 350), (300, 300)]])
a.set_colors(stroke=(1, 0, 0))
a.set_info(content="El notu")
a.update()
w = pymupdf.Widget()
w.field_name, w.field_type, w.rect, w.field_value = "ad", pymupdf.PDF_WIDGET_TYPE_TEXT, pymupdf.Rect(400, 300, 600, 330), "FormDegeri"
d[0].add_widget(w)
d.save(y("b.pdf"))

# yabanci.pdf: başka programın notları. Düz ve 90° dönük sayfada aynı içerik; 3. sayfa 180° dönük metin.
# sıra: yarı saydam çizgi, zeminli ve çerçeveli kutu, yazı tipimizde olmayan harfli kutu, kilitli çizgi, yorum, yoruma yanıt, sade kutu
d = pymupdf.open()
for don in (0, 90):
    p = d.new_page(width=600, height=600)
    a = p.add_ink_annot([[(60, 60), (160, 60), (160, 100)]])
    a.set_border(width=10); a.set_colors(stroke=(1, 0, 0)); a.set_opacity(0.4); a.update(opacity=0.4)
    a = p.add_freetext_annot((60, 140, 260, 180), "Zeminli kutu", fontsize=14, fill_color=(1, 1, 0.5), text_color=(0, 0, 1), border_width=3)
    a = p.add_freetext_annot((60, 220, 260, 260), "Kanji 漢字", fontsize=14, fontname="Helv", text_color=(0, 0.5, 0))
    d.xref_set_key(a.xref, "Contents", pymupdf.get_pdf_str("Kanji 漢字"))
    a = p.add_ink_annot([[(60, 300), (260, 300)]])
    a.set_border(width=6); a.set_colors(stroke=(0, 0, 1)); a.update(); a.set_flags(4 | 128)
    a = p.add_text_annot((60, 340), "yorum")
    b = p.add_text_annot((120, 340), "yanıt")
    d.xref_set_key(b.xref, "IRT", f"{a.xref} 0 R")
    a = p.add_freetext_annot((60, 400, 260, 440), "Sade kutu", fontsize=14, text_color=(1, 0, 0))
    a.set_border(width=0); a.update(text_color=(1, 0, 0))
    p.set_rotation(don)
p = d.new_page(width=600, height=600)
p.insert_text((400, 300), "TersYazi", fontsize=30, rotate=180)
d.save(y("yabanci.pdf"))

# ters.pdf: Decode [1 0] ile ters çevrilmiş büyük resim
d = pymupdf.open(); p = d.new_page()
im = Image.radial_gradient("L").resize((2000, 2000)); b = io.BytesIO(); im.save(b, "JPEG", quality=95)
x = p.insert_image((72, 72, 372, 372), stream=b.getvalue())
d.xref_set_key(x, "Decode", "[1 0]")
d.save(y("ters.pdf"))

# kirpik.pdf: kırpma x dönüş; son iki sayfada kapanmamış q / kaymış koordinat ve fazladan Q
d = pymupdf.open()
for r in (0, 90, 180, 270):
    p = d.new_page(width=600, height=800)
    p.set_cropbox(pymupdf.Rect(100, 50, 500, 650))
    p.set_rotation(r)
for ic in (b"q 0.5 0 0 0.5 200 300 cm q 1 0 0 1 30 30 cm", b"Q Q 0.9 g 0 0 10 10 re f"):
    p = d.new_page(width=600, height=800)
    x = d.get_new_xref()
    d.update_object(x, "<<>>")
    d.update_stream(x, ic)
    d.xref_set_key(p.xref, "Contents", f"{x} 0 R")
d.save(y("kirpik.pdf"))

# yapı ağacı ve adlandırılmış hedef: çıkarılan sayfa dosyada gizli kalmamalı
d = pymupdf.open()
for i in range(4):
    p = d.new_page()
    p.insert_text((72, 72), f"GIZLI{i + 1}")
kat = d.pdf_catalog()
x = d.get_new_xref()
d.update_object(x, f"<</Type/StructTreeRoot/K [<</S/P/Pg {d.page_xref(2)} 0 R /ActualText (GIZLI3)>>]>>")
d.xref_set_key(kat, "StructTreeRoot", f"{x} 0 R")
z = d.get_new_xref()
d.update_object(z, f"<</Names[(h1) [{d.page_xref(3)} 0 R /Fit]]>>")
d.xref_set_key(kat, "Names", f"<</Dests {z} 0 R>>")
d.save(y("etiketli.pdf"))

d = pymupdf.open(y("a.pdf"))
d.save(y("sifreli.pdf"), encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="gizli", owner_pw="gizli")
d.save(y("kisitli.pdf"), encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="", owner_pw="sahip", permissions=pymupdf.PDF_PERM_PRINT)
open(y("bozuk.pdf"), "wb").write(b"%PDF-1.7\nbu bir pdf degil")
ham = open(y("a.pdf"), "rb").read()
open(y("yarim.pdf"), "wb").write(ham[: len(ham) * 2 // 3])

# Büyük belge: 300 sayfa
d = pymupdf.open()
for i in range(300):
    p = d.new_page()
    p.insert_text((72, 90), f"S{i + 1}", fontsize=40)
d.save(y("uzun.pdf"))

# Küçültme: 600 dpi fotoğraf benzeri resimler, saydam resim, metin ve çizim
def foto(w, h, tohum):
    k = Image.effect_noise((w // 16, h // 16), 60 + tohum).resize((w, h), Image.BICUBIC)
    return Image.merge("RGB", (k, k.transpose(Image.Transpose.FLIP_LEFT_RIGHT), k.transpose(Image.Transpose.FLIP_TOP_BOTTOM)))
d = pymupdf.open()
def bayt(im, tur, **a):
    b = io.BytesIO(); im.save(b, tur, **a); return b.getvalue()
p = d.new_page()
p.insert_text((72, 60), "Kucultme denemesi: metin aynen kalir", fontsize=14)
p.insert_image((72, 100, 372, 300), stream=bayt(foto(2400, 1600, 1), "JPEG", quality=95))
p.insert_image((72, 320, 372, 520), stream=bayt(foto(1200, 800, 2), "PNG"))
s = foto(1200, 1200, 3).convert("RGBA")
m = Image.new("L", s.size, 0); ImageDraw.Draw(m).ellipse([0, 0, 1199, 1199], fill=255); s.putalpha(m)
p.insert_image((390, 100, 540, 250), stream=bayt(s, "PNG"))
p.insert_image((390, 320, 540, 420), stream=bayt(foto(1500, 1000, 4).convert("CMYK"), "JPEG", quality=95))
p.draw_line((72, 560), (520, 600), color=(1, 0, 0), width=2)
p2 = d.new_page(); p2.insert_text((72, 60), "Ikinci sayfa", fontsize=14)
p2.insert_image((72, 100, 472, 366), stream=bayt(foto(2400, 1600, 1).convert("L"), "JPEG", quality=95), rotate=90)
d.save(y("fotolu.pdf"))
z = pymupdf.open(y("fotolu.pdf")); z.rewrite_images(dpi_threshold=100, dpi_target=72, quality=30); z.save(y("sikisik.pdf"), garbage=4, deflate=True, use_objstms=1)

# OCR: taranmış (yalnız resim) sayfalar; düz, döndürülmüş, kırpılmış. 4. sayfanın metni zaten var.
TARAMA = ["Işık hızı yaklaşık 300.000 km/s'dir.", "Öğrenciler ölçüm sonuçlarını deftere yazdı.", "The brown fox jumps over the lazy dog.", "Çarpışma öncesi ve sonrası momentum korunur."]
yazi = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fonts", "NotoSans-PDF.ttf")
t = pymupdf.open(); p = t.new_page()
for i, satir in enumerate(TARAMA):
    p.insert_text((72, 100 + 48 * i), satir, fontsize=16, fontname="N", fontfile=yazi)
g = p.get_pixmap(dpi=200, colorspace="gray")
d = pymupdf.open()
for i in range(3):  # 2. sayfa: yan taranmış, /Rotate 90 ile düzgün görünür
    p = d.new_page(width=842, height=595) if i == 1 else d.new_page()
    p.insert_image(p.rect, stream=g.tobytes("jpeg", jpg_quality=85), rotate=90 if i == 1 else 0)
d[1].set_rotation(90)
d[2].set_cropbox(pymupdf.Rect(40, 60, 555, 400))
p = d.new_page(); p.insert_text((72, 100), "Bu sayfanin metni zaten var", fontsize=16)
d.save(y("tarama.pdf"))

# Resimler: sol üst kırmızı, sağ üst yeşil, sol alt mavi, sağ alt sarı (doğru yönde)
def dortlu(w, h):
    im = Image.new("RGB", (w, h), (255, 255, 0))
    c = ImageDraw.Draw(im)
    c.rectangle([0, 0, w // 2, h // 2], fill=(255, 0, 0))
    c.rectangle([w // 2, 0, w, h // 2], fill=(0, 160, 0))
    c.rectangle([0, h // 2, w // 2, h], fill=(0, 0, 255))
    return im

T = Image.Transpose
ters = {1: None, 2: T.FLIP_LEFT_RIGHT, 3: T.ROTATE_180, 4: T.FLIP_TOP_BOTTOM, 5: T.TRANSPOSE, 6: T.ROTATE_90, 7: T.TRANSVERSE, 8: T.ROTATE_270}
for yon, t in ters.items():
    im = dortlu(400, 240)
    im = im.transpose(t) if t is not None else im
    e = Image.Exif()
    e[0x0112] = yon
    e[0x010F] = "GizliKamera"
    e.get_ifd(0x8825)[1] = "N"
    im.save(y(f"yon{yon}.jpg"), quality=95, exif=e, comment=b"GizliYorum")
dortlu(400, 240).save(y("dpi300.jpg"), dpi=(300, 300))
dortlu(400, 240).convert("CMYK").save(y("cmyk.jpg"), quality=95)
im = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
ImageDraw.Draw(im).ellipse([20, 20, 180, 180], fill=(255, 0, 0, 255))
im.save(y("saydam.png"))
dortlu(240, 400).save(y("dik.png"))
