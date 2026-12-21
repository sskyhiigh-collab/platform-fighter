# Minimal PowerPC disassembler for main.dol (common opcodes only; or rA,rS,rB prints as "or rS,rA,rB").
# Usage: py ppc.py <main.dol> <hex address> <count>
import struct,sys
def load(path):
    global d, secs
    d=open(path,'rb').read()
    offs=struct.unpack_from('>18I',d,0); addrs=struct.unpack_from('>18I',d,0x48); sizes=struct.unpack_from('>18I',d,0x90)
    secs=[(o,a,s) for o,a,s in zip(offs,addrs,sizes) if s]
def fo(v):
    for o,a,s in secs:
        if a<=v<a+s: return o+v-a
def sx(v,b): return v-(1<<b) if v&(1<<(b-1)) else v
def dis(w,pc):
    op=w>>26; D=(w>>21)&31; A=(w>>16)&31; B=(w>>11)&31; imm=w&0xffff; si=sx(imm,16)
    if op==14: return 'li r%d,%d'%(D,si) if A==0 else 'addi r%d,r%d,%d'%(D,A,si)
    if op==15: return 'lis r%d,0x%x'%(D,imm) if A==0 else 'addis r%d,r%d,0x%x'%(D,A,imm)
    if op==24: return 'ori r%d,r%d,0x%x'%(A,D,imm)
    if op==11: return 'cmpwi cr%d,r%d,%d'%(D>>2,A,si)
    if op==10: return 'cmplwi cr%d,r%d,%d'%(D>>2,A,imm)
    if op==18:
        li=sx(w&0x3fffffc,26); t=(li if w&2 else pc+li)&0xffffffff
        return ('bl ' if w&1 else 'b ')+hex(t)
    if op==16:
        bd=sx(w&0xfffc,16); t=pc+bd
        cond={12:'t',4:'f',20:'always'}.get(D,str(D)); bit=['lt','gt','eq','so'][A&3]+'%d'%(A>>2)
        return 'bc%s %s %s%s'%(cond,bit,hex(t&0xffffffff),' (l)' if w&1 else '')
    names={32:'lwz',33:'lwzu',34:'lbz',36:'stw',37:'stwu',38:'stb',40:'lhz',42:'lha',44:'sth',48:'lfs',50:'lfd',52:'stfs',54:'stfd',46:'lmw',47:'stmw'}
    if op in names: return '%s r%d,%d(r%d)'%(names[op],D,si,A)
    if op==21: return 'rlwinm r%d,r%d,%d,%d,%d'%(A,D,B,(w>>6)&31,(w>>1)&31)
    if op==19:
        x=(w>>1)&1023
        return {16:'bclr(blr) BO=%d'%D,528:'bcctr BO=%d'%D}.get(x,'op19 x%d'%x)
    if op==31:
        x=(w>>1)&1023
        n={444:'or',266:'add',40:'subf',0:'cmpw',32:'cmplw',339:'mfspr',467:'mtspr',23:'lwzx',151:'stwx',279:'lhzx',343:'lhax',87:'lbzx',24:'slw',536:'srw',824:'srawi',28:'and',235:'mullw',491:'divw'}.get(x,'x%d'%x)
        return '%s r%d,r%d,r%d'%(n,D,A,B)
    return 'op%d %08x'%(op,w)
if __name__ == '__main__':
    load(sys.argv[1]); a=int(sys.argv[2],16); n=int(sys.argv[3])
    for i in range(n):
        pc=a+4*i; w=struct.unpack_from('>I',d,fo(pc))[0]
        print(hex(pc),'%08x'%w,dis(w,pc))
