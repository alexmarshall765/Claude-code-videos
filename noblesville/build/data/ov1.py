import pyarrow.parquet as pq,shapely,numpy as np,cv2,pickle
from pyproj import Transformer
from cfg import *
t=Transformer.from_crs(4326,6459,always_xy=True)
tb=pq.read_table(S+'ov/building.parquet').to_pylist()
g=shapely.from_wkb([r['geometry'] for r in tb])
g=shapely.transform(g,lambda a:np.c_[t.transform(a[:,0],a[:,1])])
src=np.array([r['sources'][0]['dataset'][0] for r in tb])
pickle.dump((shapely.to_wkb(g),src),open(S+'out/bft.pkl','wb'))
b=shapely.bounds(g)
def show(tx,ty,name,y,crop):
    im=cv2.imread(S+f'img{y}/{tx}_{ty}.jpg'); k=2; im=cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_CUBIC)
    m=np.where((b[:,2]>tx)&(b[:,0]<tx+1250)&(b[:,3]>ty)&(b[:,1]<ty+1250))[0]
    for i in m:
        for p in shapely.get_parts(g[i]):
            c=np.asarray(p.exterior.coords); q=np.c_[(c[:,0]-tx)*k,(ty+1250-c[:,1])*k]
            cv2.polylines(im,[np.round(q*16).astype(np.int32)],True,{'E':(0,255,255),'O':(255,0,255),'M':(0,0,255)}[src[i]],1,cv2.LINE_AA,4)
    x,yy=crop; cv2.imwrite(S+f'out/{name}.png',im[yy:yy+1000,x:x+1000])
show(230000,1747500,'ov_dt',26,(1500,1500)); show(217500,1755000,'ov_res',26,(500,500))
