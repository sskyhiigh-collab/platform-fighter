# Melee's fighter colour animations (PlCo.dat ftLoadCommonData +0x18: 0x7B entries { script, u8 priority, u8 slot flag }),
# as lb_013B.c / ftcolanimlist.c run them, written to models/effects/colanims.json:
#   { entries: [[priority, flag, op index] per id], ops: [[opcode, args...]] } with jumps as op indices.
# Ops (opcode = the word's top 6 bits): 0 end, 1 wait += n, 2 wait = n (async), 3 set loop n, 4 exec loop,
# 5 subroutine i, 6 return, 7 goto i, 8 wait forever, 9 (bg flash: none), 10 stop (the anim is over),
# 11 wait += n, 12 colour and light off, 13 light [enable, x, yz, r, g, b, a], 14 light colour [r, g, b, a],
# 15 light blend [frames, r, g, b, a], 16 light angles [x, yz], 17 light off, 18 colour [r, g, b, a],
# 19 colour blend [frames, r, g, b, a], 20 colour off; 21-23 fighter commands (21: Graphic Effect [id, bone, x, y, z])
import sys, os, struct, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mlib import *
import ftcmd
GAME = r'C:/Users/shaya/Documents/apollo/feebling game'
co = Archive(open(MPL + 'PlCo.dat', 'rb').read())
tab = co.ptr(co.root['ftLoadCommonData'] + 0x18)
u32 = lambda p: struct.unpack_from('>I', co.data, p)[0]
sbits = lambda v, n: v - (1 << n) if v >= 1 << (n - 1) else v
FT_CODE = {21: 10, 22: 17, 23: 57}   # ft_800BFF34: colanim op -> ftaction command (its length)
ops, at = [], {}
def size(op):
    if op in (5, 7): return 2
    if op < 10: return 1
    if op in (13, 14, 15, 18, 19): return 2
    if op in FT_CODE: return ftcmd.LEN[FT_CODE[op]]
    return 1
def walk(p):
    todo = [p]
    while todo:
        q = todo.pop()
        while q not in at:
            w = u32(q); op = w >> 26; at[q] = len(ops); a = [op]
            if op in (1, 2, 3, 11): a.append(w & 0x3FFFFFF)
            elif op in (5, 7): a.append(co.ptr(q + 4)); todo.append(a[1])
            elif op == 13: a += [(w >> 25) & 1, sbits((w >> 12) & 0xFFF, 12), sbits(w & 0xFFF, 12)] + list(co.data[q + 4:q + 8])
            elif op in (14, 18): a += list(co.data[q + 4:q + 8])
            elif op in (15, 19): a += [w & 0x3FFFFFF] + list(co.data[q + 4:q + 8])
            elif op == 16: a += [sbits((w >> 13) & 0x1FFF, 13), sbits(w & 0x1FFF, 13)]
            elif op == 22:   # ftAction_80071B50 (Sound Effect): [behavior, sfx id, volume, pan]
                prm = ftcmd.decode_params(17, list(struct.unpack_from('>%dI' % ftcmd.LEN[17], co.data, q)))
                a += [prm['Behavior'], prm['SFX ID'], prm['Volume'], prm['Panning']]
            elif op == 21:
                prm = ftcmd.decode_params(10, list(struct.unpack_from('>5I', co.data, q)))
                a += [prm['GFX ID'], prm['Bone ID'], prm['X'], prm['Y'], prm['Z']]
            ops.append(a)
            if op in (0, 6, 7, 10): break
            q += 4 * size(op)
entries = []
for i in range(0x7B):
    p = co.ptr(tab + 8 * i); pri, fl = co.data[tab + 8 * i + 4], co.data[tab + 8 * i + 5]
    if p is None: entries.append([pri, fl, -1]); continue
    walk(p); entries.append([pri, fl, at[p]])
for a in ops:   # addresses -> op indices
    if a[0] in (5, 7): a[1] = at[a[1]]
out = os.path.join(GAME, 'models', 'effects', 'colanims.json')
json.dump({'entries': entries, 'ops': ops}, open(out, 'w'), separators=(',', ':'))
print('colour animations', len(entries), 'ops', len(ops), '->', out)
