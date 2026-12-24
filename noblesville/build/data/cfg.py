import numpy as np,os
S=os.path.join(os.environ.get('NOBLESVILLE_DATA',os.path.expanduser('~/noblesville-data')),'')   # working folder for downloads and results
FT=0.304800609601219
OX,OY=230950.0,1747500.0          # local origin (courthouse), EPSG:6459 ftUS
X0,Y0=-5990.4,-7168.0; EXT=14745.6 # local metre bounds (south-west corner), 3x3 tiles of 4915.2 m
def tiles_ft(step=1250,ox=230000,oy=1746250,pad=0):
    a0=OX+(X0-pad)/FT;a1=OX+(X0+EXT+pad)/FT;b0=OY+(Y0-pad)/FT;b1=OY+(Y0+EXT+pad)/FT
    f=lambda v,o:int(np.floor((v-o)/step))
    return [(ox+i*step,oy+j*step) for i in range(f(a0,ox),f(a1,ox)+1) for j in range(f(b0,oy),f(b1,oy)+1)]
