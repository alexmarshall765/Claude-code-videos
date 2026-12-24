"""Estimate the sun direction of each photo year from building shadows on the ground."""
import sys,math,numpy as np,cv2; from cfg import *; import comp
def shmask(H,r,az,el,maxh=45):
    """H: height above ground (row 0 = south); az = direction the sun is at, clockwise from north"""
    h,w=H.shape;dx,dy=-math.sin(az),-math.cos(az);t=math.tan(el);m=np.zeros((h,w),bool);n=int(min(H.max(),maxh)/t/r)+1;st=max(1,n//70)
    for s in range(1,n+1,st):
        j,i=int(round(dx*s)),int(round(dy*s));a=H[max(0,-i):h-max(0,i),max(0,-j):w-max(0,j)];m[max(0,i):h+min(0,i),max(0,j):w+min(0,j)]|=a>s*r*t
    return m
if __name__=='__main__':
    x,y,sz=float(sys.argv[1]),float(sys.argv[2]),int(sys.argv[3]);R=.3;j=int((x-X0)/R);i=int((y-Y0)/R);W=[np.load(S+f'out/mos{q}.npy',mmap_mode='r')[i:i+sz,j:j+sz].copy() for q in(26,25)];_,own,HH=comp.composite(W[0],W[1],X0+j*R,Y0+i*R,R);sm=lambda m:cv2.resize(m,(sz//2,sz//2),interpolation=cv2.INTER_AREA);H=sm(HH);O=sm(own)>0
    for q,I in zip((26,25),W):
        g=np.log(sm(I).astype(np.float32).mean(2)+8);best=[]
        for a in range(130,236,4):
            for e in range(24,62,3):
                m=shmask(H,.6,math.radians(a),math.radians(e))&~O;u=~m&~O;best.append((g[u].mean()-g[m].mean() if m.sum()>500 else 0)*1) if 0 else best.append((((g[u].mean()-g[m].mean())*math.sqrt(m.mean()*u.mean())),a,e))
        print(q,sorted(best,reverse=True)[:4])
