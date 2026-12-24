"""Estimate aerial-photo building lean (shift per metre of height) by matching roof outlines to image edges."""
import numpy as np,cv2,math,pickle,sys,os
from numba import njit
from cfg import *
G=np.arange(-.52,.521,.04)
@njit(cache=True)
def vote(gx,gy,X,Y,NX,NY,Hh,bid,nb,G,res,x0,ytop):
    n=len(G);V=np.zeros((nb,n,n),np.float32);C=np.zeros(nb);h,w=gx.shape
    for i in range(len(X)): C[bid[i]]+=1
    for i in range(len(X)):
        for a in range(n):
            y=Y[i]+G[a]*Hh[i];r=int((ytop-y)/res)
            if r<0 or r>=h: continue
            for b in range(n):
                c=int((X[i]+G[b]*Hh[i]-x0)/res)
                if c<0 or c>=w: continue
                V[bid[i],a,b]+=abs(gx[r,c]*NX[i]+gy[r,c]*NY[i])/C[bid[i]]
    return V
def outline(b,step=.6):
    from shapely import contains_xy
    c=np.asarray(b['poly'].exterior.coords);out=[]
    for p,q in zip(c[:-1],c[1:]):
        d=q-p;L=math.hypot(*d)
        if L<1.5: continue
        t=(np.arange(int(L/step))+.5)*step/L;t=t[t<1];pt=p+t[:,None]*d;out.append(np.c_[pt,np.full(len(t),d[1]/L),np.full(len(t),-d[0]/L)])
    if not out: return None
    o=np.concatenate(out);z=np.full(len(o),np.nan);cx,cy=b['poly'].centroid.coords[0]
    ix=o[:,0]+(cx-o[:,0])*.03;iy=o[:,1]+(cy-o[:,1])*.03
    for f,q in b['faces']: m=contains_xy(f.buffer(.05),ix,iy);z[m]=q[0]*ix[m]+q[1]*iy[m]+q[2]
    m=~np.isnan(z);o=o[m];z=z[m]-b['g'];return np.c_[o,z] if len(o)>8 else None
def edges(im):
    g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32);g=cv2.GaussianBlur(g,(0,0),1.);gx=cv2.Sobel(g,cv2.CV_32F,1,0);gy=-cv2.Sobel(g,cv2.CV_32F,0,1);m=np.hypot(gx,gy);k=np.minimum(1,60/np.maximum(m,1e-3))/60;return gx*k,gy*k
def field(im,B,x0,ytop,res):
    O=[(i,outline(b)) for i,b in enumerate(B) if b['faces']];O=[(i,o) for i,o in O if o is not None and np.median(o[:,4])>2]
    if len(O)<3: return None
    A=np.concatenate([o for _,o in O]);bid=np.concatenate([np.full(len(o),k) for k,(_,o) in enumerate(O)]);gx,gy=edges(im)
    V=vote(gx,gy,A[:,0],A[:,1],A[:,2],A[:,3],A[:,4],bid,len(O),G,res,x0,ytop);V-=V.mean((1,2),keepdims=True)
    c=np.array([B[i]['poly'].centroid.coords[0] for i,_ in O]);h=np.array([np.median(o[:,4]) for _,o in O]);wt=np.minimum(h,14)*np.sqrt([len(o) for _,o in O]);S_=np.zeros((len(O),2));Q=np.zeros(len(O))
    for k in range(len(O)):
        d=np.hypot(*(c-c[k]).T);w=np.exp(-(d/70)**2)*wt;v=cv2.GaussianBlur((V*w[:,None,None]).sum(0)/w.sum(),(0,0),.7);a,b=np.unravel_index(v.argmax(),v.shape);S_[k]=G[b],G[a];Q[k]=v.max()/v.std()
    return [i for i,_ in O],c,S_,Q
if __name__=='__main__':
    for k in sys.argv[1:]:
        tx,ty=map(int,k.split('_'));B=pickle.load(open(S+f'rec/{k}.pkl','rb'))['b'];x0=(tx-OX)*FT;yt=(ty+1250-OY)*FT
        for y in(26,25):
            im=cv2.imread(S+f'img{y}/{k}.jpg');r=field(im,B,x0,yt,FT);i,c,s,q=r
            print(k,y,len(i),'median',np.median(s,0).round(2),'IQR',np.percentile(s,[10,90],axis=0).round(2).tolist(),'q',np.median(q).round(2))
            v=cv2.resize(im,None,fx=2,fy=2)
            for j,n in enumerate(i):
                for off,col in((0,(0,0,255)),(1,(0,255,0))):
                    o=outline(B[n]);p=o[:,:2]+off*s[j]*o[:,4:5];
                    for a in p: cv2.circle(v,(int((a[0]-x0)/FT*2),int((yt-a[1])/FT*2)),1,col,-1)
            cv2.imwrite(S+f'out/lean_{k}_{y}.jpg',v)
