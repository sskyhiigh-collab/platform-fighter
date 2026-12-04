# Melee's text font, as a TrueType font for the game's HUD and menus: py mfont.py  (from tools/melee-rip)
# The glyphs are in main.dol's data section 12 (file offset 0x3b6840): 32x32 I4 tiles, 512 bytes each, from GLYPH0 on
# (0-9 at 666, A-Z 676, a-z 702, then kana, then punctuation 893-929, then kanji). Each tile is upsampled 4x
# (bilinear), cut at half intensity, its pixel edges traced into outlines and simplified, and written as a TrueType
# font (css/fonts/melee.ttf) with each glyph's advance its ink width plus a margin. Latin, digits and punctuation only.
import struct, os
import numpy as np
from PIL import Image

DOL = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/sys/main.dol'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'css', 'fonts', 'melee.ttf')
BASE = 0x3b6840 + 256                       # the first tile (the data section's start is half a tile off the sheet)
UP = 4                                      # upsampling before tracing
UPM = 1024; U = UPM // (32 * UP)            # font units per upsampled pixel (a tile is one em)
MAP = {}
for i, c in enumerate('0123456789'): MAP[c] = 666 + i
for i in range(26): MAP[chr(65 + i)] = 676 + i; MAP[chr(97 + i)] = 702 + i
for c, g in zip([',', '.', ':', ';', '?', '!', '^', '_', '—', '/', '~', '|', "'", '"', '(', ')', '[', ']', '{', '}', '+', '-', '×', '=', '<', '>', '¥', '$', '%', '#', '&', '*', '@'],
                [896, 897, 899, 900, 901, 902, 903, 904, 905, 906, 907, 908, 909, 910, 911, 912, 913, 914, 915, 916, 917, 918, 919, 920, 921, 922, 923, 924, 925, 926, 927, 928, 929]):
    MAP[c] = g
ALIAS = {'’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '·': '.', '✖': '×', '…': '.'}

d = open(DOL, 'rb').read()
def tile(k):
    raw = np.frombuffer(d[BASE + k * 512:BASE + k * 512 + 512], np.uint8)
    v = np.stack([raw >> 4, raw & 15], 1).reshape(-1) * 17
    return v.reshape(4, 4, 8, 8).transpose(0, 2, 1, 3).reshape(32, 32).astype(np.uint8)

# ---- tracing: the pixel edges between ink and not, ink on the right in image space (y down), then simplified ----
def trace(b):
    H, W = b.shape; p = np.pad(b, 1); E = {}
    ys, xs = np.nonzero(b)
    for y, x in zip(ys, xs):
        Y, X = y + 1, x + 1
        if not p[Y - 1, X]: E.setdefault((x, y), []).append((x + 1, y))
        if not p[Y, X + 1]: E.setdefault((x + 1, y), []).append((x + 1, y + 1))
        if not p[Y + 1, X]: E.setdefault((x + 1, y + 1), []).append((x, y + 1))
        if not p[Y, X - 1]: E.setdefault((x, y + 1), []).append((x, y))
    loops = []
    while E:
        s = next(iter(E)); pts = [s]; cur = s
        while True:
            nx = E[cur].pop()
            if not E[cur]: del E[cur]
            if nx == s: break
            pts.append(nx); cur = nx
        loops.append(pts)
    return loops
def dp(pts, eps):
    if len(pts) < 3: return pts
    a, b = np.array(pts[0], float), np.array(pts[-1], float); ab = b - a; L = np.hypot(*ab)
    P = np.array(pts, float)
    dist = np.abs(ab[0] * (P[:, 1] - a[1]) - ab[1] * (P[:, 0] - a[0])) / L if L > 0 else np.hypot(*(P - a).T)
    i = int(dist.argmax())
    if dist[i] > eps: return dp(pts[:i + 1], eps)[:-1] + dp(pts[i:], eps)
    return [pts[0], pts[-1]]
def simplify(loop, eps=0.9):
    # split the closed loop at its two farthest-apart points and simplify each half
    P = np.array(loop); i = 0; j = int(np.hypot(*(P - P[0]).T).argmax())
    if j == 0 or len(loop) < 8: return loop
    out = dp(loop[i:j + 1], eps)[:-1] + dp(loop[j:] + [loop[0]], eps)[:-1]
    return out if len(out) >= 3 else loop

glyphs = {}
for c, k in MAP.items():
    im = Image.fromarray(tile(k)).resize((32 * UP, 32 * UP), Image.BILINEAR)
    b = np.array(im) >= 128
    if c == '-':   # Melee has no hyphen, only the minus sign: its middle 45%
        cols = np.nonzero(b.any(0))[0]; w = cols[-1] + 1 - cols[0]; keep0 = cols[0] + int(w * 0.275); keep1 = cols[-1] + 1 - int(w * 0.275)
        b[:, :keep0] = False; b[:, keep1:] = False
    glyphs[c] = (b, [simplify(l) for l in trace(b) if len(l) >= 8], 0)
# Accented letters Melee's font lacks (é, as in Pokémon): its own e / E with an acute drawn in the font's stroke weight,
# above the letter (rows added on top for the capital, whose top is the tile's)
from PIL import ImageDraw
STEM = int(np.ptp(np.nonzero(glyphs['l'][0].any(0))[0])) + 1
def acute(src):
    b0 = glyphs[src][0]; r = np.nonzero(b0.any(1))[0]; cs = np.nonzero(b0.any(0))[0]; top = r[0]
    pad = max(0, int(STEM * 2.6) - top + 4)
    b = np.zeros((b0.shape[0] + pad, b0.shape[1]), bool); b[pad:] = b0
    cx = (cs[0] + cs[-1]) / 2 + STEM * 0.35; y1 = top + pad - STEM * 0.45; y0 = y1 - STEM * 2.1
    im = Image.new('L', (b.shape[1], b.shape[0]), 0); dr = ImageDraw.Draw(im)
    dr.polygon([(cx - STEM * 0.9, y1), (cx - STEM * 0.05, y1), (cx + STEM * 1.25, y0), (cx + STEM * 0.15, y0)], fill=255)
    b |= np.array(im) >= 128
    return b, pad
for c, src in (('é', 'e'), ('É', 'E')):
    b, pad = acute(src); glyphs[c] = (b, [simplify(l) for l in trace(b) if len(l) >= 8], pad); MAP[c] = None

# metrics: the baseline under 'H', the descent under 'g'
def inkrows(b): r = np.nonzero(b.any(1))[0]; return r[0], r[-1] + 1
_, base = inkrows(glyphs['H'][0]); _, gbot = inkrows(glyphs['g'][0]); top, _ = inkrows(glyphs['H'][0])
ASC = (base) * U; DESC = (32 * UP - base) * U   # the tile's top and bottom, above and below the baseline
CAP = (base - top) * U
MARGIN = int(1.6 * UP * U)                    # each side of the ink

def tt_glyph(c):
    b, loops, pad = glyphs[c]
    cols = np.nonzero(b.any(0))[0]; x0 = cols[0]; w = (cols[-1] + 1 - x0) * U
    adv = w + 2 * MARGIN; lsb = MARGIN
    if c in DIGITS: adv = DIGIT_W + 2 * MARGIN; lsb = MARGIN + (DIGIT_W - w) // 2   # digits all one width (counters don't jitter), centred
    conts = []
    for l in loops:
        pts = [((x - x0) * U + lsb, (base + pad - y) * U) for x, y in l]   # y up
        pts.reverse()                                                  # clockwise outer contours, y up
        conts.append(pts)
    return adv, conts

DIGITS = '0123456789'
DIGIT_W = max((lambda cs: (cs[-1] + 1 - cs[0]) * U)(np.nonzero(glyphs[c][0].any(0))[0]) for c in DIGITS)
order = ['.notdef', 'space'] + sorted(MAP, key=lambda c: ord(c))
cps = {'space': 0x20}; cps.update({c: ord(c) for c in MAP})
gl, adv = [], []
for n in order:
    if n == '.notdef': gl.append(b''); adv.append(512); continue
    if n == 'space': gl.append(b''); adv.append(int(9 * UP * U)); continue
    a, conts = tt_glyph(n); adv.append(a)
    flat = [p for c in conts for p in c]
    xs = [p[0] for p in flat]; ys = [p[1] for p in flat]
    g = struct.pack('>hhhhh', len(conts), min(xs), min(ys), max(xs), max(ys))
    e = 0; ends = []
    for c in conts: e += len(c); ends.append(e - 1)
    g += struct.pack('>%dH' % len(ends), *ends) + struct.pack('>H', 0) + bytes([1] * len(flat))   # all on-curve, long coords
    px = py = 0
    for x, y in flat: g += struct.pack('>h', x - px); px = x
    for x, y in flat: g += struct.pack('>h', y - py); py = y
    if len(g) % 2: g += b'\0'
    gl.append(g)
# alias characters share their target's glyph
for a, t in ALIAS.items(): cps[a] = None
gid = {n: i for i, n in enumerate(order)}
cmap_pairs = sorted([(0x20, gid['space'])] + [(ord(c), gid[c]) for c in MAP] + [(ord(a), gid[t]) for a, t in ALIAS.items()])

def cmap4(pairs):
    segs = [(cp, cp, g) for cp, g in pairs] + [(0xFFFF, 0xFFFF, 0)]
    n = len(segs); sr = 2 * 2 ** int(np.log2(n)); es = int(np.log2(sr // 2))
    ends = b''.join(struct.pack('>H', s[1]) for s in segs); starts = b''.join(struct.pack('>H', s[0]) for s in segs)
    deltas = b''.join(struct.pack('>h', ((s[2] - s[0]) + 0x8000) % 0x10000 - 0x8000 if s[0] != 0xFFFF else 1) for s in segs)
    ro = b'\0\0' * n
    body = struct.pack('>HHHH', 2 * n, sr, es, 2 * n - sr) + ends + b'\0\0' + starts + deltas + ro
    sub = struct.pack('>HHH', 4, 6 + len(body), 0) + body
    return struct.pack('>HH', 0, 1) + struct.pack('>HHI', 3, 1, 12) + sub

def name_tbl():
    recs = [(1, 'Melee'), (2, 'Regular'), (3, 'Melee Regular'), (4, 'Melee'), (5, 'Version 1.0'), (6, 'Melee-Regular')]
    data = b''; rr = b''
    for nid, s in recs:
        e = s.encode('utf-16-be'); rr += struct.pack('>HHHHHH', 3, 1, 0x409, nid, len(e), len(data)); data += e
    return struct.pack('>HHH', 0, len(recs), 6 + 12 * len(recs)) + rr + data

N = len(order)
loca = [0]
for g in gl: loca.append(loca[-1] + len(g))
glyf = b''.join(gl)
mx = max(adv)
MAXP = max([struct.unpack_from('>H', g, 10 + 2 * (struct.unpack_from('>h', g, 0)[0] - 1))[0] + 1 for g in gl if g] + [1])
MAXC = max([struct.unpack_from('>h', g, 0)[0] for g in gl if g] + [1])
T = {}
T['cmap'] = cmap4(cmap_pairs)
T['glyf'] = glyf
T['loca'] = struct.pack('>%dI' % len(loca), *loca)
T['hmtx'] = b''.join(struct.pack('>Hh', a, MARGIN if i > 1 else 0) for i, a in enumerate(adv))
T['hhea'] = struct.pack('>IhhhH' + 'h' * 11 + 'H', 0x00010000, ASC, -DESC, 0, mx, 0, 0, mx, 1, 0, 0, 0, 0, 0, 0, 0, N)
T['maxp'] = struct.pack('>I' + 'H' * 14, 0x00010000, N, MAXP, MAXC, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)
T['head'] = struct.pack('>IIIIHHqqhhhhHHhhh', 0x00010000, 0x00010000, 0, 0x5F0F3CF5, 0x000B, UPM, 0, 0, 0, -DESC, mx, ASC, 0, 8, 2, 1, 0)
T['post'] = struct.pack('>IIhhIIIII', 0x00030000, 0, -100, 50, 0, 0, 0, 0, 0)
T['name'] = name_tbl()
T['OS/2'] = struct.pack('>HhHHH' + 'h' * 8 + 'hh' + 'h' + '10s' + 'IIII' + '4s' + 'HHH' + 'hhh' + 'HH' + 'II' + 'hh' + 'HHH',
                        4, int(np.mean(adv)), 700, 5, 0, 650, 700, 0, 140, 650, 700, 0, 480, 50, 300, 0,
                        bytes(10), 1, 0, 0, 0, b'NONE', 0x40, 0x20, min(0xFFFF, cmap_pairs[-1][0]), ASC, -DESC, 0, ASC, DESC, 1, 0, CAP * 7 // 10, CAP, 0, 0x20, 0)
assert len(T['OS/2']) == 96
def csum(b): b = b + b'\0' * (-len(b) % 4); return sum(struct.unpack('>%dI' % (len(b) // 4), b)) & 0xFFFFFFFF
tags = sorted(T); n = len(tags); sr = 16 * 2 ** int(np.log2(n))
hdr = struct.pack('>IHHHH', 0x00010000, n, sr, int(np.log2(sr // 16)), n * 16 - sr)
off = 12 + 16 * n; dirs = b''; body = b''
for t in tags:
    b = T[t]; dirs += struct.pack('>4sIII', t.encode(), csum(b), off + len(body), len(b)); body += b + b'\0' * (-len(b) % 4)
font = bytearray(hdr + dirs + body)
adj = (0xB1B0AFBA - csum(bytes(font))) & 0xFFFFFFFF
for i, t in enumerate(tags):   # head's checkSumAdjustment, at its offset from the directory
    if t == 'head': ho = struct.unpack_from('>I', font, 12 + 16 * i + 8)[0]
struct.pack_into('>I', font, ho + 8, adj)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
open(OUT, 'wb').write(font)
print('glyphs', N, 'bytes', len(font), 'ascent', ASC, 'descent', DESC, 'cap', CAP)
