"""Roof model vs LiDAR points: vertical error of every building, over random tiles that still have points on disk"""
import os,pickle,random,numpy as np,shapely,sys,time
from cfg import *
from multiprocessing import Pool
def run(k):
    try: B=pickle.load(open(S+f'bs/{k}.pkl','rb'));d=np.load(S+f'pts/{k}.npz')
    except Exception: return []
    tx,ty=map(int,k.split('_'));m=(d['c']!=5)&(d['r']<=1) if d['r'].max()<9 else d['c']!=5;x=d['x'][m]*.01*FT+(tx-OX)*FT;y=d['y'][m]*.01*FT+(ty-OY)*FT;z=d['z'][m]*.01*FT;o=np.argsort(x);x,y,z=x[o],y[o],z[o];R=[]
    for b in B:
        if b['est'] or b['extra']: continue
        a=b['poly'].bounds;i,j=np.searchsorted(x,[a[0],a[2]]);q=(y[i:j]>a[1])&(y[i:j]<a[3]);X,Y,Z=x[i:j][q],y[i:j][q],z[i:j][q];M=np.full(len(X),np.nan)
        for f,p in b['faces']:
            g=f.buffer(-.25)
            if g.is_empty: continue
            w=shapely.contains_xy(g,X,Y);M[w]=p[0]*X[w]+p[1]*Y[w]+p[2]
        e=(Z-M)[np.isfinite(M)&(Z-b['g']>1.5)]
        if len(e)>25: R.append((np.median(np.abs(e)),(np.abs(e)<.2).mean(),(np.abs(e)<.5).mean(),b['h'],b['poly'].area,b['type'],np.median(e)))
    return R
if __name__=='__main__':
    K=[f[:-4] for f in os.listdir(S+'bs') if os.path.exists(S+f'pts/{f[:-4]}.npz')];random.seed(3);random.shuffle(K);K=sorted(K[:60],key=lambda k:-os.path.getsize(S+f'bs/{k}.pkl'))[:36];t=time.time()
    with Pool(2) as p: R=np.array([r for q in p.imap_unordered(run,K) for r in q])
    print('tiles',len(K),'buildings',len(R),round(time.time()-t),'s');print('median |error| m, percentiles 50/75/90/95',np.percentile(R[:,0],[50,75,90,95]).round(3));print('points within 20 cm: mean',R[:,1].mean().round(3),' within 50 cm',R[:,2].mean().round(3));print('buildings with median error >0.25 m',(R[:,0]>.25).mean().round(4),'bias',np.median(R[:,6]).round(3))
    for t in range(9):
        w=R[:,5]==t
        if w.sum()>5: print('type',t,w.sum(),'med',np.median(R[w,0]).round(3),'<20cm',R[w,1].mean().round(3))
