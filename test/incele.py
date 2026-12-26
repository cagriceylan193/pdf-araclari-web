"""Çıktıları uygulamadan bağımsız okur (PyMuPDF). Sonuç JSON.
incele.py bilgi x.pdf | renk x.pdf r,g,b [tolerans] | ornekle x.pdf sayfa x,y ... | ara x.pdf metin ..."""
import json
import sys

import pymupdf

is_, yol, *ek = sys.argv[1:]
d = pymupdf.open(yol)


def pm(p):
    return p.get_pixmap(dpi=72, alpha=False)


if is_ == "bilgi":
    s = {"sayfa": d.page_count, "toc": d.get_toc(), "sifreli": bool(d.needs_pass), "sayfalar": []}
    for p in d:
        s["sayfalar"].append({
            "metin": p.get_text().split(), "don": p.rotation, "w": round(p.rect.width), "h": round(p.rect.height),
            "baglar": [[l["kind"], l.get("page"), l.get("uri")] for l in p.get_links()],
            "aciklama": [[a.type[1], a.info["content"]] for a in p.annots()],
            "yazi": [f[3] for f in p.get_fonts()], "resim": len(p.get_images()),
            "kelime": [[w[4], *[round(v, 1) for v in (pymupdf.Rect(w[:4]) * p.rotation_matrix)]] for w in p.get_text("words")],
        })
elif is_ == "renk":  # her sayfada verilen renge yakın piksellerin kutusu ve sayısı
    hedef = [int(v) for v in ek[0].split(",")]
    tol = int(ek[1]) if len(ek) > 1 else 40
    s = []
    for p in d:
        m = pm(p)
        b, n = m.samples, m.n
        k = [i // n for i in range(0, len(b), n) if all(abs(b[i + j] - hedef[j]) <= tol for j in range(3))]
        xs, ys = [i % m.width for i in k], [i // m.width for i in k]
        s.append({"w": m.width, "h": m.height, "adet": len(k), "kutu": [min(xs), min(ys), max(xs) + 1, max(ys) + 1] if k else None})
elif is_ == "ornekle":
    m = pm(d[int(ek[0]) - 1])
    s = [list(m.pixel(int(float(a) * m.width), int(float(b) * m.height))) for a, b in (e.split(",") for e in ek[1:])]
elif is_ == "ara":  # tüm nesne ve akışlarda düz metin arar
    ham = b"".join(d.xref_object(x).encode("utf8", "replace") + (d.xref_stream(x) or b"") for x in range(1, d.xref_length())) + open(yol, "rb").read()
    s = {e: (e.encode() in ham or e.encode().hex().encode() in ham.lower()) for e in ek}
elif is_ == "notlar":  # PyMuPDF ve pypdf'in gördüğü açıklamalar
    import pypdf
    r = pypdf.PdfReader(yol)
    s = [{"mu": [[a.type[1], a.info["content"], [round(v, 1) for v in a.rect * p.rotation_matrix], bool(a.apn_bbox)] for a in p.annots()],
          "pypdf": [str(x.get_object()["/Subtype"]) for x in q.get("/Annots", [])]} for p, q in zip(d, r.pages)]
elif is_ == "nokta":  # nokta x.pdf sayfa x y ... : görünen sayfada piksel renkleri (4x)
    n, *k = map(float, ek)
    g = d[int(n)].get_pixmap(matrix=pymupdf.Matrix(4, 4), alpha=False)
    s = [list(g.pixel(round(k[i] * 4), round(k[i + 1] * 4))) for i in range(0, len(k), 2)]
elif is_ == "resimler":
    s = []
    for p in d:
        for r in p.get_image_info(xrefs=True):
            x = d.extract_image(r["xref"])
            s.append([p.number + 1, r["width"], r["height"], x["ext"], [round(v) for v in r["bbox"]], x["smask"] > 0])
elif is_ == "fark":  # iki PDF'in sayfa görüntüleri arasındaki en büyük ortalama fark (0-255)
    e = pymupdf.open(ek[0])
    s = max(sum(abs(a - b) for a, b in zip(pm(p).samples, pm(q).samples)) / len(pm(p).samples) for p, q in zip(d, e))
elif is_ == "sifre":  # sifre x.pdf parola... : PyMuPDF ve pypdf ile bağımsız deneme
    import pypdf
    r = pypdf.PdfReader(yol)
    o = r.trailer["/Encrypt"].get_object() if r.is_encrypted else {}
    s = {"gerekli": bool(d.needs_pass), "yontem": (d.metadata or {}).get("encryption"), "V": o.get("/V"), "R": o.get("/R"), "uz": o.get("/Length"),
         "sonuc": [[bool(pymupdf.open(yol).authenticate(p)), int(pypdf.PdfReader(yol).decrypt(p)) > 0] for p in ek]}
print(json.dumps(s))
