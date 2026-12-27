# sheet.py out.png height file... : pictures side by side
import sys
from PIL import Image
out, h, fs = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
ims = [Image.open(f).convert('RGB') for f in fs]; ims = [i.resize((max(1, round(i.width * h / i.height)), h)) for i in ims]
w = sum(i.width for i in ims) + 12 * (len(ims) - 1); s = Image.new('RGB', (w, h), (120, 120, 120)); x = 0
for i in ims: s.paste(i, (x, 0)); x += i.width + 12
s.save(out)
