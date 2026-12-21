import struct
def u32(d,o): return struct.unpack_from('>I',d,o)[0]
def i32(d,o): return struct.unpack_from('>i',d,o)[0]
def u16(d,o): return struct.unpack_from('>H',d,o)[0]
def name_at(d,o):
    e=d.index(b'\0',o); return d[o:e].decode('latin1')
def group(d,g):
    n=u32(d,g+4); out=[]
    for i in range(1,n+1):
        e=g+8+i*16
        no=i32(d,e+8); do=i32(d,e+12)
        out.append((name_at(d,g+no) if no else '', g+do))
    return out
def parse_brres(d):
    assert d[:4]==b'bres'
    ro=u16(d,0xC); root=ro+8
    res={}
    for folder,fo in group(d,root):
        res[folder]={}
        for nm,o in group(d,fo): res[folder][nm]=o
    return res
if __name__=='__main__':
    import sys
    d=open(sys.argv[1],'rb').read()
    for f,items in parse_brres(d).items():
        print(f,len(items),list(items)[:400] if len(sys.argv)>2 else list(items)[:12])
