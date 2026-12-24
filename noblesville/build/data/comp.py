"""True-ortho compositing from two photo years + LiDAR building models. Works in local-metre windows, row 0 = south."""
import numpy as np,cv2,pickle,os,sys,math,shapely
from cfg import *
from lean import field,outline
cv2.setNumThreads(1)
def tiles_for(x0,y0,x1,y1):
    f=lambda v,o,b:int(math.floor((v/FT+o-b)/1250))
    return [f'{230000+1250*i}_{1746250+1250*j}' for i in range(f(x0,OX,230000),f(x1,OX,230000)+1) for j in range(f(y0,OY,1746250),f(y1,OY,1746250)+1)]
def leans(k):
    """per building lean for both years, cached"""
    p=S+f'lean/{k}.npy'
    if os.path.exists(p): return np.load(p)
    B=pickle.load(open(S+f'rec/{k}.pkl','rb'))['b'];tx,ty=map(int,k.split('_'));x0=(tx-OX)*FT;yt=(ty+1250-OY)*FT;out=np.full((len(B),4),np.nan)
    if B:
        C=np.array([b['poly'].centroid.coords[0] for b in B])
        for q,y in enumerate((26,25)):
            r=field(cv2.imread(S+f'img{y}/{k}.jpg'),B,x0,yt,FT)
            if r is None: out[:,2*q:2*q+2]=0;continue
            i,c,s,_=r
            for n in range(len(B)): out[n,2*q:2*q+2]=s[np.hypot(*(c-C[n]).T).argmin()]
    os.makedirs(S+'lean',exist_ok=True);np.save(p,out);return out
_c={}
def blds(k):
    if k not in _c:
        if not os.path.exists(S+f'rec/{k}.pkl'): _c[k]=[]
        else:
            B=pickle.load(open(S+f'rec/{k}.pkl','rb'))['b'];L=leans(k);_c[k]=[(b,L[i],k,i) for i,b in enumerate(B)]
        if len(_c)>40: _c.pop(next(iter(_c)))
    return _c[k]
SUN=[(math.radians(200),math.radians(41)),(math.radians(217),math.radians(38.5))]   # photo sun: 2026, 2025 (from sun.py)
def shmask(H,r,az,el,maxh=45):
    """cast-shadow mask of a height raster (row 0 = south)"""
    h,w=H.shape;dx,dy=-math.sin(az),-math.cos(az);t=math.tan(el);m=np.zeros((h,w),bool);n=int(min(H.max(),maxh)/t/r)+1;st=max(1,int(.6/r))
    for s in range(1,n+1,st):
        j,i=int(round(dx*s)),int(round(dy*s))
        if abs(i)>=h or abs(j)>=w: break
        m[max(0,i):h+min(0,i),max(0,j):w+min(0,j)]|=H[max(0,-i):h-max(0,i),max(0,-j):w-max(0,j)]>s*r*t
    return m
def unshade(out,own,HH,m,r):
    """lift building shadows that both photo years share"""
    if HH.max()<3: return out
    q=max(1,int(round(.6/r)));h,w=own.shape;H=cv2.resize(HH,(w//q,h//q),interpolation=cv2.INTER_AREA);G=np.where(cv2.resize(m,(w//q,h//q),interpolation=cv2.INTER_AREA)>.5,shmask(H,r*q,*SUN[1]),shmask(H,r*q,*SUN[0])).astype(np.uint8)
    G=cv2.GaussianBlur(cv2.dilate(G,np.ones((5,5),np.uint8)).astype(np.float32),(0,0),1.);G=np.clip(cv2.resize(G,(w,h))*2-.5,0,1);G[own>0]=0
    L=cv2.GaussianBlur(out,(0,0),.35/r).mean(2);lb=cv2.boxFilter(L*(own==0),-1,(int(1.8/r)|1,)*2)/(cv2.boxFilter((own==0).astype(np.float32),-1,(int(1.8/r)|1,)*2)+1e-3)
    s=G*np.clip((80-(.65*lb+.35*L))/20,0,1);s=cv2.GaussianBlur(s,(0,0),.3/r);s[own>0]=0
    B=cv2.GaussianBlur(out,(0,0),.45/r);T=np.dstack([np.interp(B[...,c],XS[c],YS[c]) for c in range(3)]).astype(np.float32);
    # never brighter than the sunlit ground nearby
    q=max(1,int(round(1.2/r)));z=lambda m:cv2.resize(m.astype(np.float32),(w//q,h//q),interpolation=cv2.INTER_AREA);a1=z((own==0)&(s<.03)&(L>58)&(L<205));a2=z(s);bl=lambda m:cv2.GaussianBlur(m,(0,0),5.5)
    lit=bl(z(out*((own==0)&(s<.03)&(L>58)&(L<205))[...,None]))/(bl(a1)[...,None]+1e-3);ts=bl(z(T*s[...,None]))/(bl(a2)[...,None]+1e-3);c=np.where((bl(a1)[...,None]>.04)&(bl(a2)[...,None]>.004),np.clip(lit/np.maximum(ts,20),.45,1.04),.9);T*=cv2.resize(cv2.GaussianBlur(c,(0,0),1.5).astype(np.float32),(w,h))
    x=T+(out-B)*np.clip(T/np.maximum(B,8),1,2.2);s=s[...,None];return out*(1-s)+x*s
# shaded -> sunlit display values, matched on ground pixels either side of shadow edges (shcal.py)
XS=[[0,20,28,34,40,46,52,75,110,255],[0,17,26,32,37,43,50,75,110,255],[0,15,24,28,33,38,45,75,110,255]];YS=[[0,62,86,106,130,145,154,170,182,255],[0,72,98,117,140,156,166,178,188,255],[0,76,103,122,144,160,170,180,190,255]]
def px(c,x0,y0,r): return np.round(((np.asarray(c)-[x0,y0])/r-.5)*16).astype(np.int32)
def composite(a,b,x0,y0,r,walls=None):
    """a,b: uint8 BGR windows (2026,2025) with origin x0,y0 (outer SW corner) and pixel size r"""
    h,w=a.shape[:2];x1=x0+w*r;y1=y0+h*r;A=a.astype(np.float32);k=int(30/r)|1
    small=lambda m:cv2.resize(m,(w//8,h//8),interpolation=cv2.INTER_AREA)
    la=np.log(small(A)+6);lb=np.log(small(b.astype(np.float32))+6);g=cv2.GaussianBlur(la-lb,(0,0),40/r/8);Bm=np.clip((b.astype(np.float32)+6)*np.exp(cv2.resize(g,(w,h)))-6,0,255)
    HH=np.zeros((h,w),np.float32);SX=np.zeros((h,w,4),np.float32);own=np.zeros((h,w),np.uint8);Oa=np.zeros((h,w),np.uint8);Ob=np.zeros((h,w),np.uint8)
    BL=[q for t in tiles_for(x0,y0,x1,y1) for q in blds(t)]
    for bd,L,_,_ in BL:
        bb=bd['poly'].bounds
        if bb[2]<x0-8 or bb[0]>x1+8 or bb[3]<y0-8 or bb[1]>y1+8: continue
        F=bd['faces'] or [(bd['poly'],(0,0,bd['g']+(bd['h'] or 4.5)*.85))]
        for p,q in F:
            c0=np.floor((np.array(p.bounds[:2])-[x0,y0])/r).astype(int)-1;c1=np.ceil((np.array(p.bounds[2:])-[x0,y0])/r).astype(int)+2;c0=np.maximum(c0,0);c1=np.minimum(c1,[w,h])
            if (c1<=c0).any(): continue
            m=np.zeros((c1[1]-c0[1],c1[0]-c0[0]),np.uint8);cv2.fillPoly(m,[px(s.coords,x0+c0[0]*r,y0+c0[1]*r,r) for s in[p.exterior,*p.interiors]],1,shift=4);i,j=np.where(m);i+=c0[1];j+=c0[0]
            z=q[0]*(x0+(j+.5)*r)+q[1]*(y0+(i+.5)*r)+q[2]-bd['g'];HH[i,j]=np.maximum(z,.1);SX[i,j]=L;own[i,j]=1
        c=np.asarray(bd['poly'].exterior.coords);hm=np.median([q[0]*p.centroid.x+q[1]*p.centroid.y+q[2]-bd['g'] for p,q in F])
        for O,s in((Oa,L[:2]),(Ob,L[2:])):
            n=max(1,int(np.hypot(*s)*hm/.5))
            for t in range(n+1): cv2.fillPoly(O,[px(c+s*hm*t/n,x0,y0,r)],1,shift=4)
    X,Y=np.meshgrid(np.arange(w,dtype=np.float32),np.arange(h,dtype=np.float32))
    ra=cv2.remap(A,X+SX[...,0]*HH/r,Y+SX[...,1]*HH/r,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE);rb=cv2.remap(Bm,X+SX[...,2]*HH/r,Y+SX[...,3]*HH/r,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
    kr=np.ones((3,3),np.uint8);Oa=(cv2.dilate(Oa,kr,iterations=max(1,int(.4/r)))>0)&(own==0);Ob=(cv2.dilate(Ob,kr,iterations=max(1,int(.4/r)))>0)&(own==0)
    Y_=lambda m:cv2.GaussianBlur(m@np.array([.114,.587,.299],np.float32),(0,0),max(.5,.22/r));ya,yb=Y_(ra),Y_(rb)
    dark=np.clip((yb/np.maximum(ya,1)-1.35)/.45,0,1)*np.clip((92-ya)/22,0,1);dark[Ob]=0
    # vehicles / transient objects on pavement: keep whichever year is closest to the local pavement colour
    q=max(1,int(round(.6/r)));sm=lambda m:cv2.resize(np.clip(m,0,255).astype(np.uint8),(w//q,h//q),interpolation=cv2.INTER_AREA)
    ma,mb=cv2.medianBlur(sm(ra),17),cv2.medianBlur(sm(rb),17);da_=ma.astype(int).sum(2);bg=np.where((da_>=mb.astype(int).sum(2))[...,None],ma,mb);bg=cv2.resize(cv2.GaussianBlur(bg,(0,0),2),(w,h)).astype(np.float32)
    pv=(bg.max(2)-bg.min(2)<34)&(bg.mean(2)>88)&(own==0);wt=np.array([.6,.6,.6],np.float32);ea=np.sqrt((((ra-bg)*wt)**2).sum(2));eb=np.sqrt((((rb-bg)*wt)**2).sum(2))
    tr=((ea-eb>13)&(eb<20)&(ea>20)&pv&~Ob).astype(np.uint8);d1=max(1,int(round(.3/r)));k3=np.ones((3,3),np.uint8)
    tr=cv2.dilate(cv2.morphologyEx(cv2.morphologyEx(tr,cv2.MORPH_CLOSE,k3,iterations=2*d1),cv2.MORPH_OPEN,k3,iterations=d1),k3,iterations=2*d1);tr=(tr>0)&(eb<30)&~Ob&(own==0)
    dark=cv2.dilate(cv2.morphologyEx(dark,cv2.MORPH_CLOSE,np.ones((3,3))),k3,iterations=d1)*np.clip((yb/np.maximum(ya,1)-1.02)/.1,0,1);dark[Ob]=0
    dark=cv2.GaussianBlur(np.maximum(dark,tr.astype(np.float32)).astype(np.float32),(0,0),max(.6,.25/r))
    m=np.where(Oa&~Ob,1.,dark).astype(np.float32);m[Ob]=0;out=ra*(1-m[...,None])+rb*m[...,None]
    out=unshade(out,own,HH,m,r)
    both=(Oa&Ob).astype(np.uint8)
    if both.any(): out=cv2.inpaint(np.clip(out,0,255).astype(np.uint8),both,max(2,int(.8/r)),cv2.INPAINT_TELEA).astype(np.float32)
    return np.clip(out,0,255).astype(np.uint8),own,HH
if __name__=='__main__':
    x,y,sz,name=float(sys.argv[1]),float(sys.argv[2]),int(sys.argv[3]),sys.argv[4];R=.3;j=int((x-X0)/R);i=int((y-Y0)/R)
    a=np.load(S+'out/mos26.npy',mmap_mode='r')[i:i+sz,j:j+sz].copy();b=np.load(S+'out/mos25.npy',mmap_mode='r')[i:i+sz,j:j+sz].copy();import time;t=time.time()
    o,_,_=composite(a,b,X0+j*R,Y0+i*R,R);print(time.time()-t);cv2.imwrite(S+f'out/{name}.jpg',np.hstack([a[::-1],o[::-1]]),[1,92])
