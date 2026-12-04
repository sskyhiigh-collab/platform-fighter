import struct
from mlib import *
def u32(a,o): return struct.unpack_from('>I',a.data,o)[0]
def lists(ent):   # FtPartsVisLookup: {count, ptr -> [ {n, ptr->u8[n]} ]}
    out=[]
    if ent is None: return out
    n=u32(PL,ent); arr=PL.ptr(ent+4)
    for i in range(n):
        e=arr+8*i; k=u32(PL,e); p=PL.ptr(e+4)
        out.append(list(PL.data[p:p+k]) if p is not None else [])
    return out
def vis():
    x8=PL.ptr(FT+8); mn=u32(PL,x8); vt=PL.ptr(x8+4)
    res=[]
    for m in range(mn):
        row=[lists(PL.ptr(vt+16*m+4*j)) for j in range(4)]
        res.append(row)
    return mn,res
def ndobj():
    n=0
    for j in JS:
        d=j.get('dobj')
        while d is not None: n+=1; d=NR.ptr(d+4)
    return n
if __name__=='__main__':
    mn,res=vis(); print(CODE,'models',mn,'dobjs(root chain)',end=' ')
    d=JS[0]['dobj']; n=0
    while d is not None: n+=1; d=NR.ptr(d+4)
    print(n, 'alldobj', ndobj())
    for m,row in enumerate(res): print(' model',m, row)
