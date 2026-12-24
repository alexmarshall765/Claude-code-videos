"""Bundle everything into one offline HTML. usage: bundle.py <out.html> [half-size in metres for a small test build]"""
import sys,json,glob,os,re,math,numpy as np,subprocess,time
from pyproj import Transformer
from cfg import *
out=sys.argv[1];lim=float(sys.argv[2]) if len(sys.argv)>2 else None;YT=Y0+EXT;t0=time.time()
rd=lambda p:open(S+'out/'+p,'rb').read();J=lambda p:json.load(open(S+'out/'+p));blobs=[];items={};o=0
def add(b): global o;blobs.append(b);o+=len(b);return o-len(b)
for k,f in(('terr','terr.bin'),('water','water.bin'),('b','b.bin'),('t','t.bin'),('v','v.bin'),('c','c.bin')): b=rd(f);items[k]=[add(b),len(b)]
TS={0:(76.8,192),1:(153.6,96),2:(307.2,48),3:(1228.8,12),4:(4915.2,3)};tiles={str(l):[] for l in TS};sz={}
BUD=84.0e6   # binary budget: keeps the page below 100 MB
rank={(k//96*2+i)*192+k%96*2+j:n for n,k in enumerate(J('sel.json')['l1']) for i in(0,1) for j in(0,1)}
def order(f): l,k=map(int,re.match(r'(\d)_(\d+)\.avif',os.path.basename(f)).groups());return (l==0,rank.get(k,9999) if l==0 else l,k)
skip=0
for f in sorted(glob.glob(S+'til/*.avif'),key=order):
    l,k=map(int,re.match(r'(\d)_(\d+)\.avif',os.path.basename(f)).groups());T,n=TS[l]
    if lim and l<3 and max(abs(X0+(k%n+.5)*T),abs(YT-(k//n+.5)*T))>lim: continue
    if l==0 and o+os.path.getsize(f)>BUD: skip+=1;continue
    b=open(f,'rb').read();tiles[str(l)].append([k,add(b),len(b)]);sz[l]=sz.get(l,0)+len(b)
# 0.6 m tiles are only stored where the 0.3 m ones are missing
t=Transformer.from_crs(6459,4326,always_xy=True);pt=np.array([[0,0],[5000,0],[0,5000],[-5000,-5000],[7000,6000]],float);lo,la=t.transform(pt[:,0]/FT+OX-1,pt[:,1]/FT+OY+3);A=np.c_[np.ones(5),pt];ga=np.linalg.lstsq(A,la,rcond=None)[0];go=np.linalg.lstsq(A,lo,rcond=None)[0]
LM=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'landmarks.json')))
meta=dict(total=o,items=items,tiles=tiles,terr=J('terr.json'),b=J('b.json'),t=J('t.json'),v=J('v.json'),c=J('c.json'),bridges=J('bridges.json'),landmarks=LM['landmarks'],start=LM['start'],special=LM.get('special',{}),geo=[float(ga[0]),float(go[0]),float(ga[1]),float(ga[2]),float(go[1]),float(go[2])])
raw=b''.join(blobs);BS=7*600000;parts=[raw[i:i+BS] for i in range(0,len(raw),BS)];meta['len']=[len(p) for p in parts]
def enc(b):
    n=len(b);a=np.frombuffer(b+b'\0'*(-n%7),np.uint8).reshape(-1,7).astype(np.uint16);s=np.empty((len(a),8),np.uint8)
    s[:,0]=a[:,0]>>1
    for i in range(1,7): s[:,i]=((a[:,i-1]<<(7-i))|(a[:,i]>>(i+1)))&127
    s[:,7]=a[:,6]&127;s=s.ravel();lt=np.zeros(len(s),bool);lt[:-1]=(s[:-1]==60)&((s[1:]==47)|(s[1:]==33));lt[-1]=s[-1]==60
    e=(s==0)|(s==13)|lt;w=np.ones(len(s),np.int64)+e;pos=np.cumsum(w)-w;r=np.empty(w.sum(),np.uint8);r[pos[~e]]=s[~e];r[pos[e]]=0xC2;r[pos[e]+1]=np.where(s[e]==0,0x80,np.where(s[e]==13,0x81,0x82));return r.tobytes()
A_=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','app','');subprocess.run(['npx','--yes','esbuild@0.28.2',A_+'main.js','--bundle','--minify','--format=iife','--target=es2021',f'--alias:three={S}tj/package/build/three.module.js','--outfile='+S+'out/app.min.js','--log-level=warning','--legal-comments=none'],check=True,cwd=A_)
js=open(S+'out/app.min.js',encoding='utf-8').read().replace('</script','<\\/script');tp=open(A_+'template.html',encoding='utf-8').read();h,f=tp.split('<!--DATA-->')
mj=json.dumps(meta,separators=(',',':'),ensure_ascii=True).replace('</','<\\/')
with open(out,'wb') as F:
    F.write(h.encode());F.write(b'<script id="nb" type="application/json">'+mj.encode()+b'</script>\n')
    for i,p in enumerate(parts): F.write(b'<script id="d%d" type="text/plain">'%i+enc(p)+b'</script><script>nbp(%d,%d)</script>\n'%(i+1,len(parts)))
    F.write(f.replace('/*APP*/','\x00').encode().replace(b'\x00',js.encode()))
print('0.15 m tiles left out for size',skip);print('html',round(os.path.getsize(out)/1e6,2),'MB  binary',round(len(raw)/1e6,2),{k:round(v[1]/1e6,2) for k,v in items.items()},'tiles MB',{k:(len(tiles[str(k)]),round(v/1e6,2)) for k,v in sorted(sz.items())},'json',len(mj)//1000,'KB js',len(js)//1000,'KB',round(time.time()-t0,1),'s')
