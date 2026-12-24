"""Fetch per-tile point clouds (x,y,z cm ints rel. to tile, class, return). Args: tilelist threads"""
import sys,os,json,time,threading,requests,numpy as np
from concurrent.futures import ThreadPoolExecutor
from cfg import *; import lz
I=json.load(open(S+'out/lidx.json')); B='https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/IN_HamiltonCounty_A25/IN_HamiltonCo_1_A25/LAZ/'
os.makedirs(S+'pts',exist_ok=True); loc=threading.local(); tot=[0,0,0]; t0=time.time()
class Web:
    def __init__(s,u):
        s.u=u; 
        if not hasattr(loc,'s'): loc.s=requests.Session()
        s.size=1<<40; r=s._get(0,4096); s.size=int(r.headers['Content-Range'].split('/')[1]); s.h=r.content
    def _get(s,a,b):
        for k in range(8):
            try:
                r=loc.s.get(s.u,headers={'Range':f'bytes={a}-{min(b,s.size)-1}'},timeout=(20,40))
                if r.status_code==206 and len(r.content)==min(b,s.size)-a or (s.size==1<<40 and r.status_code==206): tot[0]+=len(r.content); return r
                err=r.status_code
            except Exception as e: err=str(e)[:80]
            time.sleep(1.5*(k+1))
        raise IOError(f'{err}')
    def rng(s,a,b): return s.h[a:b] if b<=4096 else s._get(a,b).content
def go(job):
    k,full=job; p=S+f'pts/{k}.npz'
    if os.path.exists(p) or os.path.exists(S+f'done/{k}'): return
    while os.statvfs(S).f_bavail*os.statvfs(S).f_frsize<2.5e9: time.sleep(15)   # wait for processed tiles to be cleared
    try:
        s=Web(B+I[k][0]); m=lz.opn(s); H=lz.heads(s,m); m['ct']=[(h[2],c[1]) for h,c in zip(H,m['ct'])]; ids=np.array([h[1] for h in H]); n=np.array([c[0] for c in m['ct']])
        u=sorted(set(ids.tolist()),key=lambda q:-n[ids==q].sum()); tx,ty=map(int,k.split('_')); P=[];cov=np.zeros((50,50),bool)
        for q in u:
            idx=np.flatnonzero(ids==q); xyz,r,c=lz.decode(m,idx,[lz.chunk(s,m,i,H[i][3]) for i in idx]); 
            ok=(c!=7)&(c!=18); xyz=xyz[ok]; r=r[ok]; c=c[ok]
            P.append((np.round((xyz-[tx,ty,0])*100).astype(np.int32),r,c)); 
            cov[np.clip(((xyz[:,0]-tx)/25).astype(int),0,49),np.clip(((xyz[:,1]-ty)/25).astype(int),0,49)]=1
            if not full and cov.mean()>0.985: break
        q_=p+'.tmp.npz';np.savez(q_,x=np.concatenate([a[0][:,0] for a in P]).astype('<i4'),y=np.concatenate([a[0][:,1] for a in P]).astype('<i4'),z=np.concatenate([a[0][:,2] for a in P]).astype('<i4'),r=np.concatenate([a[1] for a in P]).astype('u1'),c=np.concatenate([a[2] for a in P]).astype('u1'))
        os.replace(q_,p);tot[1]+=1
        if tot[1]%10==0: print(tot[1],tot[2],f'{tot[0]/1e6:.0f}MB {tot[0]/1e6/(time.time()-t0):.2f}MB/s {time.time()-t0:.0f}s',flush=True)
    except Exception as e: tot[2]+=1; print('ERR',k,e,flush=True)
if __name__=='__main__':
    J=[tuple(j) for j in json.load(open(sys.argv[1]))]
    with ThreadPoolExecutor(int(sys.argv[2])) as ex: list(ex.map(go,J))
    print('done',tot,len(J),time.time()-t0)
