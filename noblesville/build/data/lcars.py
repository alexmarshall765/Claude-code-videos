"""Parked vehicles from LiDAR (Feb 2024): matched filter for car-sized objects standing on pavement. -> cars/{k}.npy  x,y,angle,suv,b,g,r"""
import sys,os,pickle,math,time,numpy as np,cv2
from scipy import fft as sf
from cfg import *; import ptile
cv2.setNumThreads(1);R=.25;NA=16;T=[]
def init():
    ptile.DEM=np.load(S+'out/dem12.npy',mmap_mode='r');n=31;y,x=(np.mgrid[0:n,0:n]-n//2)*R
    for a in range(NA):
        t=a*math.pi/NA;u=np.abs(x*math.cos(t)+y*math.sin(t));v=np.abs(-x*math.sin(t)+y*math.cos(t));I=((u<2.15)&(v<.85)).astype(np.float32);O=(((u>2.75)&(u<3.1)&(v<.7))|((v>1.15)&(v<1.4)&(u<1.7))).astype(np.float32);K=np.zeros((1560,1560),np.float32);K[:31,:31]=(I/I.sum()-.75*O/O.sum())[::-1,::-1];K=np.roll(K,(-15,-15),(0,1));T.append((sf.rfft2(K).astype(np.complex64),None,((u<2.5)&(v<1.15))))
def run(k):
    of=S+f'cars/{k}.npy'
    if os.path.exists(of): return 0
    tx,ty=map(int,k.split('_'));x0=(tx-OX)*FT;y0=(ty-OY)*FT;W=1250*FT;d=np.load(S+f'pts/{k}.npz');m=np.isin(d['c'],(1,3,4,5,6));x=d['x'][m]*.01*FT;y=d['y'][m]*.01*FT;h=d['z'][m]*.01*FT-ptile.gz(x+x0,y+y0);n=int(W/R)+1
    I=(np.minimum((y/R),n-1).astype(int),np.minimum((x/R),n-1).astype(int));H=np.zeros((n,n),np.float32);ok=(h>.45)&(h<2.5);np.maximum.at(H,(I[0][ok],I[1][ok]),h[ok].astype(np.float32));hi=np.zeros((n,n),np.uint8);q=h>2.6;hi[I[0][q],I[1][q]]=1;K=cv2.dilate(hi,np.ones((3,3),np.uint8))
    if os.path.exists(S+f'rec/{k}.pkl'):
        for b in pickle.load(open(S+f'rec/{k}.pkl','rb'))['b']: cv2.fillPoly(K,[np.round((np.asarray(b['poly'].buffer(.3).exterior.coords)-[x0,y0])/R).astype(np.int32)],1)
    H[K>0]=0;G=cv2.morphologyEx(H,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5)));C=(G>.5).astype(np.float32);out=[]
    ph=cv2.imread(S+f'img26/{k}.jpg')[::-1]
    if C.sum()>40:
        # pavement in the photo: grey, not dark green or brown
        P=cv2.resize(cv2.blur(ph,(3,3)),(n,n)).astype(np.float32);sat=P.max(2)-P.min(2);lum=P.mean(2);pv=cv2.blur((((sat<27)&(lum>62)&(lum<215))|(lum<48)).astype(np.float32),(33,33))
        CF=sf.rfft2(C,(1560,1560));B=np.full((n,n),-9,np.float32);A=np.zeros((n,n),np.uint8)
        for q_,(I_,_,_) in enumerate(T):
            v_=sf.irfft2(CF*I_,(1560,1560))[:n,:n];w_=v_>B;B[w_]=v_[w_];A[w_]=q_
        B[pv<.55]=0
        while len(out)<900:
            i=int(B.argmax());v=B.flat[i]
            if v<.60: break
            r,c=divmod(i,n);a=int(A[r,c]);M=T[a][2];s=slice(max(0,r-15),r+16),slice(max(0,c-15),c+16);M=M[max(0,15-r):M.shape[0]-max(0,r+16-n),max(0,15-c):M.shape[1]-max(0,c+16-n)];z=G[s][M];z=z[z>.5]
            # suppress neighbours that would overlap this car
            t=a*math.pi/NA;yy,xx=np.mgrid[s[0].start:min(n,r+16),s[1].start:min(n,c+16)];u=np.abs((xx-c)*math.cos(t)+(yy-r)*math.sin(t))*R;w=np.abs(-(xx-c)*math.sin(t)+(yy-r)*math.cos(t))*R;B[s][(u<4.3)&(w<1.95)]=0
            top=np.percentile(z,92) if len(z)>12 else 0
            if not 1.15<top<2.25: continue
            px=(c+.5)*R;py=(r+.5)*R;ix=np.clip(((px+np.outer(np.linspace(-1.4,1.4,8),[math.cos(t)]).ravel()[:,None]+np.linspace(-.5,.5,4)*-math.sin(t))/FT).astype(int),0,1249);iy=np.clip(((py+np.linspace(-1.4,1.4,8)[:,None]*math.sin(t)+np.linspace(-.5,.5,4)*math.cos(t))/FT).astype(int),0,1249)
            col=ph[iy,ix].reshape(-1,3).astype(np.float32);l=col.mean(1);col=np.median(col[l>=np.percentile(l,50)],0);out.append((x0+px,y0+py,t,top>1.62,*col,v))
    os.makedirs(S+'cars',exist_ok=True);np.save(of,np.array(out,np.float32).reshape(-1,8));return len(out)
if __name__=='__main__':
    if len(sys.argv)>3 and sys.argv[1]=='view':
        init();k=sys.argv[2];a,b,sz=map(int,sys.argv[3:6]);t=time.time();run(k);C=np.load(S+f'cars/{k}.npy');print(k,len(C),'cars',round(time.time()-t,1),'s');tx,ty=map(int,k.split('_'));v=cv2.resize(cv2.imread(S+f'img26/{k}.jpg'),None,fx=3,fy=3)
        for c in C: cv2.polylines(v,[cv2.boxPoints((((float(c[0])-(tx-OX)*FT)/FT*3,((ty+1250-OY)*FT-float(c[1]))/FT*3),(4.6/FT*3,1.85/FT*3),-math.degrees(c[2]))).astype(np.int32)],True,(0,255,255),2)
        cv2.imwrite(S+f'out/lc_{k}.jpg',v[b*3:(b+sz)*3,a*3:(a+sz)*3],[1,88]);sys.exit()
    from multiprocessing import Pool
    K=[f[:-4] for f in os.listdir(S+'rec') if f.endswith('.pkl')];t=time.time()
    with Pool(int(sys.argv[1]),init) as p: n=sum(p.imap_unordered(run,K,4))
    print('tiles',len(K),'new cars',n,round(time.time()-t,1),'s')
