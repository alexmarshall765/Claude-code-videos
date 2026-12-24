"""Mosaic the 2 ft bare-earth tiles into one 1.2 m local-metre grid (row 0 = south)."""
import rasterio,cv2,numpy as np,time,os
from cfg import *
from concurrent.futures import ThreadPoolExecutor
N=12288+17; r=1.2; t0=time.time()
def rd(t):
    with rasterio.open(S+f'dem/{t[0]}_{t[1]}.tif') as f: a=f.read(1)
    a=a[::-1].copy(); a[a<-1e5]=np.nan; return t,a
T=tiles_ft(pad=20); xs=[t[0] for t in T]; ys=[t[1] for t in T]; x0,y0=min(xs),min(ys); W=int((max(xs)-x0)/1250+1)*625; H=int((max(ys)-y0)/1250+1)*625
M=np.full((H,W),np.nan,np.float32)
with ThreadPoolExecutor(8) as ex:
    for t,a in ex.map(rd,T): i=(t[1]-y0)//2; j=(t[0]-x0)//2; M[i:i+625,j:j+625]=a
print(np.isnan(M).mean(),time.time()-t0); M[np.isnan(M)]=np.nanmedian(M)
M=cv2.GaussianBlur(M,(3,3),.7)
g=(np.arange(N)*r); mx=((X0+g)/FT+OX-x0)/2-.5; my=((Y0+g)/FT+OY-y0)/2-.5
out=np.lib.format.open_memmap(S+'out/dem12.npy','w+',np.float32,(N,N))
for a in range(0,N,1024):
    q=my[a:a+1024]; lo=max(0,int(q[0])-2); hi=int(q[-1])+4
    for b in range(0,N,1024):
        p=mx[b:b+1024]; l2=max(0,int(p[0])-2); h2=int(p[-1])+4
        X,Y=np.meshgrid(p-l2,q-lo); out[a:a+1024,b:b+1024]=cv2.remap(M[lo:hi,l2:h2],X.astype(np.float32),Y.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)*FT
out.flush(); print(out.min(),out.max(),time.time()-t0)
