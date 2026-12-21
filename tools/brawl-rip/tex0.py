import numpy as np, struct
from brres import u16,u32,i32
def rgb565(v):
    r=(v>>11&31)*255//31; g=(v>>5&63)*255//63; b=(v&31)*255//31
    return r,g,b
def rgb5a3(v):
    if v&0x8000: r,g,b=(v>>10&31)*255//31,(v>>5&31)*255//31,(v&31)*255//31; a=255
    else: a=(v>>12&7)*255//7; r,g,b=(v>>8&15)*17,(v>>4&15)*17,(v&15)*17
    return r,g,b,a
def tiles(w,h,bw,bh):
    for ty in range(0,h,bh):
        for tx in range(0,w,bw): yield tx,ty
def palette(d,o):   # a PLT0: its colours as RGBA
    dp=o+i32(d,o+0x10); fmt=u32(d,o+0x18); n=u16(d,o+0x1C)
    out=[]
    for i in range(n):
        v=u16(d,dp+2*i)
        out.append((v&255,v&255,v&255,v>>8) if fmt==0 else rgb565(v)+(255,) if fmt==1 else rgb5a3(v))
    return out
def decode(d,o,pal=None):   # pal: palette() of the texture's PLT0 (CI4 / CI8)
    w,h,fmt=u16(d,o+0x1C),u16(d,o+0x1E),u32(d,o+0x20); p=o+i32(d,o+0x10)
    W=(w+7)//8*8; H=(h+7)//8*8
    img=np.zeros((H+8,W+8,4),np.uint8)
    if fmt==14:
        for ty in range(0,h,8):
            for tx in range(0,w,8):
                for sub in range(4):
                    sx=tx+(sub&1)*4; sy=ty+(sub>>1)*4
                    c0,c1=struct.unpack_from('>HH',d,p); bits=u32(d,p+4); p+=8
                    a=rgb565(c0)+(255,); b=rgb565(c1)+(255,)
                    if c0>c1: pal=[a,b,tuple((2*x+y)//3 for x,y in zip(a,b)),tuple((x+2*y)//3 for x,y in zip(a,b))]
                    else: pal=[a,b,tuple((x+y)//2 for x,y in zip(a,b)),(0,0,0,0)]
                    for i in range(16):
                        img[sy+i//4,sx+i%4]=pal[bits>>(30-2*i)&3]
    elif fmt in (4,5):
        for ty in range(0,h,4):
            for tx in range(0,w,4):
                for i in range(16):
                    v=u16(d,p); p+=2
                    img[ty+i//4,tx+i%4]=(rgb565(v)+(255,)) if fmt==4 else rgb5a3(v)
    elif fmt==6:
        for ty in range(0,h,4):
            for tx in range(0,w,4):
                ar=d[p:p+32]; gb=d[p+32:p+64]; p+=64
                for i in range(16):
                    img[ty+i//4,tx+i%4]=(ar[2*i+1],gb[2*i],gb[2*i+1],ar[2*i])
    elif fmt==1:  # I8
        for ty in range(0,h,4):
            for tx in range(0,w,8):
                for i in range(32):
                    v=d[p]; p+=1; img[ty+i//8,tx+i%8]=(v,v,v,255)
    elif fmt==0:  # I4
        for ty in range(0,h,8):
            for tx in range(0,w,8):
                for i in range(64):
                    v=(d[p+i//2]>>(4*(1-i%2))&15)*17; img[ty+i//8,tx+i%8]=(v,v,v,255)
                p+=32
    elif fmt==3:  # IA8
        for ty in range(0,h,4):
            for tx in range(0,w,4):
                for i in range(16):
                    a,v=d[p],d[p+1]; p+=2; img[ty+i//4,tx+i%4]=(v,v,v,a)
    elif fmt==2:  # IA4
        for ty in range(0,h,4):
            for tx in range(0,w,8):
                for i in range(32):
                    b=d[p]; p+=1; v=(b&15)*17; img[ty+i//8,tx+i%8]=(v,v,v,(b>>4)*17)
    elif fmt==9:  # CI8
        for ty in range(0,h,4):
            for tx in range(0,w,8):
                for i in range(32):
                    img[ty+i//8,tx+i%8]=pal[d[p]]; p+=1
    elif fmt==8:  # CI4
        for ty in range(0,h,8):
            for tx in range(0,w,8):
                for i in range(64):
                    img[ty+i//8,tx+i%8]=pal[d[p+i//2]>>(4*(1-i%2))&15]
                p+=32
    else: raise Exception('fmt %d'%fmt)
    return img[:h,:w]
