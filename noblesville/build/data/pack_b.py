"""All buildings -> compact binary (out/b.bin, out/b.json)"""
import pickle,glob,json,sys,math,numpy as np,shapely,collections
from cfg import *; from packlib import Pack; from scipy.spatial import cKDTree
CS=307.2;NC=48
def split(b):
    """buildings wider than 330 m (warehouses) are cut into pieces so coordinates stay within 16-bit centimetres"""
    x0,y0,x1,y1=b['poly'].bounds
    if max(x1-x0,y1-y0)<330: return [b]
    from bstage import strips
    nx,ny=math.ceil((x1-x0)/290),math.ceil((y1-y0)/290);out=[];parts=lambda g:[p for p in shapely.get_parts(g) if p.geom_type=='Polygon' and p.area>1]
    for i in range(nx):
        for j in range(ny):
            c=shapely.box(x0+(x1-x0)*i/nx,y0+(y1-y0)*j/ny,x0+(x1-x0)*(i+1)/nx,y0+(y1-y0)*(j+1)/ny);F=[(p,q) for f,q in b['faces'] for p in parts(f.intersection(c))]
            for p in parts(b['poly'].intersection(c)):
                p=shapely.geometry.polygon.orient(p);G=[(f,q) for f,q in F if f.intersects(p)]
                if G: out.append({**b,'poly':p,'faces':G,'walls':[strips(G,p.exterior)]+[strips(G,r) for r in p.interiors],'steps':[],'units':[u for u in b['units'] if p.contains(shapely.Point(u[0],u[1]))],'gar':None,'par':0.,'name':b['name'] if not out else None})
    print('split',b['name'],round(x1-x0),'x',round(y1-y0),'m into',len(out));return out
A=[p for f in sorted(glob.glob(S+'bs/*.pkl')) for b in pickle.load(open(f,'rb')) for p in split(b)]
C=np.array([b['poly'].centroid.coords[0] for b in A]);ok=(C[:,0]>X0+2)&(C[:,0]<X0+EXT-2)&(C[:,1]>Y0+2)&(C[:,1]<Y0+EXT-2);A=[b for b,o in zip(A,ok) if o];C=C[ok]
ci=((C[:,1]-Y0)/CS).astype(int)*NC+((C[:,0]-X0)/CS).astype(int);o=np.lexsort((C[:,0],ci));A=[A[i] for i in o];C=C[o];ci=ci[o]
rng=np.random.default_rng(4);grp=np.array([0 if b['type'] in(0,1,2) else 1 if b['type'] in(3,5,6) else 2 for b in A]);has=np.array([b['col'] is not None for b in A]);near=[None]*len(A)
for g in range(3):
    m=np.where((grp==g)&has)[0];t=cKDTree(C[m]) if len(m) else None
    for i in np.where((grp==g)&~has)[0]:
        if t is None: near[i]=np.array([150,160,165.]);continue
        d,j=t.query(C[i],k=min(6,len(m)));j=np.atleast_1d(j);near[i]=A[m[rng.choice(j)]]['col']
W=collections.defaultdict(list);names=[];big=0
z=lambda v:np.round(v)
for i,b in enumerate(A):
    cx,cy=C[i];qx=int(round((cx-X0-(ci[i]%NC)*CS)*100));qy=int(round((cy-Y0-(ci[i]//NC)*CS)*100));ox=X0+(ci[i]%NC)*CS+qx/100;oy=Y0+(ci[i]//NC)*CS+qy/100;T={};pt=[]
    def P(x,y):
        k=(int(round((x-ox)*100)),int(round((y-oy)*100)))
        if k not in T: T[k]=len(pt);pt.append(k)
        return T[k]
    F=b['faces'];g=b['g'];ext=shapely.boundary(b['poly']).buffer(.03);nf=0;fmap={}
    for fi,(f,q) in enumerate(F):
        R=[]
        for r in [f.exterior,*f.interiors]:
            c=np.asarray(r.coords)[:-1];idx=[];fl=[]
            for p in c:
                k=P(*p)
                if not idx or idx[-1]!=k: idx.append(k);fl.append(0)
            while len(idx)>1 and idx[0]==idx[-1]: idx.pop();fl.pop()
            if len(idx)<3: continue
            for n in range(len(idx)):
                u,v=pt[idx[n]],pt[idx[(n+1)%len(idx)]];m=shapely.Point(ox+(u[0]+v[0])/200,oy+(u[1]+v[1])/200)
                if ext.contains(m): fl[n]=0x8000
            R.append([a|e for a,e in zip(idx,fl)])
        if not R: continue
        fmap[fi]=nf;nf+=1;W['fa'].append(np.clip(z(q[0]*8000),-32000,32000));W['fb'].append(np.clip(z(q[1]*8000),-32000,32000));W['fc'].append(np.clip(z((q[0]*ox+q[1]*oy+q[2]-g)*100),-32000,32000));W['fr'].append(len(R))
        for r in R: W['rl'].append(len(r));W['ri']+=r
    ne=0;gar=b['gar'];ge=255
    W['nw'].append(len(b['walls']))
    for ri,ring in enumerate(b['walls']):
        W['we'].append(len(ring))
        for e,(x,y,s) in enumerate(ring):
            if gar and ri==0 and e==gar[0]: ge=e
            W['wp'].append(P(x,y));s=[(t,fmap.get(k,0)) for t,k in s];W['wn'].append(len(s))
            for t,k in s: W['wt'].append(min(65535,int(round(t*100))));W['wf'].append(k)
    st=[(P(*p),P(*q),fmap[f1],fmap[f2]) for p,q,f1,f2 in b['steps'] if f1 in fmap and f2 in fmap];st=[s for s in st if s[0]!=s[1]];W['ns'].append(len(st))
    for s in st: W['si']+=s
    un=[u for u in b['units'] if abs(u[0]-ox)<320 and abs(u[1]-oy)<320][:60];W['nu'].append(len(un))
    for x,y,w,d,ht,h in un: W['ux'].append(z((x-ox)*100));W['uy'].append(z((y-oy)*100));W['uw'].append(min(255,z(w*10)));W['ud'].append(min(255,z(d*10)));W['uz'].append(np.clip(z((ht-g)*100),-32000,32000));W['uh'].append(min(255,max(4,z(h*20))))
    # direction of the main axis for rooftop units
    e=max(((np.array(q[:2])-np.array(p[:2])) for r in b['walls'] for p,q in zip(r,r[1:]+r[:1])),key=lambda d:d@d,default=np.array([1.,0]));W['ax'].append(int((math.atan2(e[1],e[0])%math.pi)/math.pi*255.99))
    pt=np.array(pt);assert np.abs(pt).max()<32700,(b['name'],np.abs(pt).max());W['np'].append(len(pt));W['px'].append(np.diff(pt[:,0],prepend=0));W['py'].append(np.diff(pt[:,1],prepend=0));W['nf'].append(nf)
    c=b['col'] if b['col'] is not None else near[i];c=np.clip(c+(0 if b['col'] is not None else rng.normal(0,5)),8,250);W['col'].append(c[::-1].round())
    W['bx'].append(qx);W['by'].append(qy);W['bg'].append(z((g-160)*100));W['ty'].append(b['type']);W['fl'].append((1 if b['pit'] else 0)|(2 if b['est'] else 0)|(4 if b['extra'] else 0)|(8 if b['col'] is not None else 0));W['fd'].append(int((b['front']%(2*math.pi))/(2*math.pi)*255.99));W['in'].append(z(b['ins']*100));W['pa'].append(min(255,z(b['par']*100)))
    W['ge'].append(ge if gar and ge<255 else 255);W['gm'].append(min(255,z(gar[1]*10)) if gar else 0);W['gw'].append(min(255,z(gar[2]*10)) if gar else 0)
    if b['name']: names.append([i,b['name']])
P_=Pack();P_.add('cc',np.bincount(ci,minlength=NC*NC),'uint16')
D=dict(bx='uint16',by='uint16',bg='uint16',ty='uint8',fl='uint8',fd='uint8',pa='uint8',ge='uint8',gm='uint8',gw='uint8',ax='uint8',nu='uint8',nw='uint8',np='uint16',nf='uint16',ns='uint16',fa='int16',fb='int16',fc='int16',fr='uint16',rl='uint16',ri='uint16',we='uint16',wp='uint16',wn='uint16',wt='uint16',wf='uint16',si='uint16',ux='int16',uy='int16',uw='uint8',ud='uint8',uz='int16',uh='uint8');D['in']='uint8'
for k,t in D.items(): P_.add(k,np.array(W[k]),t)
c=np.array(W['col']);[P_.add('c'+str(i),c[:,i],'uint8') for i in range(3)]
for k in('px','py'): v=np.concatenate(W[k]);P_.add(k,((v+32768)%65536-32768),'int16')
h,n,d=P_.done();open(S+'out/b.bin','wb').write(d);json.dump(dict(h=h,raw=n,n=len(A),names=names),open(S+'out/b.json','w'));print(len(A),'raw',n/1e6,'deflated',len(d)/1e6,'bytes/bldg',len(d)/len(A),'pts',len(v),'faces',len(W['fa']),'strips',len(W['wt']),'steps',len(W['si'])//4,'units',len(W['ux']),'names',len(names))
