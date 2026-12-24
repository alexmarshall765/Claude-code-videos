"""Parked cars -> out/c.bin (drops vehicles in moving lanes; colour from the photo where a car stands in the same stall)"""
import glob,json,math,numpy as np,cv2,re
from cfg import *; from packlib import Pack
C=[np.load(f) for f in sorted(glob.glob(S+'cars/*.npy'))];C=np.concatenate([c for c in C if len(c)]);x,y=C[:,0],C[:,1];m=(x>X0+5)&(x<X0+EXT-5)&(y>Y0+5)&(y<Y0+EXT-5);C=C[m]
# keep only objects within reach of a drivable way (rejects planters, hedges, benches)
import pyarrow.parquet as pq,shapely;from pyproj import Transformer
TT=Transformer.from_crs(4326,6459,always_xy=True);Q=[r for r in pq.read_table(S+'ov/segment.parquet',columns=['class','subtype','geometry']).to_pylist() if r['subtype']=='road' and r['class'] not in('footway','path','steps','cycleway','pedestrian','bridleway','sidewalk','crosswalk')];G=shapely.transform(shapely.from_wkb([r['geometry'] for r in Q]),lambda c:(np.c_[TT.transform(c[:,0],c[:,1])]+[1,-3]-[OX,OY])*FT);res=np.array([r['class'] in('residential','living_street') for r in Q]);pt=shapely.points(C[:,:2]);n0=len(C)
near=np.zeros(n0,bool)
for g,d in((G,11.),(G[res],30.)): i,_=shapely.STRtree(g).query(pt,predicate='dwithin',distance=d);near[i]=True
C=C[near];print('kept',len(C),'of',n0)
col=C[:,4:7][:,::-1];l=col.mean(1);sat=col.max(1)-col.min(1);photo=(l<82)|(l>192)|(sat>42);rng=np.random.default_rng(5)
PAL=np.array([[232,232,230],[24,25,28],[128,130,133],[168,170,172],[70,73,78],[120,16,18],[22,48,104],[52,56,64],[196,190,176],[28,58,44],[150,24,20],[86,104,122]],float);W=np.array([.26,.21,.13,.13,.09,.05,.05,.03,.02,.01,.01,.01]);W/=W.sum()
i=rng.choice(len(PAL),len(C),p=W);d=((col[:,None]-PAL[None])**2).sum(2);i=np.where(photo,d.argmin(1),i)
CS=614.4;N=24;c=((C[:,1]-Y0)/CS).astype(int)*N+((C[:,0]-X0)/CS).astype(int);o=np.argsort(c,kind='stable');C=C[o];c=c[o];i=i[o]
P=Pack();P.add('cc',np.bincount(c,minlength=N*N),'uint16');P.add('x',np.floor((C[:,0]-X0-(c%N)*CS)*32),'uint16');P.add('y',np.floor((C[:,1]-Y0-(c//N)*CS)*32),'uint16');P.add('a',np.round(C[:,2]/math.pi*128)%128+(rng.random(len(C))<.3)*128,'uint8');P.add('k',i+C[:,3]*16,'uint8');H,n,b=P.done();open(S+'out/c.bin','wb').write(b);json.dump(dict(h=H,n=len(C),pal=PAL.astype(int).tolist()),open(S+'out/c.json','w'));print('parked cars',len(C),'colour from photo',photo.mean().round(2),'bytes',len(b))
