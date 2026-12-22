import sys,glob,os
from PIL import Image,ImageFilter,ImageChops
import numpy as np
sim='/tmp/jp35/sim';pwa='/tmp/jp35/pwa'
for f in sorted(glob.glob(sim+'/[!.]*.png')):
    n=os.path.basename(f); p=pwa+'/'+n
    if not os.path.exists(p): print(n,'noweb');continue
    a=Image.open(f).convert('RGB'); b=Image.open(p).convert('RGB')
    if a.size!=b.size: b=b.resize(a.size)
    w,h=a.size; s=w/int(n.split('@')[1][:3])
    top=int(60*s)
    A=np.asarray(a.filter(ImageFilter.GaussianBlur(1)),dtype=int)[top:]; B=np.asarray(b.filter(ImageFilter.GaussianBlur(1)),dtype=int)[top:]
    best=1e9
    for dy in range(-2,3,2):
      for dx in range(-2,3,2):
        Bs=np.roll(np.roll(B,dy,0),dx,1)
        d=(np.abs(A-Bs).max(2)>40).mean()*100
        best=min(best,d)
    print(f"{n:32s}{best:6.2f}", a.size, b.size)
