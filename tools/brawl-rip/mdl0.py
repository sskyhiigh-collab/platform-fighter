import struct, numpy as np
from brres import u32,i32,u16,name_at,group,parse_brres
def f32(d,o): return struct.unpack_from('>f',d,o)[0]
def i16(d,o): return struct.unpack_from('>h',d,o)[0]
SECT=['defs','bones','verts','norms','colors','uvs','mats','shaders','objs','texlinks','pltlinks']
def mat34(d,o):
    m=np.array(struct.unpack_from('>12f',d,o)).reshape(3,4); M=np.eye(4); M[:3]=m; return M
CT={0:('B',1),1:('b',1),2:('H',2),3:('h',2),4:('f',4)}
def read_array(d,h,ncomp,ctype,div,count):
    fmt,sz=CT[ctype]; base=h+i32(d,h+8)
    a=np.frombuffer(d,dtype='>'+{'B':'u1','b':'i1','H':'u2','h':'i2','f':'f4'}[fmt],count=count*ncomp,offset=base).astype(np.float64).reshape(count,ncomp)
    if ctype!=4: a/= (1<<div)
    return a
def read_colors(d,h,fmt,count):
    base=h+i32(d,h+8); out=np.zeros((count,4))
    for i in range(count):
        if fmt==0: v=u16(d,base+2*i); c=((v>>11)*255//31,(v>>5&63)*255//63,(v&31)*255//31,255)
        elif fmt in (1,2): q=base+(3 if fmt==1 else 4)*i; c=(d[q],d[q+1],d[q+2],255)
        elif fmt==3: v=u16(d,base+2*i); c=((v>>12)*17,(v>>8&15)*17,(v>>4&15)*17,(v&15)*17)
        elif fmt==4: q=base+3*i; v=(d[q]<<16)|(d[q+1]<<8)|d[q+2]; c=((v>>18)*255//63,(v>>12&63)*255//63,(v>>6&63)*255//63,(v&63)*255//63)
        else: q=base+4*i; c=tuple(d[q:q+4])
        out[i]=c
    return out/255
class MDL0:
    def __init__(s,d,o):
        s.d=d; s.o=o
        sec={SECT[i]:i32(d,o+0x10+4*i) for i in range(11)}
        s.sec={k:(o+v if v else 0) for k,v in sec.items()}
        s.name=name_at(d,o+i32(d,o+0x3C))
        info=o+0x40
        nt=info+i32(d,info+0x24)
        n=u32(d,nt); s.node_table=[i32(d,nt+4+4*i) for i in range(n)]
        s.parse_bones(); s.parse_defs(); s.parse_arrays(); s.parse_mats(); s.parse_objs()
    def items(s,k):
        return group(s.d,s.sec[k]) if s.sec[k] else []
    def parse_bones(s):
        d=s.d; s.bones=[]; byoff={}
        for nm,b in s.items('bones'):
            idx=i32(d,b+0xC); node=i32(d,b+0x10)
            S=struct.unpack_from('>3f',d,b+0x20); R=struct.unpack_from('>3f',d,b+0x2C); T=struct.unpack_from('>3f',d,b+0x38)
            par=i32(d,b+0x5C)
            bone=dict(name=nm,index=idx,node=node,flags=u32(d,b+0x14),S=S,R=R,T=T,parent_off=(b+par) if par else None,
                      world=mat34(d,b+0x70),inv=mat34(d,b+0xA0),off=b)
            s.bones.append(bone); byoff[b]=bone
        for b in s.bones:
            b['parent']=byoff[b['parent_off']]['index'] if b['parent_off'] else -1
        s.bones.sort(key=lambda b:b['index'])
        s.bone_by_node={b['node']:b['index'] for b in s.bones}
    def parse_defs(s):
        d=s.d; s.mix={}; s.draw=[]
        for nm,p in s.items('defs'):
            if nm=='NodeMix':
                while True:
                    c=d[p]
                    if c==1: break
                    if c==3:
                        mid=u16(d,p+1); n=d[p+3]; ws=[]
                        for k in range(n):
                            nid=u16(d,p+4+6*k); w=f32(d,p+6+6*k); ws.append((nid,w))
                        s.mix[mid]=ws; p+=4+6*n
                    elif c==5: p+=5
                    else: raise Exception('mix cmd %x'%c)
            elif nm.startswith('Draw'):
                while d[p]==4:
                    mat,obj,bone=u16(d,p+1),u16(d,p+3),u16(d,p+5); s.draw.append(dict(mat=mat,obj=obj,bone=bone,xlu=nm=='DrawXlu')); p+=8
    def node_weights(s,node):
        """node id -> [(bone index, weight)]"""
        if node in s.mix: return [(s.bone_by_node[n],w) for n,w in s.mix[node]]
        return [(s.bone_by_node[node],1.0)]
    def parse_arrays(s):
        d=s.d; s.arr={}
        for k in ('verts','norms','uvs','colors'):
            s.arr[k]={}
            for nm,h in s.items(k):
                idx=i32(d,h+0x10)
                if k=='verts':
                    nc=3 if u32(d,h+0x14) else 2; a=read_array(d,h,nc,u32(d,h+0x18),d[h+0x1C],u16(d,h+0x1E))
                elif k=='norms':
                    nc=3*(3 if u32(d,h+0x14)==1 else 1); a=read_array(d,h,nc,u32(d,h+0x18),d[h+0x1C],u16(d,h+0x1E))[:, :3]
                elif k=='uvs':
                    nc=2 if u32(d,h+0x14) else 1; a=read_array(d,h,nc,u32(d,h+0x18),d[h+0x1C],u16(d,h+0x1E))
                else:   # colours: RGBA 0-1 (formats: 0 RGB565, 1 RGB8, 2 RGBX8, 3 RGBA4, 4 RGBA6, 5 RGBA8)
                    a=read_colors(d,h,u32(d,h+0x18),u16(d,h+0x1E))
                s.arr[k][idx]=(nm,a)
    def parse_mats(s):
        d=s.d; s.mats={}
        for nm,m in s.items('mats'):
            idx=i32(d,m+0xC)
            ntex=u32(d,m+0x2C); toff=i32(d,m+0x30)
            texs=[]
            for t in range(ntex):
                tr=m+toff+0x34*t
                texs.append(dict(name=name_at(d,tr+i32(d,tr)), wrap_s=u32(d,tr+0x24) if False else None))
            # layer 0's wrap (texture ref +0x18 / +0x1C: 0 clamp, 1 repeat, 2 mirror) and its texture SRT (scale u, v; rotation; translation u, v at +0x1AC)
            w=[u32(d,m+toff+0x18),u32(d,m+toff+0x1C)] if ntex else [1,1]
            srt=[f32(d,m+0x1AC+4*k) for k in range(5)] if ntex else [1,1,0,0,0]
            s.mats[idx]=dict(name=nm,textures=[t['name'] for t in texs],xlu=bool(u32(d,m+0x10)&0x80000000),cull=u32(d,m+0x18),wrap=w,srt=srt)
    def parse_objs(s):
        d=s.d; s.objs=[]
        for nm,p in s.items('objs'):
            idx=i32(d,p+0x3C); node=i32(d,p+8)
            lo=u32(d,p+0xC); hi=u32(d,p+0x10)
            ids=[i16(d,p+0x48+2*k) for k in range(12)]
            dl=p+0x24+i32(d,p+0x2C); dlsize=u32(d,p+0x28)
            nto=i32(d,p+0x60); nodes=[]
            if nto:
                q=p+nto; n=u32(d,q); nodes=[u16(d,q+4+2*k) for k in range(n)]
            s.objs.append(dict(name=nm,index=idx,node=node,lo=lo,hi=hi,ids=ids,dl=dl,dlsize=dlsize,nodes=nodes))
        s.objs.sort(key=lambda o:o['index'])
    def decode_obj(s,ob):
        d=s.d; lo,hi=ob['lo'],ob['hi']
        attrs=[]  # (kind, type)
        if lo&1: attrs.append(('pnmtx',1))
        for t in range(8):
            if lo>>(1+t)&1: attrs.append(('tm%d'%t,1))
        for nm,sh in (('pos',9),('nrm',11),('c0',13),('c1',15)):
            ty=lo>>sh&3
            if ty: attrs.append((nm,ty))
        for t in range(8):
            ty=hi>>(2*t)&3
            if ty: attrs.append(('uv%d'%t,ty))
        p=ob['dl']; end=p+ob['dlsize']
        slots={}; tris=[]; verts=[]
        while p<end:
            c=d[p]
            if c==0: p+=1; continue
            if c in (0x20,0x28,0x30,0x38):
                idx=u16(d,p+1); addr=u16(d,p+3)&0xFFF
                if c==0x20: slots[addr//12]=idx
                p+=5; continue
            if c==0x08: p+=6; continue
            if c==0x10:
                n=u16(d,p+1)+1; p+=5+4*n; continue
            if c&0xF8 in (0x80,0x90,0x98,0xA0):
                prim=c&0xF8; n=u16(d,p+1); p+=3; vs=[]
                for k in range(n):
                    v={}
                    for nm,ty in attrs:
                        if ty==1:
                            if nm=='pnmtx' or nm.startswith('tm'): v[nm]=d[p]; p+=1
                            else: raise Exception('direct attr %s'%nm)
                        elif ty==2: v[nm]=d[p]; p+=1
                        else: v[nm]=u16(d,p); p+=2
                    if 'pnmtx' in v: v['node']=slots.get(v['pnmtx']//3)
                    else: v['node']=ob['node']
                    vs.append(len(verts)); verts.append(v)
                if prim==0x90:
                    for k in range(0,n-2,3): tris.append((vs[k],vs[k+1],vs[k+2]))
                elif prim==0x98:
                    for k in range(n-2):
                        tris.append((vs[k],vs[k+1],vs[k+2]) if k%2==0 else (vs[k+1],vs[k],vs[k+2]))
                elif prim==0xA0:
                    for k in range(1,n-1): tris.append((vs[0],vs[k],vs[k+1]))
                elif prim==0x80:
                    for k in range(0,n-3,4): tris+= [(vs[k],vs[k+1],vs[k+2]),(vs[k],vs[k+2],vs[k+3])]
                continue
            raise Exception('dl cmd %x at %x'%(c,p))
        return verts,tris
