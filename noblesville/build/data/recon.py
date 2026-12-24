"""LiDAR -> LoD2 roof faces inside a footprint polygon. Units: metres."""
import numpy as np,shapely,cv2,math
from numba import njit
from shapely.geometry import LineString,Polygon,MultiLineString,box
from shapely.ops import polygonize,unary_union
from scipy.spatial import cKDTree

@njit(cache=True)
def normals(P,nb):
    n=len(P);N=np.zeros((n,3));C=np.zeros(n)
    for i in range(n):
        sx=sy=sz=0.;k=0
        for j in nb[i]:
            if j<n: sx+=P[j,0];sy+=P[j,1];sz+=P[j,2];k+=1
        if k<5: C[i]=9;continue
        sx/=k;sy/=k;sz/=k;a=b=c=d=e=0.
        for j in nb[i]:
            if j<n:
                x=P[j,0]-sx;y=P[j,1]-sy;z=P[j,2]-sz;a+=x*x;b+=x*y;c+=y*y;d+=x*z;e+=y*z
        det=a*c-b*b
        if det<1e-9: C[i]=9;continue
        u=(d*c-e*b)/det;v=(e*a-d*b)/det;r=0.
        for j in nb[i]:
            if j<n: q=P[j,2]-sz-u*(P[j,0]-sx)-v*(P[j,1]-sy);r+=q*q
        l=math.sqrt(u*u+v*v+1);N[i,0]=-u/l;N[i,1]=-v/l;N[i,2]=1/l;C[i]=math.sqrt(r/k)
    return N,C

@njit(cache=True)
def grow(P,N,C,nb,order,dt,ct,minpts):
    n=len(P);L=np.full(n,-1,np.int32);st=np.zeros(n,np.int32);PL=[];lab=0
    for s in order:
        if L[s]>=0 or C[s]>0.09: continue
        # plane z=a x+b y+c seeded by the local normal; refit while growing
        x0=P[s,0];y0=P[s,1];z0=P[s,2];a=-N[s,0]/N[s,2];b=-N[s,1]/N[s,2];c=0.
        S0=Sx=Sy=Sz=Sxx=Sxy=Syy=Sxz=Syz=0.;top=1;st[0]=s;L[s]=lab;cnt=0;nx=0;mem=[s]
        while top>0:
            top-=1;i=st[top];x=P[i,0]-x0;y=P[i,1]-y0;z=P[i,2]-z0
            S0+=1;Sx+=x;Sy+=y;Sz+=z;Sxx+=x*x;Sxy+=x*y;Syy+=y*y;Sxz+=x*z;Syz+=y*z;cnt+=1
            if cnt>=12 and cnt>=nx:
                nx=int(cnt*1.3)+1
                mx=Sx/S0;my=Sy/S0;mz=Sz/S0;A=Sxx/S0-mx*mx;B=Sxy/S0-mx*my;D=Syy/S0-my*my;E=Sxz/S0-mx*mz;F=Syz/S0-my*mz;det=A*D-B*B
                if det>1e-6: a=(E*D-F*B)/det;b=(F*A-E*B)/det;c=mz-a*mx-b*my
            l=math.sqrt(a*a+b*b+1)
            for j in nb[i]:
                if j<n and L[j]<0:
                    if abs((P[j,2]-z0-a*(P[j,0]-x0)-b*(P[j,1]-y0)-c)/l)<dt:
                        if C[j]>0.12 or (N[j,0]*-a+N[j,1]*-b+N[j,2])/l>ct:
                            L[j]=lab;st[top]=j;top+=1;mem.append(j)
        if cnt<minpts:
            for j in mem: L[j]=-2
            continue
        PL.append((a,b,z0+c-a*x0-b*y0,float(cnt)));lab+=1
    return L,PL

@njit(cache=True)
def gridlab(gz,pl,lam,inside,gx0,gy0,res,L0,it):
    """ICM labelling of grid cells to planes with a smoothness prior"""
    h,w=gz.shape;L=L0.copy();K=len(pl)
    for t in range(it):
        for i in range(h):
            for j in range(w):
                if not inside[i,j]: continue
                x=gx0+(j+.5)*res;y=gy0+(i+.5)*res;be=1e9;bl=L[i,j]
                for k in range(K):
                    if not np.isnan(gz[i,j]):
                        d=abs(gz[i,j]-pl[k,0]*x-pl[k,1]*y-pl[k,2]);e=min(d/0.12,6.)
                    else: e=0.5
                    f=0.
                    for di in (-1,0,1):
                        for dj in (-1,0,1):
                            a=i+di;b=j+dj
                            if (di or dj) and 0<=a<h and 0<=b<w and inside[a,b] and L[a,b]>=0 and L[a,b]!=k: f+=1. if di==0 or dj==0 else .6
                    e+=lam*f
                    if e<be: be=e;bl=k
                L[i,j]=bl
    return L

def merge_planes(P,L,PL):
    PL=[list(p) for p in PL];K=len(PL);par=list(range(K));cen=[P[L==k].mean(0) for k in range(K)]
    def f(i):
        while par[i]!=i:i=par[i]
        return i
    for i in range(K):
        for j in range(i+1,K):
            a,b=PL[i],PL[j];na=np.array([-a[0],-a[1],1]);nb=np.array([-b[0],-b[1],1]);c=na@nb/np.linalg.norm(na)/np.linalg.norm(nb)
            if c<math.cos(math.radians(5)): continue
            d1=abs(a[0]*cen[j][0]+a[1]*cen[j][1]+a[2]-cen[j][2]);d2=abs(b[0]*cen[i][0]+b[1]*cen[i][1]+b[2]-cen[i][2])
            if max(d1,d2)<0.22: par[f(j)]=f(i)
    r=np.array([f(i) for i in range(K)]);u=np.unique(r);m=np.searchsorted(u,r);L2=np.where(L>=0,m[np.maximum(L,0)],L)
    out=[]
    for k in range(len(u)):
        Q=P[L2==k];c=Q.mean(0);A=np.c_[Q[:,0]-c[0],Q[:,1]-c[1]]
        s,*_=np.linalg.lstsq(np.vstack([A,np.eye(2)*0.3]),np.r_[Q[:,2]-c[2],0,0],rcond=None)
        if math.hypot(*s)<0.035: s=np.zeros(2)   # flat roof: keep it level
        out.append((s[0],s[1],c[2]-s[0]*c[0]-s[1]*c[1],len(Q)))
    return L2,np.array(out)

def dom_dir(poly):
    c=np.asarray(poly.exterior.coords);d=np.diff(c,axis=0);l=np.hypot(*d.T);a=np.arctan2(d[:,1],d[:,0]);return math.atan2((l*np.sin(4*a)).sum(),(l*np.cos(4*a)).sum())/4

def recon(poly,P,maxl=36):
    """returns list of (Polygon,(a,b,c)) covering poly, fit rms"""
    poly=shapely.make_valid(poly)
    if poly.geom_type!='Polygon': poly=max(shapely.get_parts(poly),key=lambda q:q.area)
    A=poly.area;n=len(P)
    if n<10: return None
    big=A>2500; big2=A>12000
    if n>60000: P=P[np.random.default_rng(0).choice(n,60000,replace=False)];n=len(P)
    dens=n/A; o=np.array([P[:,0].mean(),P[:,1].mean(),0]);P=P-o;poly=shapely.affinity.translate(poly,-o[0],-o[1])
    t=cKDTree(P[:,:2]);_,nb=t.query(P[:,:2],k=min(13,n),distance_upper_bound=max(1.2,2.6/math.sqrt(dens)));nb=nb.astype(np.int64)
    N,C=normals(P,nb);minp=int(max(8,dens*(1.3 if A<700 else 5 if not big else 14)))
    L,PL=grow(P,N,C,nb,np.argsort(C),0.13 if A<700 else 0.16,math.cos(math.radians(16)),minp)
    if not len(PL):
        z=np.median(P[:,2]);return [(shapely.affinity.translate(poly,o[0],o[1]),(0,0,z))],0.5
    PL=sorted(range(len(PL)),key=lambda k:-PL[k][3]) and PL
    L,pl=merge_planes(P,L,PL)
    if len(pl)>40:
        keep=np.argsort(-pl[:,3])[:40];mp=np.full(len(pl),-2);mp[keep]=np.arange(len(keep));L=np.where(L>=0,mp[np.maximum(L,0)],L);pl=pl[keep]
    res=0.35 if A<700 else 0.5 if not big else 0.9 if not big2 else 1.6
    x0,y0,x1,y1=poly.bounds;w=int((x1-x0)/res)+1;h=int((y1-y0)/res)+1
    ins=np.zeros((h,w),np.uint8);rings=[np.asarray(poly.exterior.coords)]+[np.asarray(r.coords) for r in poly.interiors]
    cv2.fillPoly(ins,[np.round(((r-[x0,y0])/res-0.5)*16).astype(np.int32) for r in rings],1,shift=4);ins=ins.astype(bool)
    gz=np.full((h,w),np.nan);gl=np.full((h,w),-1,np.int32);j=((P[:,0]-x0)/res).astype(int);i=((P[:,1]-y0)/res).astype(int);ok=(i>=0)&(j>=0)&(i<h)&(j<w)
    od=np.argsort(P[:,2]);od=od[ok[od]];gz[i[od],j[od]]=P[od,2];gl[i[od],j[od]]=np.maximum(L[od],-1)
    if len(pl)>1:
        lab=gridlab(gz,pl[:,:3],0.45,ins,x0,y0,res,gl,6)
    else: lab=np.where(ins,0,-1).astype(np.int32)
    th=dom_dir(poly);lines=[];tol=max(res*1.6,0.7)
    K=len(pl)
    if K>1:
        prs={}
        for ax in (0,1):
            a=lab[:-1] if ax==0 else lab[:,:-1];b=lab[1:] if ax==0 else lab[:,1:];ii,jj=np.where((a!=b)&(a>=0)&(b>=0))
            for q,r in zip(ii,jj):
                u,v=a[q,r],b[q,r];k=(min(u,v),max(u,v));prs.setdefault(k,[]).append((x0+(r+(.5 if ax==0 else 1))*res,y0+(q+(1 if ax==0 else .5))*res))
        for (u,v),B in prs.items():
            B=np.array(B)
            if len(B)*res<0.9: continue
            da,db,dc=pl[u,:3]-pl[v,:3];g=math.hypot(da,db);flat=max(math.hypot(*pl[u,:2]),math.hypot(*pl[v,:2]))<.09;used=np.zeros(len(B),bool)
            if g>0.10 and not flat:
                d=(da*B[:,0]+db*B[:,1]+dc)/g;near=np.abs(d)<tol
                if near.sum()*res>max(1.0,0.3*len(B)*res):
                    nx,ny=da/g,db/g;off=-dc/g;s=B[near]@[-ny,nx];lines.append((nx,ny,off,s.min(),s.max(),near.sum()*3));used=near
            R=B[~used]
            for _ in range(5):
                if len(R)*res<1.4: break
                best=None
                c=[th,th+math.pi/2]
                if g>0.1 and not flat: q=math.atan2(db,da);c+=[q,q+math.pi/2]
                if len(R)>=8:
                    m=R-R.mean(0);_,_,vt=np.linalg.svd(m,full_matrices=False);c.append(math.atan2(vt[1,1],vt[1,0]))
                for ci,t_ in enumerate(c):
                    nx,ny=math.cos(t_),math.sin(t_);d=np.sort(R@[nx,ny]);wn=res*1.3
                    hi=np.searchsorted(d,d+wn,'right')-np.arange(len(d));k=hi.argmax();sc=hi[k]*(1 if ci<2 else .45 if flat else .9 if ci<4 else .72)
                    if best is None or sc>best[0]: best=(sc,nx,ny,d[k:k+hi[k]].mean(),hi[k])
                _,nx,ny,off,cn=best
                if cn*res<1.2: break
                d=np.abs(R@[nx,ny]-off)<res;s=R[d]@[-ny,nx];lines.append((nx,ny,off,s.min(),s.max(),d.sum()));R=R[~d]
    # merge near-duplicate lines
    lines.sort(key=lambda l:-l[5]);U=[]
    for l in lines:
        for u in U:
            c=l[0]*u[0]+l[1]*u[1]
            if abs(c)>0.996:
                ms=(l[3]+l[4])/2;px=l[0]*l[2]-l[1]*ms;py=l[1]*l[2]+l[0]*ms
                if abs(px*u[0]+py*u[1]-u[2])<max(.35,res*.7):
                    e=[(l[0]*l[2]-l[1]*q)*-u[1]+(l[1]*l[2]+l[0]*q)*u[0] for q in l[3:5]];u[3]=min(u[3],*e);u[4]=max(u[4],*e);break
        else: U.append(list(l))
    U=U[:maxl];faces=None
    if U:
        far=math.hypot(x1-x0,y1-y0);ext=far if len(U)<=9 else max(2.2,res*4);segs=[poly.boundary]
        for nx,ny,off,s0,s1,_ in U: segs.append(LineString([(nx*off-ny*(s0-ext),ny*off+nx*(s0-ext)),(nx*off-ny*(s1+ext),ny*off+nx*(s1+ext))]).intersection(poly.buffer(.01)))
        cells=[c for c in polygonize(shapely.node(unary_union(segs))) if c.area>1e-4 and poly.contains(c.representative_point())]
        idm=np.zeros((h,w),np.int32)
        for q,c in enumerate(cells):
            cv2.fillPoly(idm,[np.round(((np.asarray(r.coords)-[x0,y0])/res-0.5)*16).astype(np.int32) for r in [c.exterior,*c.interiors]],q+1,shift=4)
        m=(idm>0)&(lab>=0);H=np.zeros((len(cells)+1,K));np.add.at(H,(idm[m],lab[m]),1);H=H[1:]
        cl=np.where(H.sum(1)>=2,H.argmax(1),-1)
        for _ in range(3):
            for q in np.where(cl<0)[0]:
                bl=0;c=cells[q];best=-1
                for r in shapely.STRtree(cells).query(c.buffer(.01)) if len(cells)>60 else range(len(cells)):
                    if r!=q and cl[r]>=0:
                        e=c.boundary.intersection(cells[r].buffer(.01)).length
                        if e>best+1e-3 and e>0.02: best=e;bl=cl[r];cl[q]=bl
        if (cl<0).all(): cl[:]=0
        cl[cl<0]=int(np.bincount(cl[cl>=0]).argmax()); faces=[]
        for k in np.unique(cl):
            f=unary_union([cells[q].buffer(.004,join_style=2) for q in np.where(cl==k)[0]]).buffer(-.004,join_style=2).simplify(.03)
            for p in shapely.get_parts(f):
                if p.geom_type=='Polygon' and p.area>.08: faces.append((p,tuple(pl[k,:3])))
    if not faces:
        k=int(np.bincount(lab[lab>=0]).argmax()) if (lab>=0).any() else 0;faces=[(poly,tuple(pl[k,:3]))]
    # fit error of the final model against the points
    zz=np.full(n,np.nan)
    for p,q in faces:
        m=shapely.contains_xy(p,P[:,0],P[:,1]);zz[m]=q[0]*P[m,0]+q[1]*P[m,1]+q[2]
    e=np.abs(zz-P[:,2]);e=e[~np.isnan(e)];med=float(np.median(e)) if len(e) else 1.
    return [(shapely.affinity.translate(p,o[0],o[1]),(q[0],q[1],q[2]-q[0]*o[0]-q[1]*o[1])) for p,q in faces],(med,float((e<.2).mean()) if len(e) else 0)
