"""Trees from LiDAR canopy tops -> out/t.bin"""
import pickle,glob,json,numpy as np,cv2
from cfg import *; from packlib import Pack
W=np.load(S+'out/mos26.npy',mmap_mode='r');T=[]
for f in sorted(glob.glob(S+'rec/*.pkl')):
    t=pickle.load(open(f,'rb'))['trees']
    if t is None or not len(t): continue
    x,y,h,r,d=t.T;m=(x>X0+1)&(x<X0+EXT-1)&(y>Y0+1)&(y<Y0+EXT-1)&(r>.7)&(d>1.2);t=t[m];x,y,h,r,d=t.T
    if not len(t): continue
    i0=max(0,int((y.min()-Y0)/.3)-30);j0=max(0,int((x.min()-X0)/.3)-30);A=W[i0:int((y.max()-Y0)/.3)+30,j0:int((x.max()-X0)/.3)+30].astype(np.float32);b,g,rr=A[...,0],A[...,1],A[...,2];s=A.sum(2)+1
    G=cv2.blur((((g-rr)/s>.012)&((g-b)/s>.02)&(s<330)).astype(np.float32),(9,9));ii=np.clip(((y-Y0)/.3).astype(int)-i0,0,A.shape[0]-1);jj=np.clip(((x-X0)/.3).astype(int)-j0,0,A.shape[1]-1);gr=G[ii,jj]
    T.append(np.c_[x,y,h,r,d,gr])
T=np.concatenate(T);dn=T[:,4];print('trees',len(T),'density pct',np.percentile(dn,[5,25,50,75,95]).round(1),'green',np.percentile(T[:,5],[50,75,90,95]).round(2))
# no trees inside building outlines (newer buildings replaced them; the covered bridge hides them) or standing in open water
import shapely,zlib
Q=[b['poly'].buffer(-.4) for f in sorted(glob.glob(S+'bs/*.pkl')) for b in pickle.load(open(f,'rb'))];Q=[q for q in Q if not q.is_empty];ii,_=shapely.STRtree(Q).query(shapely.points(T[:,:2]),predicate='within');bad=np.zeros(len(T),bool);bad[ii]=True
w=np.cumsum(np.frombuffer(zlib.decompress(open(S+'out/water.bin','rb').read(),-15),np.uint8).reshape(3072,3072),1,dtype=np.uint8);wd=(w[np.clip(((T[:,1]-Y0)/4.8).astype(int),0,3071),np.clip(((T[:,0]-X0)/4.8).astype(int),0,3071)].astype(float)-128)/8
print('in buildings',bad.sum(),'in water',(wd>4).sum());T=T[~bad&~(wd>4)];dn=T[:,4]
ev=((T[:,5]>.25)&(dn>np.percentile(dn,35))&(T[:,2]>2.5));print('evergreen share',ev.mean())
CS=614.4;N=24;c=((T[:,1]-Y0)/CS).astype(int)*N+((T[:,0]-X0)/CS).astype(int);o=np.lexsort((T[:,0],c));T=T[o];c=c[o];ev=ev[o]
qx=np.floor((T[:,0]-X0-(c%N)*CS)*4).astype(int);qy=np.floor((T[:,1]-Y0-(c//N)*CS)*4).astype(int);h=np.clip(np.round(T[:,2]/.2),6,255);r=np.clip(np.round(np.maximum(np.minimum(T[:,3]*1.12,T[:,2]*.62+.4),np.where(ev,.12,.2)*T[:,2])/.1),6,255)
P=Pack();P.add('cc',np.bincount(c,minlength=N*N),'uint16');P.add('x',qx,'uint16');P.add('y',qy,'uint16');P.add('h',h,'uint8');P.add('r',r,'uint8');P.add('k',ev.astype(int),'uint8');H,n,d=P.done();open(S+'out/t.bin','wb').write(d);json.dump(dict(h=H,raw=n,n=len(T)),open(S+'out/t.json','w'));print('bytes',len(d),'per tree',len(d)/len(T))
