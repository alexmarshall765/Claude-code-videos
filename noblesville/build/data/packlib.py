import numpy as np,zlib
def planes(a):
    a=np.asarray(a);n=a.dtype.itemsize;return a.tobytes() if n==1 else np.frombuffer(a.astype(a.dtype.newbyteorder('<')).tobytes(),np.uint8).reshape(-1,n).T.tobytes()
class Pack:
    """named typed streams, byte-planar, raw-deflated together"""
    def __init__(s): s.d=[];s.h={};s.o=0
    def add(s,name,a,dt):
        a=np.asarray(a); 
        if a.size: i=np.iinfo(dt);assert a.min()>=i.min and a.max()<=i.max,(name,a.min(),a.max(),dt)
        a=a.astype(dt).ravel();b=planes(a);s.h[name]=[s.o,len(a),{'uint8':'u1','int8':'i1','uint16':'u2','int16':'i2'}[np.dtype(dt).name]];s.o+=len(b);s.d.append(b)
    def done(s):
        raw=b''.join(s.d);c=zlib.compressobj(9,zlib.DEFLATED,-15,9);return s.h,len(raw),c.compress(raw)+c.flush()
