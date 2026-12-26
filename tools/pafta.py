"""Ekran görüntülerini tek paftada birleştirir: pafta.py çıktı.png yükseklik görüntü..."""
import sys
from PIL import Image
c, h, *ad = sys.argv[1:]
h = int(h)
r = [Image.open(a).convert("RGB") for a in ad]
r = [i.resize((round(i.width * h / i.height), h), Image.LANCZOS) for i in r]
p = Image.new("RGB", (sum(i.width + 12 for i in r) - 12, h), (120, 0, 120))
x = 0
for i in r:
    p.paste(i, (x, 0)); x += i.width + 12
p.save(c)
