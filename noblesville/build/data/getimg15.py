import sys,os,re,cv2,numpy as np,time,rasterio
from concurrent.futures import ThreadPoolExecutor
from cfg import *
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MAX_RETRY='6',GDAL_HTTP_RETRY_DELAY='1',CPL_VSIL_CURL_CHUNK_SIZE='1048576',GDAL_HTTP_MULTIRANGE='YES',GDAL_INGESTED_BYTES_AT_OPEN='65536')
y=int(sys.argv[1]); U={}
for u in open(S+f'dl/img_{y}_Hamilton.csv',encoding='utf-8-sig').read().split()[1:]:
    m=re.search(r'_(\d{4})(\d{4})_',u)
    if m and u.endswith('.tif'): U[(int(m[1]),int(m[2]))]=u
import json; T=[tuple(map(int,p[0].split('_'))) for p in json.load(open(S+'out/prio.json'))[:960]]; n=[0,0]; t0=time.time()
def go(t):
    p=S+f'img{y%100}h/{t[0]}_{t[1]}.jpg'
    if os.path.exists(p): return
    u=U.get((t[0]//100,t[1]//1000))
    if not u: n[1]+=1; print('nolist',t); return
    for k in range(4):
        try:
            with rasterio.open('/vsicurl/'+u) as r:
                assert abs(r.bounds.left-t[0])<1 and abs(r.bounds.bottom-t[1])<1,(r.bounds,t)
                a=r.read([3,2,1],out_shape=(3,2500,2500))
            cv2.imwrite(p,np.moveaxis(a,0,-1),[cv2.IMWRITE_JPEG_QUALITY,93]); n[0]+=1
            if n[0]%50==0: print(n,round(time.time()-t0),flush=True)
            return
        except AssertionError as e: print('bounds',e); n[1]+=1; return
        except Exception as e: err=e; time.sleep(2)
    n[1]+=1; print('fail',t,err)
with ThreadPoolExecutor(int(sys.argv[2])) as ex: list(ex.map(go,T))
print('done',n,len(T),time.time()-t0)
