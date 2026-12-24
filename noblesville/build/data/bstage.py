"""Per tile: wall colours (from photo lean), building type, front direction, wall strips and roof steps. -> bs/{k}.pkl"""
import sys,os,pickle,math,json,shapely,numpy as np,cv2,time,warnings; warnings.filterwarnings('ignore')
from shapely.geometry import Polygon,LineString,Point,box
from shapely.ops import unary_union
from cfg import *; import comp; from ptile import gz; import ptile
cv2.setNumThreads(1); LUc=None
def init():
    global LUc,LUt,RDg,RDt,W26,W25
    import pyarrow.parquet as pq
    from pyproj import Transformer
    ptile.DEM=np.load(S+'out/dem12.npy',mmap_mode='r'); t=Transformer.from_crs(4326,6459,always_xy=True)
    M=lambda a:(np.c_[t.transform(a[:,0],a[:,1])]+[1,-3]-[OX,OY])*FT
    L=pq.read_table(S+'ov/land_use.parquet',columns=['class','geometry']).to_pylist(); g=shapely.transform(shapely.from_wkb([r['geometry'] for r in L]),M);m=[q.geom_type in('Polygon','MultiPolygon') for q in g];LUc=[r['class'] for r,o in zip(L,m) if o];LUt=shapely.STRtree(shapely.make_valid(g[np.array(m)]))
    R=pq.read_table(S+'ov/segment.parquet',columns=['class','subtype','geometry']).to_pylist();R=[r for r in R if r['subtype']=='road' and r['class'] in('residential','tertiary','secondary','primary','unclassified','living_street','trunk')];RDg=shapely.transform(shapely.from_wkb([r['geometry'] for r in R]),M);RDt=shapely.STRtree(RDg)
    W26=np.load(S+'out/mos26.npy',mmap_mode='r');W25=np.load(S+'out/mos25.npy',mmap_mode='r')
def zat(F,x,y,eps=.02):
    p=Point(x,y);b=None;bd=9
    for f,q in F:
        d=f.distance(p)
        if d<bd-1e-6: bd=d;b=q
        if d<1e-9: break
    return b[0]*x+b[1]*y+b[2]
def cut(l,f):
    """line/face overlap; a face GEOS cannot intersect is simplified, then skipped"""
    for g in (lambda:f,lambda:f.buffer(0),lambda:f.simplify(.02).buffer(0)):
        try: return l.intersection(g())
        except shapely.errors.GEOSException: pass
    print("skipped face near",l.bounds,flush=True);return LineString()
def strips(F,ring):
    """wall ring split at roof-face borders -> per edge (x,y,[(end distance, face index)...])"""
    c=np.asarray(ring.coords);out=[];T=[f.buffer(.03,join_style=2) for f,_ in F]
    for p,q in zip(c[:-1],c[1:]):
        d=q-p;L=math.hypot(*d)
        if L<.02: continue
        ts=[0.,L];ln=LineString([p,q])
        if len(F)>1:
            for f in T:
                if f.intersects(ln):
                    for s in shapely.get_parts(cut(ln,f)):
                        if s.geom_type=='LineString':
                            for e in s.coords: ts.append(math.hypot(e[0]-p[0],e[1]-p[1]))
        ts=sorted(ts);u=[ts[0]]
        for t in ts[1:]:
            if t-u[-1]>.12: u.append(t)
        u[-1]=L if len(u)>1 else u[-1]
        if len(u)<2: u=[0.,L]
        S_=[]
        for a,b in zip(u[:-1],u[1:]):
            P=Point(*(p+d/L*(a+b)/2));k=min(range(len(F)),key=lambda i:F[i][0].distance(P))
            if S_ and S_[-1][1]==k: S_[-1]=(b,k)
            else: S_.append((b,k))
        out.append((p[0],p[1],S_))
    return out
def steps(F):
    out=[]
    if len(F)<2: return out
    t=shapely.STRtree([f for f,_ in F])
    for i,(f,a) in enumerate(F):
        for j in t.query(f,predicate='dwithin',distance=.02):
            if j<=i: continue
            b=F[j][1];I=cut(f.boundary,F[j][0].buffer(.02,join_style=2))
            for s in shapely.get_parts(shapely.line_merge(I) if I.geom_type=='MultiLineString' else I):
                if s.geom_type!='LineString': continue
                c=np.asarray(s.coords)
                for p,q in zip(c[:-1],c[1:]):
                    if math.hypot(*(q-p))<.1: continue
                    d=[(a[0]-b[0])*r[0]+(a[1]-b[1])*r[1]+a[2]-b[2] for r in(p,q)]
                    if max(abs(d[0]),abs(d[1]))<.1: continue
                    out.append((p,q,i,int(j)))
    return out
def smp(W,x,y):
    j=((x-X0)/.3).astype(int);i=((y-Y0)/.3).astype(int);return W[np.clip(i,0,W.shape[0]-1),np.clip(j,0,W.shape[1]-1)].astype(np.float32)
class HR:
    """0.15 m photo tile with the 0.3 m mosaic as fallback outside it"""
    def __init__(s,y,k,W):
        s.W=W;tx,ty=map(int,k.split('_'));s.x0=(tx-OX)*FT;s.y1=(ty+1250-OY)*FT;s.im=cv2.imread(S+f'img{y}h/{k}.jpg') if os.path.exists(S+f'img{y}h/{k}.jpg') else None;s.r=1250*FT/2500
    def __call__(s,x,y):
        o=smp(s.W,x,y)
        if s.im is None: return o
        j=(x-s.x0)/s.r-.5;i=(s.y1-y)/s.r-.5;m=(j>=0)&(j<2498)&(i>=0)&(i<2498);j,i=j[m],i[m];a=i.astype(int);b=j.astype(int);u=(i-a)[:,None];v=(j-b)[:,None];I=s.im
        o[m]=(I[a,b]*(1-u)+I[a+1,b]*u)*(1-v)+(I[a,b+1]*(1-u)+I[a+1,b+1]*u)*v;return o
def wallcol(b,L,ins,IM):
    """facade colour from the sliver of wall the leaning photo reveals between wall base and displaced roof edge"""
    c=np.asarray(b['poly'].exterior.coords);lit=[];shd=[]
    for W,s in zip(IM,(L[:2],L[2:])):
        if not np.isfinite(s).all(): continue
        for p,q in zip(c[:-1],c[1:]):
            d=q-p;l=math.hypot(*d)
            if l<2.5: continue
            n=np.array([d[1],-d[0]])/l;v=-(n@s)
            if v<.05: continue
            m=(p+q)/2;h=max(2,zat(b['faces'],*(m-n*.5))-b['g'])-.2;lo,hi=ins+.12,v*h-.14
            if hi-lo<.3: continue
            k=int(l/.4);t=(np.arange(k)+.5)/k;t=t[(t*l>.5)&(t*l<l-.5)];nT=s+n*v;C=[]
            for a in np.arange(lo,hi,.13): P=p+t[:,None]*d-n*a+nT*(a/v);C.append(W(P[:,0],P[:,1]))
            C=np.array(C);R=p+t[:,None]*d-n*(v*h+.55)+nT*h;ro=np.median(W(R[:,0],R[:,1]),0);R=p+t[:,None]*d+n*.45;gr=np.median(W(R[:,0],R[:,1]),0);wc=np.median(C.reshape(-1,3),0);df=min(np.abs(wc-ro).sum(),np.abs(wc-gr).sum()+12)
            if df<30 and hi-lo<1.1: continue
            (lit if n[1]<-.25 else shd).append(((hi-lo)*l,C.reshape(-1,3)))
    def md(S_):
        if not S_: return None,0
        C=np.concatenate([c for _,c in S_]);y=C.sum(1);lo,hi=np.percentile(y,[35,85]);C=C[(y>=lo)&(y<=hi)];return np.median(C,0),sum(w for w,_ in S_)
    a,wa=md(lit);d,wd=md(shd)
    if a is not None and wa>1.5: return a,1
    if d is not None and wd>1.5: return np.clip(d*np.array([1.75,2.0,2.15]),0,235),2
    return None,0
def paved(W,x,y):
    C=smp(W,x,y);b,g,r=C[...,0],C[...,1],C[...,2];t=C.sum(-1)+1;return ((r-b)/t<.085)&((g-(r+b)/2)/t<.022)&(t>270),t>170
def garage(b,ring,front):
    """garage door from the driveway visible in the photos: (edge index, centre along edge, width)"""
    c=np.asarray(ring.coords);best=None;D=np.array([1.6,2.4,3.2,4.,4.8,5.6,6.4,7.2]);f=np.array([math.cos(front),math.sin(front)]);k=0
    for p,q in zip(c[:-1],c[1:]):
        d=q-p;L=math.hypot(*d)
        if L<.02: continue
        k+=1
        if L<2.7: continue
        u=d/L;n=np.array([u[1],-u[0]]);co=float(n@f)
        if co<-.35: continue
        h=zat(b['faces'],*((p+q)/2-n*.4))-b['g']
        if h<2: continue
        t=np.arange(.15,L,.3);X=p[0]+t[:,None]*u[0]+n[0]*D;Y=p[1]+t[:,None]*u[1]+n[1]*D;ok=np.zeros(len(t))
        for W in(W26,W25): a,l=paved(W,X,Y);m=l.sum(1);ok=np.maximum(ok,np.where(m>=5,(a&l).sum(1)/np.maximum(m,1),0))
        g=ok>=.74;i=0;run=(0,0)
        while i<len(g):
            if g[i]:
                j=i
                while j+1<len(g) and (g[j+1] or (j+2<len(g) and g[j+2])): j+=1
                if j-i>run[1]-run[0] : run=(i,j)
                i=j+1
            else: i+=1
        w=(run[1]-run[0]+1)*.3
        if w<2.4: continue
        sc=min(w,6)*(1+.6*max(co,0));m=(t[run[0]]+t[run[1]])/2
        if best is None or sc>best[0]: best=(sc,k-1,m,w,L)
    if best is None: return None
    _,e,m,w,L=best;dw=2.6 if w<4.3 else 4.9 if w<7.6 else 7.9;dw=min(dw,L-.5)
    if dw<2.3: dw=max(2.2,L-.4)
    return e,min(max(m,dw/2+.2),L-dw/2-.2),dw
def btype(b,A,hh):
    s,c=b['sub'],b['cls'];p=b['poly'].centroid;lu=[LUc[i] for i in LUt.query(p,predicate='intersects')]
    if c in('garage','shed','garages') or s=='outbuilding': return 1
    if c in('roof','carport','shelter','parking'): return 8
    if s=='religious' or c in('church','cathedral','chapel'): return 6
    if s in('civic','education','medical') or c in('school','hospital','college','public','government'): return 5
    if s=='industrial' or c in('warehouse','storage_tank','silo','industrial'): return 4
    if c in('apartments','dormitory','hotel'): return 2
    if s in('commercial','entertainment','service','transportation') or c in('retail','supermarket','office','commercial'): return 3
    if s=='agricultural' or c in('barn','farm_auxiliary'): return 7
    if A<62: return 1
    if s=='residential' or c in('house','detached','semidetached_house','terrace'): return 0 if A<650 else 2
    if A<620: return 3 if ('retail' in lu or 'commercial' in lu or abs(p.x)<230 and abs(p.y)<230) else 0
    if 'industrial' in lu: return 4
    if 'school' in lu or 'college' in lu or 'hospital' in lu: return 5
    if 'religious' in lu: return 6
    if 'residential' in lu and 'retail' not in lu: return 2 if A<4500 else 5
    if 'farmland' in lu or 'farmyard' in lu: return 7
    return 3 if hh>4.6 or A<3000 else 4
def run(k):
    of=S+f'bs/{k}.pkl'
    if os.path.exists(of): return 0
    t0=time.time();out=[];IM=(HR(26,k,W26),HR(25,k,W25))
    for b,L,_,_ in comp.blds(k):
        A=b['poly'].area;est=b['faces'] is None
        if est:   # no usable LiDAR (built after the scan, or thin roof): county height + simple roof
            h=b['h'] or (3 if A<60 else 5)
            if A<8: continue
            c=b['poly'].minimum_rotated_rectangle;q=np.asarray(c.exterior.coords);e1,e2=q[1]-q[0],q[2]-q[1]
            if math.hypot(*e1)<math.hypot(*e2): e1,e2=e2,e1
            w=math.hypot(*e2)/2;ax=e1/math.hypot(*e1);nn=np.array([-ax[1],ax[0]]);cc=np.array(c.centroid.coords[0])
            if A<700 and w<11 and c.area*.62<A:
                r=min(w*.55,h*.45);sl=r/w;F=[]
                for sg in(1,-1):
                    far=60;half=Polygon([cc-ax*far,cc+ax*far,cc+ax*far+nn*far*sg,cc-ax*far+nn*far*sg]).intersection(b['poly']);g_=-nn*sg*sl;zc=b['g']+h
                    for p in shapely.get_parts(half):
                        if p.geom_type=='Polygon' and p.area>.1: F.append((p,(g_[0],g_[1],zc-g_@cc)))
                b['faces']=F or [(b['poly'],(0,0,b['g']+h))]
            else: b['faces']=[(b['poly'],(0,0,b['g']+h))]
        if not all(f.is_valid for f,_ in b['faces']): b['faces']=[(g,q) for f,q in b['faces'] for g in shapely.get_parts(f.buffer(0)) if g.geom_type=='Polygon' and g.area>.05]
        if not b['poly'].is_valid: b['poly']=max(shapely.get_parts(b['poly'].buffer(0)),key=lambda g:g.area)
        if not b['faces']: continue
        F=b['faces'];area=sum(f.area for f,_ in F);sl=sum(f.area*math.hypot(*q[:2]) for f,q in F)/area;z=[q[0]*f.centroid.x+q[1]*f.centroid.y+q[2] for f,q in F];hh=float(np.average(z,weights=[f.area for f,_ in F]))-b['g']
        if hh<1.6 or hh>90: continue
        if b['src']=='L':
            e=np.asarray(b['poly'].minimum_rotated_rectangle.exterior.coords);e=sorted([math.hypot(*(e[1]-e[0])),math.hypot(*(e[2]-e[1]))])
            if A<9 or e[0]<3.4 and e[1]<14 and hh<4.2 and e[1]>1.5*e[0]: continue   # parked trucks, trailers, boats
        ty=btype(b,A,hh);pit=sl>.14;ins=.38 if pit and A<900 and ty!=8 else .06;P=b['poly'].buffer(-ins,join_style=2)
        P=max(shapely.get_parts(P),key=lambda q:q.area) if not P.is_empty else b['poly']
        if P.area<.5*A or P.geom_type!='Polygon': P=b['poly'];ins=0
        P=shapely.geometry.polygon.orient(P);ws=[strips(F,P.exterior)]+[strips(F,r) for r in P.interiors if Polygon(r).area>1]
        col,q=wallcol(b,L,ins,IM);p=b['poly'].centroid;fr=0
        n=RDt.query_nearest(p,max_distance=140)
        if len(n): u=RDg[n[0]].interpolate(RDg[n[0]].project(p));fr=math.atan2(u.y-p.y,u.x-p.x)
        gar=garage(b,P.exterior,fr) if ty in(0,1) and hh<9 and A>13 else None
        P2=np.array([p.x,p.y]);h0=hh;s=L[:2] if np.isfinite(L[:2]).all() else np.zeros(2);X=np.array([[f.representative_point().x,f.representative_point().y] for f,_ in F])+s*h0;rc=np.median(smp(W26,X[:,0],X[:,1]),0)
        out.append(dict(poly=b['poly'],faces=F,walls=ws,steps=steps(F),units=b['units'],g=b['g'],type=ty,col=col,colq=q,roof=rc,front=fr,gar=gar,par=b.get('par',0.),ins=ins,name=b['name'],h=hh,est=est,extra=b['src']=='L',err=b['err'],pit=pit))
    pickle.dump(out,open(of+'.tmp','wb'));os.replace(of+'.tmp',of);return time.time()-t0
if __name__=='__main__':
    os.makedirs(S+'bs',exist_ok=True);import multiprocessing as mp
    K=sys.argv[2:] or [f[:-4] for f in sorted(os.listdir(S+'rec')) if f.endswith('.pkl')];t0=time.time()
    with mp.Pool(int(sys.argv[1]),init) as p:
        for i,d in enumerate(p.imap_unordered(run,K)): (i%40==0) and print(i,len(K),round(d,1),round(time.time()-t0),flush=True)
    print('done',time.time()-t0)
