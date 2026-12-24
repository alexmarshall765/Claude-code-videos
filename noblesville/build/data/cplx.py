"""Building complexes: dissolve touching GIS parts, keep downtown (OSM) lots separate. Local metres."""
import pickle,shapely,numpy as np,pyarrow.parquet as pq
from shapely.ops import unary_union
from cfg import *
tb=pq.read_table(S+'ov/building.parquet').to_pylist(); w,src=pickle.load(open(S+'out/bft.pkl','rb')); g=shapely.from_wkb(w)
g=shapely.transform(g,lambda a:(a+[1,-3]-[OX,OY])*FT); P=[];I=[]
for i,q in enumerate(g):
    for p in shapely.get_parts(shapely.make_valid(q)):
        if p.geom_type=='Polygon' and p.area>4: P.append(p);I.append(i)
P=np.array(P);I=np.array(I); isE=src[I]=='E'; par=np.arange(len(P))
def f(i):
    while par[i]!=i: par[i]=par[par[i]];i=par[i]
    return i
t=shapely.STRtree(P); A=shapely.area(P); a,b=t.query(P,predicate='dwithin',distance=.12); 
for i,j in zip(a,b):
    if i<j and isE[i] and isE[j]:
        L=P[i].buffer(.15).intersection(P[j].boundary).length
        if L>1.2: par[f(j)]=f(i)
# drop duplicates: a non-Esri polygon mostly covered by others or vice versa
r=np.array([f(i) for i in range(len(P))]); out=[]
for k in np.unique(r):
    m=np.where(r==k)[0]; u=P[m[0]] if len(m)==1 else unary_union([p.buffer(.12,join_style=2) for p in P[m]]).buffer(-.12,join_style=2)
    big=m[A[m].argmax()]; rec=tb[I[big]]; nm=next((tb[I[q]]['names']['primary'] for q in m if tb[I[q]]['names']),None); hs=[tb[I[q]]['height'] for q in m if tb[I[q]]['height']]
    sub=next((tb[I[q]]['subtype'] for q in m if tb[I[q]]['subtype']),None); cl=next((tb[I[q]]['class'] for q in m if tb[I[q]]['class']),None)
    for p in shapely.get_parts(u):
        if p.geom_type=='Polygon' and p.area>4: out.append(dict(poly=p.simplify(.04),name=nm,h=max(hs) if hs else None,sub=sub,cls=cl,src=src[I[big]],nf=rec['num_floors']))
G=np.array([o['poly'] for o in out]); t=shapely.STRtree(G); ar=shapely.area(G); drop=set()
for i,j in zip(*t.query(G,predicate='intersects')):
    if ar[i]<ar[j] and i not in drop and j not in drop and G[i].intersection(G[j]).area>.6*ar[i]:
        drop.add(i); out[j]['name']=out[j]['name'] or out[i]['name']; out[j]['sub']=out[j]['sub'] or out[i]['sub']; out[j]['cls']=out[j]['cls'] or out[i]['cls']
out=[o for i,o in enumerate(out) if i not in drop]; pickle.dump(out,open(S+'out/cplx.pkl','wb')); print(len(P),len(out),len(drop),np.percentile([o['poly'].area for o in out],[5,50,95,99.9]))
