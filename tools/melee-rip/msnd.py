# Rip a fighter's Melee sounds: its voice set (ftData +0x4C) and the sounds its moves' subaction scripts play, by frame.
#   MC=<code> py msnd.py <id> [extra sound ids]  -> sounds/<id>/melee/<sound id>.wav, and tools/melee-rip/out/<id>-sounds.json
# Sound ids go through audio/smash2.sem (command streams; decomp sysdolphin/baselib/axdriver.c) to a sample in the
# fighter's .ssm bank (DSP ADPCM). The stream's pitch (cents) and volume are baked into the WAV.
import sys, os, re, json, struct, wave
from mlib import *
import ftcmd
ID = sys.argv[1]; GAME = r'C:/Users/shaya/Documents/apollo/feebling game'
AUD = F + 'audio/'
SSM_FILES = ["main", "pokemon", "nr_title", "nr_select", "nr_1p", "nr_vs", "captain", "clink", "dk", "drmario", "falco", "fox",
  "gkoopa", "ice", "kirby", "koopa", "link", "luigi", "mario", "mars", "mewtwo", "ness", "peach", "pichu", "pikachu", "purin",
  "samus", "zs", "yoshi", "gw", "ganon", "emblem", "mhands", "kirbytm", "castle", "corneria", "greatbay", "kongo", "mutecity",
  "onett", "zebes", "garden", "klaid", "greens", "venom", "bigblue", "fourside", "pupupu", "pstadium", "1padv", "ending",
  "nr_name", "1pend", "last", "end"]   # lbaudio_ax.c ssm_files
BANK = {'Fx': 'fox', 'Ca': 'captain', 'Dk': 'dk', 'Lk': 'link', 'Ss': 'samus', 'Pr': 'purin', 'Lg': 'luigi', 'Ms': 'mars', 'Fc': 'falco', 'Sk': 'zs', 'Pk': 'pikachu', 'Mr': 'mario', 'Gn': 'ganon', 'Ns': 'ness', 'Pe': 'peach', 'Snk': 'snake_001', 'Lm': 'littlemac', 'Ik': 'ike', 'Gkp': 'gkoopa'}[CODE]

# The US disc's own sound set (audio/us/: its smash2.sem and the banks that differ by region) for fighters whose voice
# differs: Jigglypuff says "Jigglypuff" there, "Purin" in the root set. The US command table numbers the samples to match
# its banks (us/purin.ssm starts at 1027, the root one at 1036), so the two are never mixed; banks with no US copy stay
US = CODE in {'Pr'}
# m-ex fighters (the user's REX ports): their banks are in the US set (audio/us/<bank>.ssm, smash2.sem rows 107 / 111 /
# 113), and their scripts play m-ex's bank-relative ids: 5000 + n is the fighter bank's sound n (bank x 10000 + n)
MEXB = {'Lm': (107, 'littlemac'), 'Snk': (111, 'snake_001'), 'Ik': (113, 'ike')}
if CODE in MEXB: US = True; SSM_FILES.append(MEXB[CODE][1])
mexid = lambda sid: MEXB[CODE][0] * 10000 + sid - 5000 if CODE in MEXB and 5000 <= sid < 10000 else sid
# --- smash2.sem: per sound bank, where its sounds' command streams start
SEM = open(AUD + ('us/' if US else '') + 'smash2.sem', 'rb').read()
def _arr(o):
    n = struct.unpack_from('>i', SEM, o)[0]; return list(struct.unpack_from('>%dI' % n, SEM, o + 4)), o + 4 + 4 * n
_, o = _arr(0); _, o = _arr(o); BANK_START, o = _arr(o); STREAMS, o = _arr(o)
def stream(sid):
    """the sample(s) a sound id plays: [(fid, cents, vol 0-255)]"""
    b, m = divmod(sid, 10000); i = BANK_START[b] + m
    p = STREAMS[i]; out = []; cents = 0; vol = 255
    for _ in range(64):
        w = struct.unpack_from('>I', SEM, p)[0]; t = w >> 24; v = w & 0xFFFFFF
        if t == 1: out.append([v & 0xFFFF, cents, vol])
        elif t == 6: vol = v & 0xFF
        elif t == 12: cents = struct.unpack('>h', struct.pack('>H', v & 0xFFFF))[0]
        elif t in (14, 15): break
        if out and t in (6, 12): out[-1][1:] = [cents, vol]
        p += 4
    return out

def bank(name): return AUD + ('us/' if US and os.path.exists(AUD + 'us/' + name + '.ssm') else '') + name + '.ssm'
# --- .ssm banks: DSP ADPCM samples, numbered from the bank's start index
SSM = {}
def ssm(name):
    if name in SSM: return SSM[name]
    d = open(bank(name), 'rb').read(); hl, dl, n, start = struct.unpack_from('>4I', d, 0)
    p = 16; snds = []
    for _ in range(n):
        ch, rate = struct.unpack_from('>II', d, p); p += 8; chans = []
        for _ in range(ch):
            loop, fmt, ls, end, cur = struct.unpack_from('>HHIII', d, p); coef = struct.unpack_from('>16h', d, p + 16)
            chans.append((end, cur, coef)); p += 0x40
        snds.append((rate, chans))
    SSM[name] = (start, snds, d[16 + hl:]); return SSM[name]
def dsp(data, end, cur, coef):
    out = []; h1 = h2 = 0; p = cur & ~15; n = p   # nibble addresses; a frame is 16 nibbles (header byte + 14 samples)
    while n < end:
        if n % 16 == 0:
            hdr = data[n // 2]; ps = hdr >> 4; sc = 1 << (hdr & 15); c1, c2 = coef[ps * 2], coef[ps * 2 + 1]; n += 2; continue
        nib = (data[n // 2] >> (0 if n & 1 else 4)) & 15
        if nib >= 8: nib -= 16
        s = (nib * sc * 2048 + c1 * h1 + c2 * h2 + 1024) >> 11
        s = max(-32768, min(32767, s)); out.append(s); h2, h1 = h1, s; n += 1
    return out
def render(sid, path):
    st = stream(mexid(sid))
    if not st: return False
    fid, cents, vol = st[0]
    for nm in SSM_FILES:   # the bank holding this sample
        start, snds, data = ssm(nm) if os.path.exists(bank(nm)) else (0, [], b'')
        if start <= fid < start + len(snds): break
    else: return False
    rate, chans = snds[fid - start]
    pcm = [dsp(data, *c) for c in chans]; L = min(map(len, pcm)); g = vol / 255
    rate = int(round(rate * 2 ** (cents / 1200)))
    frames = bytearray()
    for i in range(L):
        for c in pcm: frames += struct.pack('<h', int(c[i] * g))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with wave.open(path, 'wb') as w: w.setnchannels(len(chans)); w.setsampwidth(2); w.setframerate(rate); w.writeframes(bytes(frames))
    return True

# --- ftData +0x4C: the voice set
def arr(p):
    if p is None: return []
    n = struct.unpack_from('>i', PL.data, p)[0]; q = PL.ptr(p + 4)
    return list(struct.unpack_from('>%di' % n, PL.data, q)) if q is not None and n > 0 else []
S = PL.ptr(FT + 0x4C); w = lambda o: struct.unpack_from('>i', PL.data, S + o)[0]
VOICE = {'smash': arr(PL.ptr(S)), 'die': [w(4), w(8)], 'star': [w(0xC)], 'jump': [w(0x10)], 'djump': [w(0x14)], 'teeter': [w(0x18)],
  'damage': arr(PL.ptr(S + 0x1C)), 'damageFly': arr(PL.ptr(S + 0x20)), 'tech': [w(0x24)], 'ledge': [w(0x28)], 'x2C': [w(0x2C)], 'x30': [w(0x30)], 'x34': [w(0x34)]}

# --- the moves' scripts: (frame, [sound ids], behavior); a smash voice is 'smash'
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mrip.py'), encoding='utf-8').read()
exec(src[src.index('ACT = {'):src.index('def src_of')])
SPEC = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mspec.json')))[ID]
MOVES.update(SPEC.get('clips', {}))
NAME2K = {}
for k, nm, a_, s_ in ACTIONS:
    if nm: NAME2K.setdefault(short(nm), k)
def idx_of(s):
    for x in (s if isinstance(s, list) else [s]):
        if isinstance(x, int): return x
        if x in NAME2K: return NAME2K[x]
def script_sounds(k):
    t = PL.ptr(FT + 0xC); sc = PL.ptr(t + 0x18 * k + 0xC)
    if sc is None: return []
    st = {'f': 1, 'out': []}
    def run(off, depth=0):
        cmds = ftcmd.decode_script(PL.data, off, PL); i = 0; loop = None
        while i < len(cmds):
            p, code, name, prm = cmds[i]
            if st['f'] > 300: return
            if name == 'AsyncTimer': st['f'] = max(st['f'], prm['value'])
            elif name == 'SyncTimer': st['f'] += prm['value']
            elif name == 'SetLoop': loop = [i, prm['value']]
            elif name == 'ExecLoop' and loop:
                loop[1] -= 1
                if loop[1] > 0: i = loop[0]
            elif name in ('Subroutine', 'Goto') and prm.get('target') is not None and depth < 4:
                run(prm['target'], depth + 1)
                if name == 'Goto': return
            elif name in ('Return', 'End'): return
            elif code == 17: st['out'].append([st['f'], [prm['SFX ID']], prm['Behavior']])
            elif code == 18: st['out'].append([st['f'], 'smash', 0])
            elif code == 38:
                n = max(1, prm['Unknown1'] & 63); st['out'].append([st['f'], [prm['SFX ID %d' % (j + 1)] for j in range(min(6, n))], (prm['Unknown1'] >> 6) & 15])
            i += 1
    run(sc); return st['out']
# the game's move names -> frame data names (fromFD calls in the character file) -> Melee actions
cj = open(os.path.join(GAME, 'src', 'characters', ID + '.js'), encoding='utf-8').read()
GAMEMV = dict(re.findall(r"(\w+): fromFD\('(\w+)'", cj))
ALL = dict(LOCO); ALL.update(MOVES)
moves = {}
for gm, fd in GAMEMV.items():
    k = idx_of(ALL.get(fd)) if fd in ALL else None
    if k is None: continue
    ev = script_sounds(k)
    if ev: moves[gm] = ev
ids = set(x for v in VOICE.values() for x in v if x > 0) | set(int(x) for x in sys.argv[2:])   # extra ids played from C code (decomp)
for ev in moves.values():
    for f, s, b in ev:
        if s != 'smash': ids.update(x for x in s if x > 0)
outdir = os.path.join(GAME, 'sounds', ID, 'melee'); ok = set()
for sid in sorted(ids):
    if render(sid, os.path.join(outdir, '%d.wav' % sid)): ok.add(sid)
res = {'voice': VOICE, 'moves': moves, 'missing': sorted(ids - ok)}
os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out'), exist_ok=True)
json.dump(res, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', ID + '-sounds.json'), 'w'), indent=0)
print(ID, 'sounds', len(ok), 'missing', res['missing'], 'moves', len(moves))
