import numpy as np,cv2,sys; from cfg import *; import comp
R=.3
for x,y,sz in((-200,-250,1400),(6700,-6200,1400),(300,500,1400)):
    j=int((x-X0)/R);i=int((y-Y0)/R);A=np.load(S+'out/mos26.npy',mmap_mode='r')[i:i+sz,j:j+sz].copy();_,own,HH=comp.composite(A,A,X0+j*R,Y0+i*R,R);m=comp.shmask(HH,R,*comp.SUN[0]);k=np.ones((3,3),np.uint8);core=cv2.erode(m.astype(np.uint8),k,iterations=4)>0;near=(cv2.dilate(m.astype(np.uint8),k,iterations=22)>0)&~(cv2.dilate(m.astype(np.uint8),k,iterations=4)>0);g=cv2.erode((own==0).astype(np.uint8),k,iterations=5)>0
    P=cv2.blur(A,(3,3)).astype(np.float32);s=P[core&g];l=P[near&g];s=s[s.mean(1)<75];l=l[l.mean(1)>85]
    if len(s)<500: print('few');continue
    print(x,y,len(s),len(l));
    for q in(10,25,50,75,90): print(q,'sh',np.percentile(s,q,0).round(),'lit',np.percentile(l,q,0).round())
