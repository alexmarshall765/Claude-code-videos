import sys,cv2,numpy as np,os,time
from multiprocessing import Pool
from cfg import *
R=.3; N=int(round(EXT/R)); cv2.setNumThreads(1)
def go(a):
    y,j=a  # process output blocks of 1024 px rows x full? use output block (bx,by) 2048
    bx,by=j; n=2048; M=np.lib.format.open_memmap(S+f'out/mos{y}.npy','r+')
    x=(X0+(bx*n+np.arange(n)+.5)*R)/FT+OX; yy=(Y0+(by*n+np.arange(n)+.5)*R)/FT+OY  # row0=south
    tx0=230000+1250*int((x[0]-4-230000)//1250);tx1=230000+1250*int((x[-1]+4-230000)//1250);ty0=1746250+1250*int((yy[0]-4-1746250)//1250);ty1=1746250+1250*int((yy[-1]+4-1746250)//1250)
    W=(tx1-tx0)//1250+1;H=(ty1-ty0)//1250+1;buf=np.zeros((H*1250,W*1250,3),np.uint8)
    for a_ in range(H):
        for b in range(W):
            im=cv2.imread(S+f'img{y}/{tx0+b*1250}_{ty0+a_*1250}.jpg')
            if im is not None: buf[a_*1250:(a_+1)*1250,b*1250:(b+1)*1250]=im[::-1]
    X,Y=np.meshgrid((x-tx0-.5).astype(np.float32),(yy-ty0-.5).astype(np.float32))
    M[by*n:(by+1)*n,bx*n:(bx+1)*n]=cv2.remap(buf,X,Y,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
if __name__=='__main__':
    t=time.time(); print(N)
    for y in (26,25):
        np.lib.format.open_memmap(S+f'out/mos{y}.npy','w+',np.uint8,(N,N,3)).flush()
    with Pool(4) as p: p.map(go,[(y,(i,j)) for y in(26,25) for i in range(N//2048) for j in range(N//2048)],chunksize=4)
    print(time.time()-t)
