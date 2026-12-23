"""The Garden's small pictures: garden-small-1.webp ... garden-small-9.webp, 24 pages a sheet, 8 across and 3 down.

They stand in the Garden's pages sheet and behind a page while the photograph itself is on its way (src/utils/garden.js,
SMALL). The pictures come from the garden-mobile release of VOTReader/votreader-assets and never change; run this again
only for another size:

    gh release download garden-mobile -R VOTReader/votreader-assets -D DIR
    python tools/gen-garden-small.py DIR

What each page's words are from is garden-pages.json: [page, collection, letter, title, the words the page starts at].
"""
import sys
from pathlib import Path

from PIL import Image

W, H, ACROSS, DOWN, TOTAL, QUALITY = 200, 256, 8, 3, 209, 50
OUT = Path(__file__).resolve().parent.parent / "app" / "src" / "main" / "assets"


def small(path):
    im = Image.open(path).convert("RGB")
    s = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    x, y = (im.width - W) // 2, (im.height - H) // 2
    return im.crop((x, y, x + W, y + H))


def main(src):
    per = ACROSS * DOWN
    for sheet in range((TOTAL + per - 1) // per):
        im = Image.new("RGB", (W * ACROSS, H * DOWN))
        for i in range(per):
            page = sheet * per + i + 1
            if page <= TOTAL:
                im.paste(small(Path(src) / f"garden_{page:03d}.jpg"), ((i % ACROSS) * W, (i // ACROSS) * H))
        im.save(OUT / f"garden-small-{sheet + 1}.webp", "WEBP", quality=QUALITY, method=6)


if __name__ == "__main__":
    main(sys.argv[1])
