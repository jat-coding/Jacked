import sys
from PIL import Image, ImageChops
import numpy as np
D=sys.argv[1]; w=sys.argv[2]
for n in "home routines library friends metrics profile workout-detail badges exercise-info start-workout".split():
    try:
        a=Image.open(f"{D}/pwa/{n}-{w}.png").convert("RGB"); b=Image.open(f"{D}/ios/{n}-{w}.png").convert("RGB")
    except Exception as e: print(n,"missing"); continue
    if a.size!=b.size: b=b.resize(a.size)
    A=np.asarray(a).astype(int); B=np.asarray(b).astype(int)
    top=int(a.size[1]*0.07)  # mask status bar
    d=(np.abs(A-B).max(axis=2)>24)[top:]
    print(n, a.size, b.size, "strict %.2f"%(100*d.mean()))
    Image.fromarray((d*255).astype('uint8')).save(f"{D}/diff-{n}-{w}.png")
