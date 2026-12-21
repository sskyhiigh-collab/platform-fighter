# Star Fox Assault motion packs (root mot_pack_XX_2.mot / _4.mot; _2 and _4 hold the same motions, sampled every 2 or
# every 4 game frames). Layout as worked out (2026-12-10), big-endian. A file is motions back to back, each:
#   0x00 u8 step (2 / 4: game frames per sample), u8 ? (12 / 15 ...), u8 ns (slots = 2 per joint), u8 nt (animated tracks)
#   0x04 u16 length in game frames, u16 0, u32 this motion's size in bytes (header to the next header)
#   0x0E u16 header size (0x10 + 2 * ns): then
#   0x10 slot table: ns u16, slot 2j = joint j's translation, 2j + 1 its rotation; the value is the track index that
#        animates it, or 0xFFFF (constant: the base pose's value)
#   base pose: ns / 2 records of 6 s16: translation x, y, z, then rotation x, y, z (Euler, 0x8000 = 180 degrees).
#        Bones run along +x (most translations are (len, 0, 0)).
#   frames: nt * 3 s16 each (tracks in slot order: a translation or rotation triple, absolute values), up to the next header.
# Not in the file: the joint hierarchy. It is in the game code: sys/main.dol 0x22d6f0-0x22d8b8 is a run of byte tables,
# one per skeleton: parent per joint (0xFF = root), 0xFE ends a table, zero bytes pad between tables (`skeletons()`).
# Table 0 has 29 joints (mot_pack_00), table 9 has 25 (mot_pack_01). Which table is which pilot is not known yet.
# Rotation order: R = Rz * Ry * Rx (checked on pack 00 motion 0: feet down at y ~1500, head at y ~40500, tail behind).
# Unit: roughly 1/32768 m (head joint ~1.24 m); not checked against the models yet. In table 0, joint 24 hangs off
# joint 11 (the end of an arm): likely the hand's attach point.
import math, struct, sys

def u16(d, o): return struct.unpack_from('>H', d, o)[0]

def parse(d):
    out, o = [], 0
    while o + 0x10 <= len(d):
        step, b, ns, nt = d[o:o + 4]
        nf, size, hs = u16(d, o + 4), struct.unpack_from('>I', d, o + 8)[0], u16(d, o + 0x0E)
        if hs != 0x10 + 2 * ns or size < hs + 6 * ns or o + size > len(d):   # (padding after the last motion)
            if out: out[-1]['tail'] = len(d) - o
            break
        slots = struct.unpack_from('>%dH' % ns, d, o + 0x10)
        p = o + hs; nj = ns // 2
        base = [struct.unpack_from('>6h', d, p + 12 * j) for j in range(nj)]
        p += 12 * nj; fs = 6 * nt
        n = (o + size - p) // fs if nt else 0
        frames = [struct.unpack_from('>%dh' % (3 * nt), d, p + fs * k) for k in range(n)]
        out.append({'at': o, 'step': step, 'b': b, 'nf': nf, 'slots': slots, 'base': base, 'frames': frames, 'left': o + size - p - n * fs})
        o += size
    return out

def skeletons(dol, start=0x22d6f0, end=0x22d8b8):
    out, cur = [], []
    for b in dol[start:end]:
        if b == 0xFE: out.append(cur); cur = []
        elif b == 0 and not cur: continue   # (padding between tables)
        else: cur.append(-1 if b == 0xFF else b)
    return out

A = math.pi / 32768
def _mul(a, b): return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
def _rot(rx, ry, rz):   # Rz * Ry * Rx
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    X = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]]; Y = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]; Z = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]
    return _mul(_mul(Z, Y), X)

def pose(m, k=None):
    # one frame's local (t, r) per joint: the base pose with frame k's tracks laid over it (k None: the base pose)
    out = [list(r) for r in m['base']]
    if k is not None:
        f = m['frames'][k]
        for s, tr in enumerate(m['slots']):
            if tr != 0xFFFF: out[s // 2][3 * (s % 2):3 * (s % 2) + 3] = f[3 * tr:3 * tr + 3]
    return out

def world(local, parents):
    # joint positions (file units) by forward kinematics
    R, P = [None] * len(local), [None] * len(local)
    for j, (tx, ty, tz, rx, ry, rz) in enumerate(local):
        M = _rot(rx * A, ry * A, rz * A); p = parents[j]
        if p < 0: R[j], P[j] = M, [tx, ty, tz]
        else:
            Rp = R[p]; R[j] = _mul(Rp, M)
            P[j] = [P[p][i] + Rp[i][0] * tx + Rp[i][1] * ty + Rp[i][2] * tz for i in range(3)]
    return P, R

if __name__ == '__main__':
    d = open(sys.argv[1], 'rb').read(); ms = parse(d)
    print(len(ms), 'motions; ends at', hex(ms[-1]['at']), 'of', hex(len(d)))
    for i, m in enumerate(ms): print(i, hex(m['at']), 'step', m['step'], 'b', m['b'], 'game frames', m['nf'], 'left', m['left'], 'joints', len(m['base']), 'tracks', len([s for s in m['slots'] if s != 0xFFFF]), 'frames', len(m['frames']))
