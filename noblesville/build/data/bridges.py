"""Bridge decks: LiDAR class 17 points along mapped bridge segments -> cross-section ribbons"""
import pickle,os,json,math,numpy as np,shapely
from cfg import *; from ptile import gz; import ptile
ptile.DEM=np.load(S+'out/dem12.npy',mmap_mode='r');BR=pickle.load(open(S+'out/brseg.pkl','rb'));D={}
def deck(k):
    if k not in D: p=S+f'rec/{k}.pkl';d=pickle.load(open(p,'rb'))['deck'] if os.path.exists(p) else None;D[k]=d if d is not None else np.zeros((0,3),np.float32)
    return D[k]
HW={0:12,1:11,2:9,3:7,4:6,5:5,6:4,7:2,8:2.6};out=[];miss=0
for g,cl in sorted(BR,key=lambda t:t[1]):
    if g.length<2: continue
    L=g.length;c=np.asarray(g.coords);a,b=c[0],c[-1];b0=g.bounds;ks={f'{230000+1250*int(math.floor((x/FT+OX-230000)/1250))}_{1746250+1250*int(math.floor((y/FT+OY-1746250)/1250))}' for x in(b0[0]-20,b0[2]+20) for y in(b0[1]-20,b0[3]+20)}
    P=np.concatenate([deck(k) for k in ks]);m=(P[:,0]>b0[0]-40)&(P[:,0]<b0[2]+40)&(P[:,1]>b0[1]-40)&(P[:,1]<b0[3]+40);P=P[m]
    n=max(2,int(math.ceil((L+16)/4))+1);S_=np.linspace(-8,L+8,n);rows=[];hw=HW[cl]
    for s in S_:
        t=min(max(s,0),L);p=np.array(g.interpolate(t).coords[0]);q=np.array(g.interpolate(min(t+.5,L)).coords[0])-np.array(g.interpolate(max(t-.5,0)).coords[0]);q/=max(1e-6,np.hypot(*q));p=p+q*(s-t);nr=np.array([-q[1],q[0]]);d=P[:,:2]-p if len(P) else np.zeros((0,2));u=d@q;v=d@nr;m=(np.abs(u)<2.2)&(np.abs(v)<hw+9)
        if m.sum()>=12:
            vv=v[m];z=P[m,2];zz=np.median(z);k=np.abs(z-zz)<1.6;vv=vv[k];z=z[k];o=np.sort(vv);j=np.searchsorted(o,0);lo=hi=0
            i=max(j-1,0)
            while i>0 and o[i]-o[i-1]<1.6: i-=1
            lo=o[i];i=min(j,len(o)-1)
            while i<len(o)-1 and o[i+1]-o[i]<1.6: i+=1
            hi=o[i];k=(vv>=lo)&(vv<=hi);near=np.abs(vv)<max(2,hw*.6);zc=np.median(z[near]) if near.sum()>3 else np.median(z[k]) if k.any() else zz
            if hi-lo>1.2: rows.append([p,nr,lo,hi,zc,1]);continue
        rows.append([p,nr,None,None,None,0])
    ok=[r for r in rows if r[5]]
    if len(ok)<2: miss+=1;continue
    lo=np.median([r[2] for r in ok]);hi=np.median([r[3] for r in ok]);first=next(i for i,r in enumerate(rows) if r[5]);last=len(rows)-1-next(i for i,r in enumerate(rows[::-1]) if r[5]);R=[]
    for i,r in enumerate(rows):
        if r[5]: z=r[4]
        elif first<i<last: i0=max(j for j in range(i) if rows[j][5]);i1=min(j for j in range(i,len(rows)) if rows[j][5]);f=(i-i0)/(i1-i0);z=rows[i0][4]*(1-f)+rows[i1][4]*f
        else: z=float(gz(*r[0]))+.02
        l=lo if not r[5] else np.clip(r[2],lo-1,lo+1);h=hi if not r[5] else np.clip(r[3],hi-1,hi+1);A=r[0]+r[1]*l;B=r[0]+r[1]*h;R.append([round(float(v),2) for v in(A[0],A[1],B[0],B[1],z-160)])
    if len(R)>4: Z=np.array([r[4] for r in R]);Z2=np.convolve(np.pad(Z,1,'edge'),[.25,.5,.25],'valid');[r.__setitem__(4,round(float(z),2)) for r,z in zip(R,Z2)]
    ln=shapely.Polygon([r[:2] for r in R]+[r[2:4] for r in R[::-1]]).buffer(0)
    if any(ln.intersection(o[2]).area>.6*ln.area and abs(np.mean([r[4] for r in R])-o[3])<1.5 for o in out): continue
    out.append((cl,R,ln,float(np.mean([r[4] for r in R]))))
# Potter's Covered Bridge: straight deck between the banks (its roof hides the deck from the LiDAR)
a,b=np.array([1136.25,2965.]),np.array([1138.05,3060.]);za,zb=float(gz(*a)),float(gz(*b));t=(b-a)/np.hypot(*(b-a));n=np.array([-t[1],t[0]])*3.5
out.append((7,[[round(float(v),2) for v in(*(a+(b-a)*f+n),*(a+(b-a)*f-n),za+(zb-za)*f+.05-160)] for f in np.linspace(0,1,16)],None,0))
json.dump([[c,r] for c,r,_,_ in out],open(S+'out/bridges.json','w'),separators=(',',':'));print('bridges',len(out),'no deck data',miss,'bytes',os.path.getsize(S+'out/bridges.json'))
