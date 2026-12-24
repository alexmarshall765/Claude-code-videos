"""List or delete LiDAR point tiles that no later step needs: the tile and its 8 neighbours are processed and its cars are extracted."""
import os,pickle,glob,sys,json,numpy as np
from cfg import *
def names():
    return {p[0] for p in json.load(open(S+'out/prio.json'))}
def free():
    N=names();R={f[:-4] for f in os.listdir(S+'rec') if f.endswith('.pkl')};C={f[:-4] for f in os.listdir(S+'cars') if f.endswith('.npy')};nb=lambda k:['_'.join(map(str,(int(k.split('_')[0])+1250*i,int(k.split('_')[1])+1250*j))) for i in(-1,0,1) for j in(-1,0,1)]
    return [k for k in (f[:-4] for f in os.listdir(S+'pts') if f.endswith('.npz')) if k in C and all(n in R for n in nb(k) if n in N)]
if __name__=='__main__':
    if len(sys.argv)<2:
        for d in('rec','bs','lean','cars'):
            bad=[]
            for f in glob.glob(S+d+'/*'):
                try: assert not f.endswith('.tmp');pickle.load(open(f,'rb')) if f.endswith('.pkl') else np.load(f)
                except Exception as e: bad.append(f)
            print(d,len(os.listdir(S+d)),'bad',bad[:6],len(bad))
        print(len(names()),list(names())[:2],'points',len(os.listdir(S+'pts')))
    F=free();print('free',len(F),round(sum(os.path.getsize(S+f'pts/{k}.npz') for k in F)/1e9,2),'GB')
    if len(sys.argv)>1:
        for k in F: open(S+f'done/{k}','w').close();os.remove(S+f'pts/{k}.npz')
