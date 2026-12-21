# Brawl's sound archive (sound/smashbros_sound.brsar, RSAR) -> WAVs of its wave sounds (RWSD, DSP ADPCM).
#   py tools/brawl-rip/brsar.py <brsar> <out dir> <name filter regex> [strip regex]
# e.g. py tools/brawl-rip/brsar.py "<dump>/sound/smashbros_sound.brsar" sounds/primid "^snd_se_enemy_Prim" "snd_se_enemy_Prim_?"
# RSAR: SYMB (names), INFO (sounds, files, groups), FILE (the groups: each file's RWSD, then its wave data). A wave
# sound plays one note of its RWSD data entry; the note names a wave in the RWSD's WAVE block, whose samples sit in the
# group's wave data. The note's volume and the sound's volume are baked in; pitch is the note's (usually none).
import sys, os, re, struct, wave
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'melee-rip'))
B = None
u8 = lambda o: B[o]
u16 = lambda o: struct.unpack_from('>H', B, o)[0]
u32 = lambda o: struct.unpack_from('>I', B, o)[0]
def cstr(o): return B[o:B.index(b'\0', o)].decode()
def ref(o, base): return base + u32(o + 4)   # a data ref: flags (4), offset from base
def dsp(data, end, coef, start=0):
    out = []; h1 = h2 = 0; n = start
    while n < end:
        if n % 16 == 0:
            hdr = data[n // 2]; ps = hdr >> 4; sc = 1 << (hdr & 15); c1, c2 = coef[ps * 2], coef[ps * 2 + 1]; n += 2; continue
        nib = (data[n // 2] >> (0 if n & 1 else 4)) & 15
        if nib >= 8: nib -= 16
        s = (nib * sc * 2048 + c1 * h1 + c2 * h2 + 1024) >> 11
        s = max(-32768, min(32767, s)); out.append(s); h2, h1 = h1, s; n += 1
    return out

def main(path, out, pat, strip=''):
    global B
    B = open(path, 'rb').read()
    symb, info, fil = u32(0x10), u32(0x18), u32(0x20)
    S = symb + 8; strs = [cstr(S + u32(S + u32(S) + 4 + 4 * i)) for i in range(u32(S + u32(S)))]
    I = info + 8
    snd_tab, file_tab, grp_tab = ref(I, I), ref(I + 0x18, I), ref(I + 0x20, I)
    def table(t): return [ref(t + 4 + 8 * i, I) for i in range(u32(t))]
    sounds, files, groups = table(snd_tab), table(file_tab), table(grp_tab)
    def group(g):   # stringId, entryNum, extPath ref, offset, size, waveOffset, waveSize, item table ref
        return dict(off=u32(g + 0x10), wav=u32(g + 0x18), items=[(u32(it), u32(it + 4), u32(it + 0xC)) for it in table(ref(g + 0x20, I))])
    os.makedirs(out, exist_ok=True); rx = re.compile(pat); n = 0
    for so in sounds:
        name = strs[u32(so)]
        if not rx.search(name) or u8(so + 0x16) != 3: continue   # (type 3: a wave sound)
        fid = u32(so + 4); vol = u8(so + 0x14); wsi = ref(so + 0x18, I); sub = struct.unpack_from('>i', B, wsi)[0]
        fi = files[fid]; pos = table(ref(fi + 0x14, I))
        if not pos: print('no group for', name); continue
        gid, idx = u32(pos[0]), u32(pos[0] + 4); G = group(groups[gid])
        _, foff, fwav = next(t for t in G['items'] if t[0] == fid) if any(t[0] == fid for t in G['items']) else G['items'][idx]
        R = G['off'] + foff; W = G['wav'] + fwav
        assert B[R:R + 4] == b'RWSD', (name, B[R:R + 4])
        data, wblk = R + u32(R + 0x10), R + u32(R + 0x18)
        D = data + 8; ent = ref(D + 4 + 8 * sub, D)
        notes = ref(ent + 0x10, D); note = ref(notes + 4, D)   # the first note
        widx = struct.unpack_from('>i', B, note)[0]; nvol = u8(note + 0x0C)
        wi = wblk + u32(wblk + 0xC + 4 * widx)
        fmt, ch, rate = u8(wi), u8(wi + 2), (u8(wi + 3) << 16) | u16(wi + 4)
        end = u32(wi + 0xC); ctab = wi + u32(wi + 0x10); dloc = u32(wi + 0x14)
        assert fmt == 2, (name, fmt)
        pcm = []
        for c in range(ch):
            ci = wi + u32(ctab + 4 * c); dofs = u32(ci); ai = wi + u32(ci + 4)
            coef = struct.unpack_from('>16h', B, ai)
            pcm.append(dsp(B[W + dloc + dofs:W + dloc + dofs + end // 2 + 8], end, coef))
        g = 1;   # (raw: the sound's volume / 127 is printed, for the game's own gain)
        L = min(map(len, pcm)); fr = bytearray()
        for i in range(L):
            for c in pcm: fr += struct.pack('<h', max(-32768, min(32767, int(c[i] * g))))
        fn = os.path.join(out, (re.sub(strip, '', name) if strip else name) + '.wav')
        with wave.open(fn, 'wb') as w: w.setnchannels(ch); w.setsampwidth(2); w.setframerate(rate); w.writeframes(bytes(fr))
        n += 1; print(fn, ch, rate, '%.2fs' % (L / rate), 'vol', vol, nvol)
    print(n, 'sounds')

if __name__ == '__main__': main(*sys.argv[1:])
