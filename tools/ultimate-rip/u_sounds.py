# Ultimate fighter sounds -> sounds/<id>/ultimate/<clip>.wav and a table in MELEE_SOUNDS' shape (melee-sounds.js).
#   py tools/ultimate-rip/u_sounds.py <fighter> <out table .json> [game id: writes src/characters/<id>-sounds.js]
# - Banks (u_extract.py: sound/se_<f>, vc_<f>, vc_<f>_cheer .nus3audio): every clip is IDSP, Nintendo's DSP-ADPCM
#   (OpenSmash's sound_convert.read_idsp splits it), decoded here: 8-byte frames, a header byte (predictor index << 4 |
#   scale exponent) then 14 4-bit samples; s = (nibble << scale << 11 + c1 * yn1 + c2 * yn2 + 1024) >> 11, clamped.
# - The move table, from the fighter's sound_* scripts (OpenSmash's decompile, fighters/<f>/acmd/sound.cpp), the motion
#   list tying a motion kind to its script (row.sound): PLAY_SE / PLAY_SE_NO_3D / PLAY_STATUS / PLAY_FLY_VOICE on
#   frame(x) -> [x, [clips], behavior]: behavior 2 for voice clips (vc_: a new line cuts the last, as Melee's voice),
#   0 for effects (play over anything). PLAY_SEQUENCE(seq_<f>_rnd_<x>) is a random voice line: the clips of that name
#   or prefix (rnd_attack -> attack01..07; rnd_futtobi01 -> damagefly01: Ultimate's word for "sent flying").
#   se_common_* (shared sounds) are left to the engine's own, and listed.
import json, os, re, struct, sys, wave
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import u_names                                   # noqa: E402
sys.path.insert(0, os.path.join(u_names.OS, 'ssbu-recomp', 'fighter_sdk', 'tools', 'brawl'))
import sound_convert as SC                       # noqa: E402
from motion_list import hash40                   # noqa: E402

fighter, out_table = sys.argv[1], sys.argv[2]
ROOT = os.path.join(HERE, '..', '..')
SRC = os.path.join(ROOT, 'work folder (temp files)', 'ultimate', fighter, 'sound')
DST = os.path.join(ROOT, 'sounds', fighter, 'ultimate')
os.makedirs(DST, exist_ok=True)

def dsp_decode(stream, coefs, ns, yn1=0, yn2=0):
    out = np.zeros(ns, np.int16); i = 0
    for f in range(0, len(stream), 8):
        h = stream[f]; c1, c2 = coefs[(h >> 4) * 2], coefs[(h >> 4) * 2 + 1]; sc = 1 << (h & 15)
        for b in stream[f + 1:f + 8]:
            for nib in (b >> 4, b & 15):
                if i >= ns: return out
                n = nib - 16 if nib >= 8 else nib
                s = ((n * sc) << 11) + c1 * yn1 + c2 * yn2 + 1024 >> 11
                s = max(-32768, min(32767, s)); out[i] = s; yn2, yn1 = yn1, s; i += 1
    return out

CLIPS = {}
for bank in ('se_%s' % fighter, 'vc_%s' % fighter, 'vc_%s_cheer' % fighter):
    p = os.path.join(SRC, bank + '.nus3audio')
    if not os.path.exists(p): continue
    for name, blob in SC.read_nus3audio(open(p, 'rb').read()):
        if not blob: continue   # (an empty slot: Incineroar's se_gaogaen_special_H04)
        nch, rate, ns, _ls, _le, chans = SC.read_idsp(blob)
        pcm = np.stack([dsp_decode(st, co, ns, y1, y2) for st, co, _ps, y1, y2 in chans], 1)
        with wave.open(os.path.join(DST, name + '.wav'), 'wb') as w:
            w.setnchannels(nch); w.setsampwidth(2); w.setframerate(rate); w.writeframes(pcm.tobytes())
        CLIPS[name.lower()] = name
print('%d clips -> %s' % (len(CLIPS), DST))

# ---------- the move table ----------
MOTION, ROWS, LOCO, MOVES, SPEC = u_names.load(fighter)
code = open(os.path.join(u_names.OS, 'ssbu-recomp', 'fighters', fighter, 'acmd', 'sound.cpp'), encoding='utf-8').read()
SCRIPTS = {hash40(m.group(1)): m.group(2) for m in re.finditer(r'^ACMD\(\w+, (\w+)\) \{\n(.*?)^\}', code, re.M | re.S)}
SEQ_ALIAS = {'futtobi01': 'damagefly01', 'futtobi02': 'damagefly02'}
def seq(name):
    x = name.split('_rnd_', 1)[1]; x = SEQ_ALIAS.get(x, x)
    vc = 'vc_%s_' % fighter
    hit = [CLIPS[k] for k in CLIPS if k == vc + x] or sorted(CLIPS[k] for k in CLIPS if k.startswith(vc + x))
    return hit
common, missing = set(), set()
def clips_of(h):
    if h.startswith('seq_'): return seq(h), 2
    if h.startswith('se_common'): common.add(h); return [], 0
    if h.lower() not in CLIPS: missing.add(h); return [], 0
    return [CLIPS[h.lower()]], 2 if h.startswith('vc_') else 0

moves = {}
for name, src in list(LOCO.items()) + list(MOVES.items()):
    kind = next((k for k in (src if isinstance(src, list) else [src]) if k in ROWS), None)
    body = kind and SCRIPTS.get(ROWS[kind].sound)
    if not body: continue
    cur, ev = 0.0, []
    for ln in body.splitlines():
        m = re.match(r'\s*(frame|wait)\(agent, ([0-9.e+]+)f?\);', ln)
        if m: cur = float(m.group(2).rstrip('f')) if m.group(1) == 'frame' else cur + float(m.group(2).rstrip('f')); continue
        for fn, h in re.findall(r'(PLAY_SE|PLAY_SE_NO_3D|PLAY_STATUS|PLAY_SEQUENCE|PLAY_FLY_VOICE)\(agent, hash40\("([^"]+)"\)', ln):
            cs, beh = clips_of(h)
            if cs: ev.append([int(round(cur)), cs, beh])
    if ev: moves[name] = ev
table = {'dir': '%s/ultimate' % fighter, 'ultimate': True,
         'smash': seq('seq_%s_rnd_attack' % fighter), 'damageFly': seq('seq_%s_rnd_futtobi01' % fighter) + seq('seq_%s_rnd_futtobi02' % fighter),
         'die': [], 'moves': moves}
json.dump(table, open(out_table, 'w'), indent=1)
# the game's module (melee: true: only what the scripts play, as the Melee fighters' tables)
CID = sys.argv[3] if len(sys.argv) > 3 else fighter
open(os.path.join(ROOT, 'src', 'characters', CID + '-sounds.js'), 'w', encoding='utf-8').write(
    "// %s's Ultimate sounds (sounds/%s), from his sound_* scripts by tools/ultimate-rip/u_sounds.py: don't edit by hand.\n"
    "export const %s_SOUNDS = %s;\n" % (fighter, table['dir'], CID.upper().replace('-', '_'), json.dumps(dict(table, melee=True), separators=(',', ':'))))
print('%d moves with sounds -> %s' % (len(moves), out_table))
print('shared (se_common_*, left to the engine):', ', '.join(sorted(common)))
if missing: print('not in the banks:', ', '.join(sorted(missing)))
