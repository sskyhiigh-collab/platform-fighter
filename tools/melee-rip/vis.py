import struct
from mlib import *
def u32(a,o): return struct.unpack_from('>I',a.data,o)[0]
def lists(ent):   # FtPartsVisLookup: {count, ptr -> [ {n, ptr->u8[n]} ]}
    out=[]
    if ent is None: return out
    n=u32(PL,ent); arr=PL.ptr(ent+4)
    if arr is None: return [[] for _ in range(n)]   # (Peach: a counted list with no array)
    for i in range(n):
        e=arr+8*i; k=u32(PL,e); p=PL.ptr(e+4)
        out.append(list(PL.data[p:p+k]) if p is not None else [])
    return out
def vis():
    x8=PL.ptr(FT+8); mn=u32(PL,x8); vt=PL.ptr(x8+4)
    if PL.size_of(vt): mn=min(mn, PL.size_of(vt)//16)   # (Peach counts 7 model sets but her table holds 5)
    res=[]
    for m in range(mn):
        row=[lists(PL.ptr(vt+16*m+4*j)) for j in range(4)]
        res.append(row)
    return mn,res
def lo_all(costume=0):   # every model set's low-poly DObjs (vis_table[costume][1]: FtPartsVisLookup per set, decomp types.h FtPartsDesc)
    x8=PL.ptr(FT+8); mn=u32(PL,x8); vt=PL.ptr(x8+4); lk=PL.ptr(vt+16*costume+4) or PL.ptr(vt+4); out=set()
    if lk is None: return out
    for m in range(mn):
        n=u32(PL,lk+8*m); arr=PL.ptr(lk+8*m+4)
        for j in range(n if arr is not None else 0):
            k=u32(PL,arr+8*j); p=PL.ptr(arr+8*j+4)
            if p is not None: out|=set(PL.data[p:p+k])
    return out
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
