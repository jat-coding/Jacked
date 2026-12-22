#!/usr/bin/env python3
"""Pixel diff of PWA shots vs native simulator shots.
usage: diff.py <pwa_dir> <sim_dir> <out_dir> [--tol 24] [--max-pct 0.5]
Files are named <screen>@<width>.png in both dirs. Ignored: the status bar (top 54 css px, scaled)
and per-channel deltas <= tol/255 (font antialiasing noise). A screen passes when the share of
differing pixels is <= max-pct percent. Writes <out>/<screen>@<w>.diff.png (red = differs, dimmed
PWA behind), table.md, and contact.png (PWA | native | diff rows)."""
import sys, os, glob
import numpy as np
from PIL import Image
a = sys.argv[1:]; pwa, sim, out = a[0], a[1], a[2]
tol = int(a[a.index('--tol')+1]) if '--tol' in a else 24
maxpct = float(a[a.index('--max-pct')+1]) if '--max-pct' in a else 0.5
# --shift N: a pixel only counts as different if NO pixel within N device px in the other shot matches it.
# Cross-engine text (Chrome vs CoreText) never rasterises identically; sub-pixel glyph placement is not a layout gap.
shift = int(a[a.index('--shift')+1]) if '--shift' in a else 0
STATUS_PT = 54
os.makedirs(out, exist_ok=True)
rows, thumbs = [], []
for pf in sorted(glob.glob(os.path.join(pwa, '*.png'))):
    name = os.path.basename(pf)[:-4]; sf = os.path.join(sim, name + '.png')
    w = int(name.split('@')[1]) if '@' in name else 393
    if not os.path.exists(sf): rows.append((name, None, 'NO NATIVE SHOT')); continue
    A = Image.open(pf).convert('RGB'); B = Image.open(sf).convert('RGB')
    note = ''
    if A.size[0] == B.size[0] and A.size[1] > B.size[1]:
        A = A.crop((0, 0, B.size[0], B.size[1])); note = 'pwa full page cropped to native viewport'
    if A.size != B.size:
        note = f'resized native {B.size}->{A.size}'; B = B.resize(A.size, Image.LANCZOS)
    a_, b_ = np.asarray(A).astype(int), np.asarray(B).astype(int)
    scale = A.size[0] / w; top = int(STATUS_PT * scale)
    d = (np.abs(a_ - b_).max(axis=2) > tol)
    if shift:
        for (X, Y) in ((a_, b_), (b_, a_)):
            pass
        H, W = d.shape; best = np.abs(a_ - b_).max(axis=2)
        for dy in range(-shift, shift + 1):
            for dx in range(-shift, shift + 1):
                if dx == 0 and dy == 0: continue
                bs = np.roll(np.roll(b_, dy, axis=0), dx, axis=1)
                best = np.minimum(best, np.abs(a_ - bs).max(axis=2))
        d = best > tol
    d[:top] = False
    pct = 100 * d[top:].mean()
    vis = (np.asarray(A) * 0.35).astype('uint8'); vis[d] = (255, 0, 60)
    Image.fromarray(vis).save(os.path.join(out, name + '.diff.png'))
    rows.append((name, pct, ('PASS' if pct <= maxpct else 'FAIL') + (' ' + note if note else '')))
    t = lambda im: im.resize((200, int(200 * im.size[1] / im.size[0])))
    thumbs.append([t(A), t(B), t(Image.fromarray(vis))])
with open(os.path.join(out, 'table.md'), 'w') as f:
    f.write(f'tolerance: channel delta <= {tol}/255 ignored, status bar (top {STATUS_PT}pt) ignored, pass if <= {maxpct}% pixels differ\n\n| screen | diff % | result |\n|---|---|---|\n')
    for n, p, r in rows: f.write(f'| {n} | {"n/a" if p is None else f"{p:.2f}"} | {r} |\n')
if thumbs:
    H = max(max(i.size[1] for i in r) for r in thumbs)
    sheet = Image.new('RGB', (610, (H + 6) * len(thumbs)), (20, 20, 20))
    for i, r in enumerate(thumbs):
        for j, im in enumerate(r): sheet.paste(im, (j * 205, i * (H + 6)))
    sheet.save(os.path.join(out, 'contact.png'))
print(open(os.path.join(out, 'table.md')).read())
sys.exit(1 if any(r[1] is None or r[1] > maxpct for r in rows) else 0)
