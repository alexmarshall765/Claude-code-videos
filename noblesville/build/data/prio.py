import pickle,shapely,json,numpy as np
from cfg import *
w,src=pickle.load(open(S+'out/bft.pkl','rb')); g=shapely.from_wkb(w); c=shapely.get_coordinates(shapely.centroid(g)); a=shapely.area(g)
T=tiles_ft(); I=json.load(open(S+'out/lidx.json')); cnt={}
for (x,y),ar in zip(c,a):
    k=(230000+1250*int((x-230000)//1250),1746250+1250*int((y-1746250)//1250)); cnt[k]=cnt.get(k,0)+1+min(ar/8000,6)
def core(t): return abs(t[0]+625-230950)<2600 and abs(t[1]+625-1747500)<2600
J=sorted([t for t in T if f'{t[0]}_{t[1]}' in I],key=lambda t:(-core(t),-cnt.get(t,0)))
json.dump([(f'{t[0]}_{t[1]}',bool(core(t))) for t in J],open(S+'out/prio.json','w')); print(len(J),sum(map(core,J)),sum(1 for t in J if cnt.get(t,0)>10),[cnt.get(t,0) for t in J[::150]])
