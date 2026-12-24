import os,time,urllib.request,json
from concurrent.futures import ThreadPoolExecutor
from cfg import *
I=json.load(open(S+'out/lidx.json')); B='https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/OPR/Projects/IN_HamiltonCounty_A25/IN_HamiltonCo_1_A25/TIFF/'
T=tiles_ft(pad=20); t0=time.time(); bad=[]
def go(t):
    p=S+f'dem/{t[0]}_{t[1]}.tif'; k=f'{t[0]}_{t[1]}'
    if os.path.exists(p): return
    if k not in I: bad.append(k); return
    u=B+I[k][0].replace('_LPC_','_OPR_').replace('.laz','.tif')
    for i in range(5):
        try: open(p,'wb').write(urllib.request.urlopen(u,timeout=60).read()); return
        except Exception as e: err=e; time.sleep(1+i)
    bad.append((k,str(err)))
with ThreadPoolExecutor(24) as ex: list(ex.map(go,T))
print('dem',len(T),'bad',bad[:5],len(bad),time.time()-t0, sum(I[f'{t[0]}_{t[1]}'][1] for t in T if f'{t[0]}_{t[1]}' in I)/1e9)
