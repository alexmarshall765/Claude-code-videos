"""Selective LAZ reader over HTTP ranges: one flight line, only XY/returns, Z and classification layers."""
import struct,numpy as np,lazrs,laspy,io,time
class Loc:
    def __init__(s,p): s.b=open(p,'rb').read(); s.size=len(s.b)
    def rng(s,a,b): return s.b[a:b]
class View(io.RawIOBase):
    def __init__(s,src): s.s=src;s.p=0;s.c={}
    def seek(s,o,w=0): s.p=o if w==0 else (s.p+o if w==1 else s.s.size+o); return s.p
    def tell(s): return s.p
    def readable(s): return True
    def seekable(s): return True
    def read(s,n=-1):
        k=s.p//65536; out=b''
        if n<0: n=s.s.size-s.p
        while len(out)<n and s.p<s.s.size:
            k=s.p//65536
            if k not in s.c: s.c[k]=s.s.rng(k*65536,min((k+1)*65536,s.s.size))
            d=s.c[k][s.p-k*65536:][:n-len(out)]; out+=d; s.p+=len(d)
        return out
    def readinto(s,b): d=s.read(len(b)); b[:len(d)]=d; return len(d)
def opn(src):
    h=src.rng(0,4096); hs,off,nv=struct.unpack('<HII',h[94:104]); fmt=h[104]&63; rl=struct.unpack('<H',h[105:107])[0]
    sc=struct.unpack('<6d',h[131:179]); p=hs; vlr=None
    for _ in range(nv):
        uid=h[p+2:p+18];rid,ln=struct.unpack('<HH',h[p+18:p+22]); 
        if rid==22204: vlr=h[p+54:p+54+ln]
        p+=54+ln
    v=lazrs.LazVlr(vlr); f=View(src); f.seek(off); ct=lazrs.read_chunk_table(f,v)
    starts=[];o=off+8
    for n,b in ct: starts.append(o); o+=b
    nl=9+rl-30; return dict(fmt=fmt,rl=rl,nl=nl,hl=rl+4+4*nl,sc=sc,vlr=vlr,ct=ct,st=starts)
def heads(src,m):
    H=[]
    for s in m['st']:
        d=src.rng(s,s+m['hl']); H.append((struct.unpack('<iii',d[:12]),struct.unpack('<H',d[20:22])[0],struct.unpack('<I',d[m['rl']:m['rl']+4])[0],struct.unpack(f"<{m['nl']}I",d[m['rl']+4:m['hl']])))
    return H
SEL=lazrs.SELECTIVE_DECOMPRESS_XY_RETURNS_CHANNEL|lazrs.SELECTIVE_DECOMPRESS_Z|lazrs.SELECTIVE_DECOMPRESS_CLASSIFICATION
def chunk(src,m,i,L):
    n,b=m['ct'][i]; need=m['hl']+sum(L[:3]); d=src.rng(m['st'][i],m['st'][i]+need)
    if len(d)!=need: raise IOError('short')
    return d+bytes(b-need)
def decode(m,idx,bufs):
    ct=[m['ct'][i] for i in idx]; n=sum(c[0] for c in ct); out=np.zeros(n*m['rl'],np.uint8)
    lazrs.decompress_points_with_chunk_table(b''.join(bufs),m['vlr'],out,ct,lazrs.DecompressionSelection(SEL))
    a=out.reshape(n,m['rl']); xyz=np.frombuffer(a[:,:12].tobytes(),'<i4').reshape(n,3)*np.array(m['sc'][:3])+np.array(m['sc'][3:])
    return xyz,a[:,14]&15,a[:,16]
