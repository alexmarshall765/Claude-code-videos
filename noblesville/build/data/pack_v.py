"""Roads, names, places, landmarks, power lines, signals, bridges -> out/v.bin/json"""
import shapely.ops,pyarrow.parquet as pq,shapely,json,numpy as np,collections,math,glob,pickle
from pyproj import Transformer
from cfg import *; from packlib import Pack
t=Transformer.from_crs(4326,6459,always_xy=True);M=lambda a:(np.c_[t.transform(a[:,0],a[:,1])]+[1,-3]-[OX,OY])*FT
rd=lambda n:pq.read_table(S+f'ov/{n}.parquet').to_pylist();BX=shapely.box(X0,Y0,X0+EXT,Y0+EXT);Q=.25
CL={'motorway':0,'trunk':1,'primary':2,'secondary':3,'tertiary':4,'unclassified':5,'residential':5,'living_street':5,'unknown':6,'service':6,'track':7,'pedestrian':7,'footway':7,'cycleway':7,'path':7,'steps':7}
P=Pack();W=collections.defaultdict(list);names={};nl=[]
def nm(s):
    if not s: return 0
    if s not in names: names[s]=len(nl)+1;nl.append(s)
    return names[s]
def line(g,k):
    c=np.asarray(g.coords)[:,:2];q=np.round((c-[X0,Y0])/Q).astype(int);m=np.r_[True,(np.diff(q,axis=0)!=0).any(1)];q=q[m]
    if len(q)<2: return 0
    W[k+'x'].append(np.diff(q[:,0],prepend=0));W[k+'y'].append(np.diff(q[:,1],prepend=0));return len(q)
BR=[]
for r in rd('segment'):
    g=shapely.transform(shapely.from_wkb(r['geometry']),M);cl=CL.get(r['class'],6) if r['subtype']=='road' else 8 if r['subtype']=='rail' else None
    if cl is None or not g.intersects(BX): continue
    br=[b for f in(r['road_flags'] or []) if 'is_bridge' in f['values'] for b in [f['between'] or [0,1]]]
    for b in br: BR.append((shapely.ops.substring(g,b[0],b[1],normalized=True),cl))
    ow=0
    for a in(r['access_restrictions'] or []):
        w=a.get('when') or {}
        if a['access_type']=='denied' and w.get('heading')=='backward' and not w.get('mode'): ow=1
    for p in shapely.get_parts(g.intersection(BX).simplify(.35)):
        if p.geom_type!='LineString': continue
        n=line(p,'r')
        if n: W['rn'].append(n);W['rc'].append(cl|(16 if ow else 0)|(32 if br else 0));W['rm'].append(nm((r['names'] or {}).get('primary')))
pickle.dump(BR,open(S+'out/brseg.pkl','wb'))
KEEP=[]
for r in rd('place'):
    n=(r['names'] or {}).get('primary');c=r['confidence'] or 0
    if not n or c<.55 or len(n)>44 or r['operating_status'] in('closed','permanently_closed'): continue
    x,y=M(np.array([shapely.from_wkb(r['geometry']).coords[0]]))[0]
    if X0<x<X0+EXT and Y0<y<Y0+EXT: KEEP.append((c,n,x,y,r['basic_category'] or ''))
KEEP.sort(key=lambda k:-k[0]);cats=sorted({k[4] for k in KEEP});print('places',len(KEEP),len(cats))
for k in KEEP: W['px'].append(int((k[2]-X0)*4));W['py'].append(int((k[3]-Y0)*4));W['pc'].append(cats.index(k[4]));W['pn'].append(nm(k[1]))
AR=[];LM=[]
for k in('land_use','land','water'):
    for r in rd(k):
        n=(r['names'] or {}).get('primary')
        if not n: continue
        g=shapely.transform(shapely.from_wkb(r['geometry']),M);c=g.representative_point() if g.geom_type!='LineString' else g.interpolate(.5,normalized=True)
        if BX.contains(c): AR.append([n,round(c.x),round(c.y),r['class'],round(math.sqrt(g.area))])
AR.sort(key=lambda a:-a[4]);seen=set();AR=[a for a in AR if not(a[0] in seen or seen.add(a[0]))]
for r in rd('infrastructure'):
    g=shapely.transform(shapely.from_wkb(r['geometry']),M);c=r['class']
    if not g.intersects(BX): continue
    k={'power_pole':0,'power_tower':1,'traffic_signals':2,'utility_pole':0,'mobile_phone_tower':3,'stop':4}.get(c)
    if k is not None: p=g.centroid;W['ix'].append(int((p.x-X0)*4));W['iy'].append(int((p.y-Y0)*4));W['ik'].append(k);W['ih'].append(min(255,int(r['height'] or 0)))
    elif c in('power_line','minor_line'):
        for p in shapely.get_parts(g.intersection(BX)):
            if p.geom_type=='LineString':
                n=line(p,'l')
                if n: W['ln'].append(n)
for k,d in dict(rn='uint16',rc='uint8',rm='uint16',px='uint16',py='uint16',pc='uint16',pn='uint16',ix='uint16',iy='uint16',ik='uint8',ih='uint8',ln='uint16').items(): P.add(k,W[k],d)
for k in('rx','ry','lx','ly'):
    v=np.concatenate(W[k]);P.add(k,((v+32768)%65536)-32768,'int16')
h,n,d=P.done();open(S+'out/v.bin','wb').write(d);json.dump(dict(h=h,raw=n,names=nl,cats=cats,areas=AR),open(S+'out/v.json','w'),ensure_ascii=False);import os
print('roads',len(W['rn']),'infra',collections.Counter(W['ik']),'lines',len(W['ln']),'areas',len(AR),'bytes',len(d),os.path.getsize(S+'out/v.json'),'bridges',len(BR));print([a[:4] for a in AR if a[3] in('park','school','golf_course','cemetery','hospital')][:60])
b=pickle.load(open(S+'rec/230000_1747500.pkl','rb'))['deck'];print(len(b),b.min(0),b.max(0))
