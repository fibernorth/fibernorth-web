import sys
from PIL import Image, ImageEnhance, ImageFilter
import os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')+'/'
SRC={
 'drill':R+'marketing/photos/fiber-2026/06-drill-roadside-setup.jpg',
 'yard':R+'public/images/yard-pristine.jpg',
 'dusk':R+'public/images/hero-estate.jpg',
 'loghome':R+'public/images/house-garage.jpg',
 'lawn':R+'public/images/cta-bg.jpg',
 'whitehouse':R+'public/images/projects/septic-yard.jpg',
 'barnbox':R+'marketing/photos/fiber-2026/05-house-box-pole-barn.jpg',
 'falllawn':R+'marketing/photos/fiber-2026/04-pedestals-fall-lawn.jpg',
}
# (name, source, ratio w/h, out size, focal x, focal y, zoom 1=max crop)
JOBS=[
 ('drill-land','drill',1.91,(1200,628),0.40,0.55,1.0),
 ('yard-land','yard',1.91,(1200,628),0.50,0.55,1.0),
 ('dusk-land','dusk',1.91,(1200,628),0.52,0.55,1.0),
 ('loghome-land','loghome',1.91,(1200,628),0.55,0.45,1.0),
 ('lawn-land','lawn',1.91,(1200,628),0.55,0.60,1.0),
 ('whitehouse-land','whitehouse',1.91,(1200,628),0.55,0.55,1.0),
 ('drill-sq','drill',1.0,(1200,1200),0.33,0.55,1.0),
 ('yard-sq','yard',1.0,(1200,1200),0.45,0.50,1.0),
 ('dusk-sq','dusk',1.0,(1200,1200),0.50,0.55,1.0),
 ('loghome-sq','loghome',1.0,(1200,1200),0.60,0.50,1.0),
 ('lawn-sq','lawn',1.0,(1200,1200),0.60,0.55,1.0),
 ('barnbox-sq','barnbox',1.0,(1200,1200),0.50,0.40,1.0),
 ('drill-port','drill',0.8,(960,1200),0.30,0.55,1.0),
 ('barnbox-port','barnbox',0.8,(960,1200),0.50,0.45,1.0),
 ('yard-port','yard',0.8,(960,1200),0.40,0.50,1.0),
 ('dusk-port','dusk',0.8,(960,1200),0.48,0.55,1.0),
]
def crop(im, ratio, fx, fy, zoom):
    W,H=im.size
    if W/H>ratio: ch=H*zoom; cw=ch*ratio
    else: cw=W*zoom; ch=cw/ratio
    x=min(max(fx*W-cw/2,0),W-cw); y=min(max(fy*H-ch/2,0),H-ch)
    return im.crop((round(x),round(y),round(x+cw),round(y+ch)))
for name,src,ratio,size,fx,fy,z in JOBS:
    im=Image.open(SRC[src]).convert('RGB')
    c=crop(im,ratio,fx,fy,z)
    # never upscale beyond the source: keep native size if smaller than target
    if c.width<size[0]:
        # under-size source: exact ratio at native resolution (no upscaling)
        if abs(ratio-1.0)<1e-6: k=min(c.size); ex=(k,k)
        elif abs(ratio-0.8)<1e-6: k=c.height//5; ex=(4*k,5*k)
        else: ex=(c.width, round(c.width/ratio))
        out=c.resize(ex,Image.LANCZOS)
    else:
        out=c.resize(size,Image.LANCZOS)
    out=ImageEnhance.Contrast(out).enhance(1.06)
    out=ImageEnhance.Color(out).enhance(1.08)
    out=out.filter(ImageFilter.UnsharpMask(radius=1.2,percent=60,threshold=3))
    out.save(f''+R+'marketing/photos/google-pmax/{name}.jpg',quality=90)
    print(name,out.size)
