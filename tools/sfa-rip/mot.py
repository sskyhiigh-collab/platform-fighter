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
# Not in the file: the joint hierarchy (parents), the Euler order and the translation unit. The pilot models are
# probably nud_pack_XX.pac with the same XX (rigid NUDC parts).
import struct, sys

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

if __name__ == '__main__':
    d = open(sys.argv[1], 'rb').read(); ms = parse(d)
    print(len(ms), 'motions; ends at', hex(ms[-1]['at']), 'of', hex(len(d)))
    for i, m in enumerate(ms): print(i, hex(m['at']), 'step', m['step'], 'b', m['b'], 'game frames', m['nf'], 'left', m['left'], 'joints', len(m['base']), 'tracks', len([s for s in m['slots'] if s != 0xFFFF]), 'frames', len(m['frames']))
