import struct, numpy as np
from brres import u16,u32,i32,name_at,group
def f32(d,o): return struct.unpack_from('>f',d,o)[0]
def hermite(keys, nframes):
    """keys: list (frame, value, tangent) -> sampled array over 0..nframes-1"""
    keys=sorted(keys); out=np.empty(nframes)
    fr=np.array([k[0] for k in keys])
    for f in range(nframes):
        if f<=keys[0][0]: out[f]=keys[0][1]; continue
        if f>=keys[-1][0]: out[f]=keys[-1][1]; continue
        i=np.searchsorted(fr,f,side='right')-1
        f0,p0,t0=keys[i]; f1,p1,t1=keys[i+1]
        span=f1-f0
        if span<=0: out[f]=p1; continue
        t=(f-f0)/span; t2=t*t; t3=t2*t
        out[f]=(2*t3-3*t2+1)*p0+(-2*t3+3*t2)*p1+((t3-2*t2+t)*t0+(t3-t2)*t1)*span
    return out
def read_track(d,p,fmt,nframes):
    if fmt==1:
        n=u16(d,p); step=f32(d,p+8); base=f32(d,p+12); keys=[]
        for k in range(n):
            v=u32(d,p+16+4*k); tan=v&0xFFF
            if tan&0x800: tan-=0x1000
            keys.append((v>>24, base+step*(v>>12&0xFFF), tan/32.0))
        return hermite(keys,nframes)
    if fmt==2:
        n=u16(d,p); step=f32(d,p+8); base=f32(d,p+12); keys=[]
        for k in range(n):
            fr,val,tan=struct.unpack_from('>HHh',d,p+16+6*k)
            keys.append((fr/32.0, base+step*val, tan/256.0))
        return hermite(keys,nframes)
    if fmt==3:
        n=u16(d,p); keys=[struct.unpack_from('>3f',d,p+8+12*k) for k in range(n)]
        return hermite(keys,nframes)
    if fmt==4:
        step,base=f32(d,p),f32(d,p+4); return np.array([base+step*d[p+8+k] for k in range(nframes)])
    if fmt==5:
        step,base=f32(d,p),f32(d,p+4); return np.array([base+step*u16(d,p+8+2*k) for k in range(nframes)])
    if fmt==6:
        return np.array(struct.unpack_from('>%df'%nframes,d,p))
    raise Exception('track fmt %d'%fmt)
class CHR0:
    def __init__(s,d,o):
        s.name=name_at(d,o+i32(d,o+0x14))
        s.frames=u16(d,o+0x1C); s.loop=u32(d,o+0x20)
        s.bones={}
        n=s.frames  # sample count
        for bn,e in group(d,o+i32(d,o+0x10)):
            code=u32(d,e+4); p=e+8
            tr={}   # 'S','R','T' -> list of 3 arrays or None (model default)
            for kind,has,fmtsh,fixsh,iso in (('S',22,25,13,4),('R',23,27,16,5),('T',24,30,19,6)):
                if not code>>has&1: tr[kind]=None; continue
                fmt=code>>fmtsh&(3 if kind=='S' or kind=='T' else 7)
                isob=code>>iso&1
                comps=[]
                for c in range(1 if isob else 3):
                    fixed=code>>(fixsh+c)&1
                    if fixed: comps.append(np.full(n,f32(d,p)))
                    else: comps.append(read_track(d,e+u32(d,p),fmt,n))
                    p+=4
                if isob: comps=comps*3
                tr[kind]=comps
            if kind and code>>1&1: tr['identity']=True
            s.bones[bn]=dict(code=code,**tr)
