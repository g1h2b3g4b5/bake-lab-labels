"""Writes what the long-proven brother_ql library sends a QL-570 for a test label, to compare with ql.js."""
import sys, random
from PIL import Image
from brother_ql.raster import BrotherQLRaster
from brother_ql.conversion import convert

out, rows = sys.argv[1], int(sys.argv[2])
random.seed(7)
im = Image.new("1", (696, rows), 1)
px = im.load()
for y in range(rows):
    for x in range(696):
        if random.random() < 0.3 or x in (0, 695) or y in (0, rows - 1):
            px[x, y] = 0
open(out + ".dots", "wb").write(bytes(1 if px[x, y] == 0 else 0 for y in range(rows) for x in range(696)))
qlr = BrotherQLRaster("QL-570")
data = convert(qlr, [im.convert("L")], "62", cut=True, dither=False, compress=False, red=False, dpi_600=False, hq=True, rotate=0)
open(out + ".bin", "wb").write(data)
