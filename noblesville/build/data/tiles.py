"""True-ortho photo tiles -> AVIF pyramid. usage: tiles.py <procs> [x0 y0 x1 y1 local metres]  -> til/{l}_{key}.avif  (row 0 = north)"""
import sys,os,io,math,time,json,numpy as np,cv2
from multiprocessing import Pool
from PIL import Image
from cfg import *; import comp
cv2.setNumThreads(1);YT=Y0+EXT;Q={0:36,1:36,2:35,3:42,4:46}
def enc(a,q,p): b=io.BytesIO();Image.fromarray(a[...,::-1]).save(b,'AVIF',quality=q,speed=6,max_threads=1);open(p+'.t','wb').write(b.getvalue());os.replace(p+'.t',p)
def big(W,x0,y0,n,pad):
    j=int(round((x0-X0)/.3))-pad;i=int(round((y0-Y0)/.3))-pad;h=W.shape[0];ii=np.clip(np.arange(i,i+n+2*pad),0,h-1);jj=np.clip(np.arange(j,j+n+2*pad),0,h-1);return np.asarray(W[ii[0]:ii[-1]+1,jj[0]:jj[-1]+1])[np.ix_(ii-ii[0],jj-jj[0])].copy()
def init():
    global W26,W25,S03,S015
    W26=np.load(S+'out/mos26.npy',mmap_mode='r');W25=np.load(S+'out/mos25.npy',mmap_mode='r');s=json.load(open(S+'out/sel.json'));S03=set(s['l2']);S015=set(s['l1'])
AL=None
def ready(x0,y0,n):
    """all LiDAR tiles under the window (plus shadow margin) are processed"""
    global AL
    if AL is None: AL={p[0] for p in json.load(open(S+'out/prio.json'))}
    return all(t not in AL or os.path.exists(S+f'rec/{t}.pkl') for t in comp.tiles_for(x0-20,y0-20,x0+n+20,y0+n+20))
def cell(k):
    """one 307.2 m cell (key = row from north * 48 + col): composite at 0.3 m, write 0.3 m or 0.6 m tiles and a 2.4 m patch"""
    r,c=divmod(k,48);x0=X0+c*307.2;y0=YT-(r+1)*307.2;P=64;out=S+f'til/p{k}.npy'
    if os.path.exists(out) or not ready(x0,y0,307.2): return 0
    t=time.time();a=big(W26,x0,y0,1024,P);b=big(W25,x0,y0,1024,P);o,_,_=comp.composite(a,b,x0-P*.3,y0-P*.3,.3);o=o[P:-P,P:-P][::-1]
    if k in S03:
        for i in range(2):
            for j in range(2): enc(o[i*512:(i+1)*512,j*512:(j+1)*512],Q[1],S+f'til/1_{(r*2+i)*96+c*2+j}.avif')
    else: enc(cv2.resize(o,(512,512),interpolation=cv2.INTER_AREA),Q[2],S+f'til/2_{k}.avif')
    np.save(out,cv2.resize(o,(128,128),interpolation=cv2.INTER_AREA));return time.time()-t
def hires(y,x0,y0,n,r):
    """0.15 m window from the fine photo tiles, row 0 = south"""
    f=1250*FT/2500;xs=(x0+(np.arange(n)+.5)*r)/FT+OX;ys=(y0+(np.arange(n)+.5)*r)/FT+OY;tx0=230000+1250*int((xs[0]-2-230000)//1250);tx1=230000+1250*int((xs[-1]+2-230000)//1250);ty0=1746250+1250*int((ys[0]-2-1746250)//1250);ty1=1746250+1250*int((ys[-1]+2-1746250)//1250);B=np.zeros((((ty1-ty0)//1250+1)*2500,((tx1-tx0)//1250+1)*2500,3),np.uint8)
    for ty in range(ty0,ty1+1,1250):
        for tx in range(tx0,tx1+1,1250):
            im=cv2.imread(S+f'img{y}h/{tx}_{ty}.jpg')
            if im is None: im=cv2.resize(cv2.imread(S+f'img{y}/{tx}_{ty}.jpg'),(2500,2500),interpolation=cv2.INTER_CUBIC)
            B[(ty-ty0)*2:(ty-ty0)*2+2500,(tx-tx0)*2:(tx-tx0)*2+2500]=im[::-1]
    X,Y=np.meshgrid(((xs-tx0)*2-.5).astype(np.float32),((ys-ty0)*2-.5).astype(np.float32));return cv2.remap(B,X,Y,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
def fine(k):
    """one 153.6 m cell (key = row*96+col) at 0.15 m -> four tiles"""
    r,c=divmod(k,96)
    if os.path.exists(S+f'til/0_{(r*2+1)*192+c*2+1}.avif'): return 0
    t=time.time();x0=X0+c*153.6;y0=YT-(r+1)*153.6;P=100
    if not ready(x0,y0,153.6): return 0
    n=1024+2*P;o,_,_=comp.composite(hires(26,x0-P*.15,y0-P*.15,n,.15),hires(25,x0-P*.15,y0-P*.15,n,.15),x0-P*.15,y0-P*.15,.15);o=o[P:-P,P:-P][::-1]
    for i in range(2):
        for j in range(2): enc(o[i*512:(i+1)*512,j*512:(j+1)*512],Q[0],S+f'til/0_{(r*2+i)*192+c*2+j}.avif')
    return time.time()-t
def coarse():
    M=np.zeros((6144,6144,3),np.uint8);n=0
    for k in range(2304):
        p=S+f'til/p{k}.npy';r,c=divmod(k,48)
        if os.path.exists(p): M[r*128:r*128+128,c*128:c*128+128]=np.load(p);n+=1
        else: M[r*128:r*128+128,c*128:c*128+128]=cv2.resize(big(W26,X0+c*307.2,YT-(r+1)*307.2,1024,0)[::-1],(128,128),interpolation=cv2.INTER_AREA)
    for r in range(12):
        for c in range(12): enc(M[r*512:r*512+512,c*512:c*512+512],Q[3],S+f'til/3_{r*12+c}.avif')
    O=cv2.resize(M,(1536,1536),interpolation=cv2.INTER_AREA)
    for r in range(3):
        for c in range(3): enc(O[r*512:r*512+512,c*512:c*512+512],Q[4],S+f'til/4_{r*3+c}.avif')
    print('coarse from',n,'cells')
def select(n2,n1):
    """0.3 m cells by building density; 0.15 m cells: downtown, around every landmark, then the densest neighbourhoods that have 0.15 m photos"""
    pr=np.load(S+'out/pri03.npy')[::-1];o=[int(v) for v in np.argsort(-pr.ravel())[:n2]]   # row 0 = north
    yy,xx=np.mgrid[0:96,0:96];cx=X0+(xx+.5)*153.6;cy=YT-(yy+.5)*153.6;d=np.hypot(cx-20,cy-30);d=np.where((cx<-420)&(np.abs(cy)>250),d*1.4,d);f=[int(v) for v in np.argsort(d.ravel())[:110]]
    have=lambda k:all(os.path.exists(S+f'img26h/{t}.jpg') for t in comp.tiles_for(X0+(k%96)*153.6,YT-(k//96+1)*153.6,X0+(k%96+1)*153.6,YT-(k//96)*153.6))
    for _,x,y in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'landmarks.json')))['landmarks']:
        f+=[int(k) for k in np.argsort(np.hypot(cx-x,cy-y).ravel())[:4]]
    P=np.kron(pr,np.ones((2,2)));P=P/(1+np.hypot(cx,cy)/9000);seen=[];[seen.append(k) for k in f+[int(v) for v in np.argsort(-P.ravel(),kind='stable')[:3000]] if k not in set(seen[-1:]) and len(seen)<6000]
    f=[];S_=set()
    for k in seen:
        if k in S_ or len(f)>=n1: continue
        S_.add(k)
        if have(k): f.append(k)
    c=[(k//96//2)*48+(k%96)//2 for k in f];o=list(dict.fromkeys([*c,*o]))[:max(n2,len(set(c)))];json.dump(dict(l2=o,l1=f),open(S+'out/sel.json','w'));print('0.3 m cells',len(o),'0.15 m cells',len(f))
if __name__=='__main__':
    os.makedirs(S+'til',exist_ok=True)
    if sys.argv[1]=='select': select(int(sys.argv[2]),int(sys.argv[3]));sys.exit()
    n=int(sys.argv[1]);init();b=list(map(float,sys.argv[2:6])) if len(sys.argv)>5 else [X0,Y0,X0+EXT,YT];s=json.load(open(S+'out/sel.json'));t0=time.time()
    C=[k for k in range(2304) if X0+(k%48+1)*307.2>b[0] and X0+(k%48)*307.2<b[2] and YT-(k//48)*307.2>b[1] and YT-(k//48+1)*307.2<b[3]];F=[k for k in s['l1'] if X0+(k%96+1)*153.6>b[0] and X0+(k%96)*153.6<b[2] and YT-(k//96)*153.6>b[1] and YT-(k//96+1)*153.6<b[3]]
    if os.environ.get('NOCOARSE'): coarse=lambda:None
    with Pool(n,init) as p:
        for i,d in enumerate(p.imap_unordered(cell,C)): i%100==0 and print('cell',i,len(C),round(d,2),round(time.time()-t0),flush=True)
        for i,d in enumerate(p.imap_unordered(fine,F)): i%40==0 and print('fine',i,len(F),round(d,2),round(time.time()-t0),flush=True)
    coarse();print('done',time.time()-t0)
