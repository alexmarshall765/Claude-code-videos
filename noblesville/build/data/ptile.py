"""Process one LiDAR tile: roofs, rooftop units, extra structures, trees, bridge decks."""
import sys,os,pickle,time,json,warnings; warnings.filterwarnings('ignore')
os.environ['OMP_NUM_THREADS']='1'; os.environ['NUMBA_NUM_THREADS']='1'
from cfg import *; from recon import *
from scipy import ndimage as ndi
cv2.setNumThreads(1); DEM=None;CX=None
def init():
    global DEM,CX,CT,CC
    DEM=np.load(S+'out/dem12.npy',mmap_mode='r'); CX=pickle.load(open(S+'out/cplx.pkl','rb')); CC=np.array([c['poly'].centroid.coords[0] for c in CX]); CT=shapely.STRtree([c['poly'] for c in CX])
def gz(x,y):
    j=(np.asarray(x)-X0)/1.2;i=(np.asarray(y)-Y0)/1.2;j=np.clip(j,0,DEM.shape[1]-1.01);i=np.clip(i,0,DEM.shape[0]-1.01);a=i.astype(int);b=j.astype(int);u=i-a;v=j-b
    return DEM[a,b]*(1-u)*(1-v)+DEM[a,b+1]*(1-u)*v+DEM[a+1,b]*u*(1-v)+DEM[a+1,b+1]*u*v
def load(k,bb):
    tx,ty=map(int,k.split('_')); out=[]
    for a in(-1250,0,1250):
        for b in(-1250,0,1250):
            x0=(tx+a-OX)*FT;y0=(ty+b-OY)*FT;w=1250*FT
            if x0>bb[2] or x0+w<bb[0] or y0>bb[3] or y0+w<bb[1]: continue
            p=S+f'pts/{tx+a}_{ty+b}.npz'
            if not os.path.exists(p): continue
            d=np.load(p); X=(d['x']*.01*FT+x0).astype(np.float64);Y=d['y']*.01*FT+y0;m=(X>bb[0])&(X<bb[2])&(Y>bb[1])&(Y<bb[3])&(d['c']!=2)
            out.append(np.c_[X[m],Y[m],d['z'][m]*.01*FT,d['c'][m],d['r'][m]])
    return np.concatenate(out)
def ortho(mask,x0,y0,res):
    """regularised outlines of a binary mask"""
    cs,hi=cv2.findContours(mask.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); out=[]
    for c in cs:
        c=c[:,0,:].astype(np.float32); 
        if len(c)<6: continue
        (cx,cy),(w,h),an=cv2.minAreaRect(c); area=cv2.contourArea(c); w+=1;h+=1
        if min(w,h)*res<1.8: continue
        if area+cv2.arcLength(c,True)/2>.80*w*h: q=cv2.boxPoints(((cx,cy),(w,h),an))
        else:
            t=math.radians(an);R=np.array([[math.cos(t),math.sin(t)],[-math.sin(t),math.cos(t)]]);d=cv2.approxPolyDP(c,1.5,True)[:,0]@R.T;n=len(d)
            if n<4: continue
            L=[]
            for i in range(n):
                a,b=d[i],d[(i+1)%n];ax=abs(b-a);k=0 if ax[0]>ax[1] else 1;v=(a[1-k]+b[1-k])/2;l=ax[k]
                if L and L[-1][0]==k: o=L[-1];o[1]=(o[1]*o[2]+v*l)/(o[2]+l+1e-6);o[2]+=l
                else: L.append([k,v,l])
            if len(L)>1 and L[0][0]==L[-1][0]: o=L.pop();L[0][1]=(L[0][1]*L[0][2]+o[1]*o[2])/(L[0][2]+o[2]+1e-6)
            if len(L)<4: q=cv2.boxPoints(((cx,cy),(w,h),an))
            else: q=np.array([[L[i][1],L[i-1][1]] if L[i][0]==1 else [L[i-1][1],L[i][1]] for i in range(len(L))])@R
        p=Polygon(np.asarray(q)*res+[x0+res/2,y0+res/2])
        if not p.is_valid: p=Polygon(cv2.boxPoints(((cx,cy),(w,h),an))*res+[x0+res/2,y0+res/2])
        out.append(p)
    return out
def units(faces,poly,Q,th,house):
    """small raised objects (HVAC, chimneys) above the fitted roof"""
    zz=np.full(len(Q),np.nan)
    for p,q in faces: m=shapely.contains_xy(p,Q[:,0],Q[:,1]);zz[m]=q[0]*Q[m,0]+q[1]*Q[m,1]+q[2]
    d=Q[:,2]-zz;m=(d>(.45 if house else .5))&(d<(2.6 if house else 5));U=Q[m];dd=d[m]
    if len(U)<3: return []
    n=cKDTree(U[:,:2]);pr=n.query_pairs(.75 if house else .9,output_type='ndarray')
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    k,l=connected_components(coo_matrix((np.ones(len(pr)),(pr[:,0],pr[:,1])),(len(U),)*2),directed=False);out=[];c,s=math.cos(th),math.sin(th)
    cnt=np.bincount(l)
    for i in np.where(cnt>=(4 if house else 5))[0]:
        V=U[l==i];h=dd[l==i];u=V[:,0]*c+V[:,1]*s;v=-V[:,0]*s+V[:,1]*c;a,b=np.percentile(u,[3,97]),np.percentile(v,[3,97]);w,e=max(b0:=a[1]-a[0]+.2,.5),max(b[1]-b[0]+.2,.5)
        if house and (w>2.2 or e>2.2 or max(w,e)/min(w,e)>3.2): continue
        if not house and (w*e>160 or min(w,e)<.45 or len(V)<.25*w*e*4): continue
        mu,mv=a.mean(),b.mean();ht=float(np.percentile(V[:,2],85));out.append((round(mu*c-mv*s,2),round(mu*s+mv*c,2),round(w,2),round(e,2),round(ht,2),round(float(np.median(h)),2)))
    return out[:60]
def run(k):
    t0=time.time();tx,ty=map(int,k.split('_'));x0=(tx-OX)*FT;y0=(ty-OY)*FT;w=1250*FT;of=S+f'rec/{k}.pkl'
    if os.path.exists(of): return 0
    ii=[i for i in CT.query(box(x0,y0,x0+w,y0+w)) if x0<=CC[i,0]<x0+w and y0<=CC[i,1]<y0+w]
    bb=[x0-12,y0-12,x0+w+12,y0+w+12]
    for i in ii: b=CX[i]['poly'].bounds;bb=[min(bb[0],b[0]-1),min(bb[1],b[1]-1),max(bb[2],b[2]+1),max(bb[3],b[3]+1)]
    P=load(k,bb);f=P[:,4]==1;B=P[(P[:,3]==6)&f][:,:3];O=P[((P[:,3]==6)|(P[:,3]==1))&f][:,:3];out=dict(b=[],trees=None,deck=None)
    tb=cKDTree(B[:,:2]) if len(B) else None;to=cKDTree(O[:,:2]) if len(O) else None
    def near(t,Q,p,b=.15):
        if t is None: return np.zeros((0,3))
        q=Q[t.query_ball_point(p.centroid.coords[0],math.hypot(p.bounds[2]-p.bounds[0],p.bounds[3]-p.bounds[1])*.75+1)];return q[shapely.contains_xy(p.buffer(b),q[:,0],q[:,1])] if len(q) else q
    def one(p,meta):
        c=np.asarray(p.exterior.coords);g=gz(c[:,0],c[:,1]);zg=float(np.min(g));A=p.area;Q=near(tb,B,p);r=None
        if len(Q)>=max(8,.12*A*4) :
            z=Q[:,2]-zg;Q=Q[(z>1.5)&(z<75)]
            try: r=recon(p,Q) if len(Q)>=max(8,.12*A*4) else None
            except Exception as e: r=None
        rec=dict(poly=p,g=zg,gm=float(np.max(g)),**meta)
        if r and type(r[1])==tuple:
            rec.update(faces=r[0],err=r[1]);hs=A<420 and len(r[0])>1 and max(math.hypot(*q[:2]) for _,q in r[0])>.15
            try: rec['units']=units(r[0],p,near(to,O,p,-.25),dom_dir(p),hs)
            except Exception: rec['units']=[]
            rec['par']=0.
            if not hs and A>60:   # measured parapet height: edge returns above the flat roof just inside
                try:
                    q=near(to,O,p,.35);e=p.exterior;e=shapely.simplify(e,.1);import shapely as sh
                    dd=sh.distance(e,sh.points(q[:,:2]));qq=q[dd<.45];zz=np.full(len(qq),np.nan);ip=p.buffer(-1.0)
                    if len(qq)>20 and not ip.is_empty:
                        nr=np.array([sh.shortest_line(sh.Point(*u),ip).coords[1] for u in qq[:400,:2]]);qq=qq[:400];zz=np.full(len(qq),np.nan)
                        for f_,pl in r[0]: m=sh.contains_xy(f_.buffer(.05),nr[:,0],nr[:,1]);zz[m]=pl[0]*nr[m,0]+pl[1]*nr[m,1]+pl[2]
                        d=qq[:,2]-zz;d=d[(d>-1)&(d<2.2)]
                        if len(d)>12: v=float(np.percentile(d,80));rec['par']=v if v>.18 else 0.
                except Exception: pass
        else: rec.update(faces=None,err=None,units=[],npt=len(Q))
        return rec
    for i in ii: c=CX[i];out['b'].append(one(c['poly'],{q:c[q] for q in('name','h','sub','cls','src','nf')}))
    # structures the footprints miss
    res=.5;n=int(w/res)+1;M=np.zeros((n,n),np.uint8);m=(B[:,0]>x0)&(B[:,0]<x0+w)&(B[:,1]>y0)&(B[:,1]<y0+w);h=B[:,2]-gz(B[:,0],B[:,1]);m&=h>1.7
    M[((B[m,1]-y0)/res).astype(int),((B[m,0]-x0)/res).astype(int)]=1;M=cv2.morphologyEx(M,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8));K=np.zeros_like(M)
    for i in CT.query(box(x0-2,y0-2,x0+w+2,y0+w+2)):
        p=CX[i]['poly'].buffer(.9);cv2.fillPoly(K,[np.round((np.asarray(p.exterior.coords)-[x0,y0])/res-.5).astype(np.int32)],1)
    M[K>0]=0;M=cv2.morphologyEx(M,cv2.MORPH_OPEN,np.ones((3,3),np.uint8));nl,lb,st,_=cv2.connectedComponentsWithStats(M,connectivity=4)
    for q in range(1,nl):
        if st[q,4]*res*res<7: continue
        for p in ortho(lb==q,x0,y0,res):
            if p.area>7 and not (len(CT.query(p,predicate='intersects')) and p.intersection(unary_union([CX[i]['poly'] for i in CT.query(p,predicate='intersects')])).area>.35*p.area): out['b'].append(one(p,dict(name=None,h=None,sub=None,cls=None,src='L',nf=None)))
    out['b']=[b for b in out['b'] if not(b['src']=='L' and b['faces'] is None)]
    # trees from high vegetation first returns
    V=P[((P[:,3]==5)|(P[:,3]==4))&f];res=.5;ex=10;n=int((w+2*ex)/res)+1;C=np.zeros((n,n),np.float32)
    if len(V):
        m=(V[:,0]>x0-ex)&(V[:,0]<x0+w+ex)&(V[:,1]>y0-ex)&(V[:,1]<y0+w+ex);V=V[m];hh=V[:,2]-gz(V[:,0],V[:,1]);m=(hh>1.5)&(hh<45);V=V[m];hh=hh[m]
        i=((V[:,1]-y0+ex)/res).astype(int);j=((V[:,0]-x0+ex)/res).astype(int);np.maximum.at(C,(i,j),hh)
        G=cv2.GaussianBlur(cv2.morphologyEx(C,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5))),(0,0),1.1);H=[]
        for lo,hi,r in((1.6,7,3),(7,14,5),(14,50,7)):
            mx=ndi.maximum_filter(G,footprint=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*r+1,2*r+1)));i,j=np.where((G==mx)&(G>=lo)&(G<hi));H+=list(zip(i,j))
        if H:
            H=np.array(H);mk=np.zeros(G.shape,np.int32);mk[H[:,0],H[:,1]]=np.arange(1,len(H)+1)
            from skimage.segmentation import watershed
            W=watershed(-G,mk,mask=G>1.4);ar=np.bincount(W.ravel(),minlength=len(H)+1)[1:]*res*res;z=ndi.maximum_filter(C,3)[H[:,0],H[:,1]]
            x=H[:,1]*res+x0-ex+res/2;y=H[:,0]*res+y0-ex+res/2;m=(x>=x0)&(x<x0+w)&(y>=y0)&(y<y0+w)&(ar>1.4)&(z>1.8);dn=np.bincount(W[((V[:,1]-y0+ex)/res).astype(int),((V[:,0]-x0+ex)/res).astype(int)][hh>1.8],minlength=len(H)+1)[1:]/np.maximum(ar,.5);out['trees']=np.c_[x,y,z,np.sqrt(ar/np.pi),dn][m].astype(np.float32)
    D=P[(P[:,3]==17)&f][:,:3]
    if len(D): out['deck']=D.astype(np.float32)
    pickle.dump(out,open(of+'.tmp','wb'));os.replace(of+'.tmp',of);return time.time()-t0
if __name__=='__main__':
    os.makedirs(S+'rec',exist_ok=True);import multiprocessing as mp
    K=[p[0] for p in json.load(open(S+'out/prio.json'))] if len(sys.argv)<3 else sys.argv[2:]
    AL={p[0] for p in json.load(open(S+'out/prio.json'))}
    def ready(k):
        tx,ty=map(int,k.split('_'));return all(f'{tx+a}_{ty+b}' not in AL or os.path.exists(S+f'pts/{tx+a}_{ty+b}.npz') for a in(-1250,0,1250) for b in(-1250,0,1250))
    t0=time.time();n=0
    with mp.Pool(int(sys.argv[1]),init) as p:
        for d in p.imap_unordered(run,[k for k in K if ready(k) and not os.path.exists(S+f'rec/{k}.pkl')]): n+=1; (n%20==0 or len(K)<9) and print(n,len(K),round(d,1),round(time.time()-t0),flush=True)
