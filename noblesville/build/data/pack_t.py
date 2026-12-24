"""Terrain (4.8 m posts) + water signed-distance field"""
import numpy as np,cv2,zlib,json,lzma,shapely,pyarrow.parquet as pq,time
from pyproj import Transformer
from cfg import *
D=np.load(S+'out/dem12.npy',mmap_mode='r');n=3073
B=cv2.GaussianBlur(np.asarray(D),(0,0),1.5)   # anti-alias before taking every 4th post
i=np.arange(n)*4+0;G=B[np.minimum(i,D.shape[0]-1)][:,np.minimum(i,D.shape[1]-1)];del B
def comp(q):
    r=q.astype(np.int32);p=np.zeros_like(r);p[1:,1:]=r[1:,:-1]+r[:-1,1:]-r[:-1,:-1];p[0,1:]=r[0,:-1];p[1:,0]=r[:-1,0];d=(r-p).astype(np.int16);z=((d<<1)^(d>>15)).astype(np.uint16);b=(z&255).astype(np.uint8).tobytes()+(z>>8).astype(np.uint8).tobytes();c=zlib.compressobj(9,zlib.DEFLATED,-15,9,zlib.Z_FILTERED);return c.compress(b)+c.flush(),len(b)
for st in(.04,.06,.08):
    q=np.round((G-160)/st).astype(np.uint16);t=time.time();c,raw=comp(q);print(st,len(c)/1e6,round(time.time()-t,1))
    if st==.04: open(S+'out/terr.bin','wb').write(c);json.dump(dict(n=n,step=st,base=160,raw=raw,cell=4.8),open(S+'out/terr.json','w'))
t=Transformer.from_crs(4326,6459,always_xy=True);M=lambda a:(np.c_[t.transform(a[:,0],a[:,1])]+[1,-3]-[OX,OY])*FT
R=pq.read_table(S+'ov/water.parquet').to_pylist();N=6144;K=np.zeros((N,N),np.uint8);k=0
for r in R:
    g=shapely.transform(shapely.from_wkb(r['geometry']),M)
    if r['class'] in('swimming_pool','stream','ditch','drain') and g.geom_type.endswith('LineString'): continue
    for p in shapely.get_parts(g):
        if p.geom_type!='Polygon' or p.area<60 or r['class']=='swimming_pool': continue
        f=lambda c:np.round(((np.asarray(c)-[X0,Y0])/2.4-.5)*16).astype(np.int32);cv2.fillPoly(K,[f(p.exterior.coords)]+[f(q.coords) for q in p.interiors],1,shift=4);k+=1
sd=cv2.distanceTransform(K,cv2.DIST_L2,5)-cv2.distanceTransform(1-K,cv2.DIST_L2,5);sd=np.where(sd>0,sd-.5,sd+.5)*2.4
s=cv2.resize(sd.astype(np.float32),(3072,3072),interpolation=cv2.INTER_AREA);u=np.clip(np.round(128+s*8),0,255).astype(np.uint8)
c=zlib.compressobj(9,zlib.DEFLATED,-15,9);d=u.astype(np.int16);d[:,1:]-=u[:,:-1];c=c.compress((d&255).astype(np.uint8).tobytes())+c.flush();open(S+'out/water.bin','wb').write(c);print('water polys',k,'km2',K.mean()*217.4,'bytes',len(c))
