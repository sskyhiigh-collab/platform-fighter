# Jigglypuff's data files for tools/gen-data.py (character index 7): framedata_skin7.json (the user's frame data with
# the specials named, plus the ledge and get-up attacks read from PlPr.dat's subaction scripts), attributes_skin7.json
# (the user's screenshot, the rest from PlPr.dat's common attributes), throws_skin7.json (empty: the frame data has them).
import sys, json, os
from pr_lib import *
import ftcmd
W = sys.argv[1]
fd = json.load(open(r'C:/Users/shaya/Downloads/Jigglypuff.framedata.json', encoding='utf-8'))
lens = json.load(open(os.path.join(W, 'clip-lengths.json')))
REN = {'0x12c': 'nspecial_start', '0x12e': 'nspecial_roll', '0x134': 'nspecial_start_air', '0x136': 'nspecial_roll_air', '0x132': 'nspecial_end', '0x13a': 'nspecial_end_air',
       '0x13d': 'sspecial', '0x13e': 'sspecial_air', '0x141': 'uspecial', '0x142': 'uspecial_air', '0x145': 'dspecial', '0x146': 'dspecial_air'}
out = {}
for k, v in fd.items():
    if k.startswith('0x') and k not in REN: continue
    out[REN.get(k, k)] = v
# the roll's hitboxes (one set, refreshed every 20 frames by the script's loop): frames 1-20 of the 0x130 entry
out['nspecial_roll']['hitFrames'] = fd['0x130']['hitFrames']; out['nspecial_roll_air']['hitFrames'] = fd['0x138']['hitFrames']
out['uspecial_air']['hitFrames'] = [w for w in out['uspecial_air']['hitFrames'] if w['start'] < 127]   # (a stray Rest window at 127)
# Ledge and get-up attacks from the subaction scripts
EL = {0: 'normal', 1: 'fire', 2: 'electric', 3: 'slash'}
def script_hits(k):
    t = PL.ptr(FT + 0xC); sc = PL.ptr(t + 0x18 * k + 0xC)
    f = 0; act = {}; wins = []
    def close(end):
        if act: wins.append({'start': act['s'], 'end': end - 1, 'hitboxes': list(act['b'].values())})
    for p, code, name, prm in ftcmd.decode_script(PL.data, sc, PL):
        if name == 'AsyncTimer':
            f = prm['value']
        elif name == 'SyncTimer': f += prm['value']
        elif name == 'Create Hitbox':
            if not act or act['s'] != f: close(f); act.clear(); act.update(s=f, b={})
            act['b'][prm['ID']] = {'bone': prm['Bone'], 'damage': prm['Damage'], 'size': prm['Size'] / 255, 'x': prm['X-Offset'] / 255, 'y': prm['Y-Offset'] / 255, 'z': prm['Z-Offset'] / 255,
                'angle': prm['Angle'], 'kbGrowth': prm['Knockback Growth'], 'weightDepKb': prm['Weight Set Knockback'], 'baseKb': prm['Base Knockback'], 'element': EL.get(prm['Element'], 'normal'),
                'shieldDamage': prm['Shield Damage'], 'sfx': prm['Hit SFX Kind'], 'hitGrounded': bool(prm['Hit Grounded Fighters']), 'hitAirborne': bool(prm['Hit Aerial Fighters']), 'hitboxInteraction': 3}
        elif name == 'Clear Hitboxes': close(f); act.clear()
    close(f + 1)
    return wins
for name, k in (('ledge_attack', 222), ('ledge_attack_slow', 221), ('getup_attack_up', 187), ('getup_attack_down', 195)):
    out[name] = {'totalFrames': lens[name], 'iasa': lens[name], 'hitFrames': script_hits(k)}
    print(name, [(w['start'], w['end'], len(w['hitboxes'])) for w in out[name]['hitFrames']])
for k, v in out.items():
    if v and k in lens and v.get('totalFrames') != lens[k]: print('length differs', k, v.get('totalFrames'), lens[k])
json.dump(out, open(os.path.join(W, 'framedata_skin7.json'), 'w', encoding='utf-8'), indent=1)
# Attributes (Melee units). Screenshot: weight 60, fall speed ("gravity") 1.3, walk 0.7, run 1.1, initial dash 1.31,
# dash frames 12, jump squat 5, no wall jump. The rest from PlPr.dat. Jump heights are v^2 / 2g (faFromAttr turns them back
# into the same take-off speeds).
import struct
c = PL.ptr(FT); f = lambda o: struct.unpack_from('>f', PL.data, c + o)[0]
g = f(0x5C)
attrs = {'weight': 60, 'gravity': g, 'fallSpeed': 1.3, 'fastFallSpeed': f(0x74), 'walkSpeed': 0.7, 'runSpeed': 1.1, 'initialDash': 1.31, 'initialDashSpeed': 1.31,
         'dashFrames': 12, 'traction': f(0x18), 'airFriction': f(0x70), 'airSpeed': f(0x6C), 'airAccelerationBase': f(0x64), 'airAccelerationAdditional': f(0x68),
         'jumpSquat': 5, 'jumpHeight': f(0x40) ** 2 / (2 * g), 'shortHopHeight': f(0x4C) ** 2 / (2 * g), 'doubleJumpHeight': 1.65 ** 2 / (2 * g), 'emptyLandingLag': 4, 'canWallJump': False,
         'waveDashLengthRank': 23, 'jumpHInitial': f(0x3C), 'jumpHMax': f(0x48), 'maxJumps': struct.unpack_from('>i', PL.data, c + 0x58)[0]}
s = PL.ptr(FT + 4); sf = lambda o: struct.unpack_from('>f', PL.data, s + o)[0]
attrs['multiJump'] = {'vel': [round(sf(0x14 + 4 * i), 4) for i in range(5)], 'stickH': sf(0x8), 'drift': sf(0xC), 'airMax': sf(0x10)}
print(attrs)
json.dump(attrs, open(os.path.join(W, 'attributes_skin7.json'), 'w'), indent=1)
json.dump({}, open(os.path.join(W, 'throws_skin7.json'), 'w'))
bones = sorted({b['bone'] for v in out.values() if v for w in v.get('hitFrames') or [] for b in w['hitboxes']})
print('bones used', bones)
# Sing: the script shrinks its box to nothing between three pulses (28-35, 69-76 at size 2800, 113-125 at 3300), so
# it can put someone to sleep up to three times
import copy
for k in ('uspecial', 'uspecial_air'):
    b = out[k]['hitFrames'][0]['hitboxes'][0]
    wins = []
    for s, e, size in ((28, 35, 2800), (69, 76, 2800), (113, 125, 3300)):
        bb = copy.deepcopy(b); bb['size'] = size / 255; wins.append({'start': s, 'end': e, 'hitboxes': [bb]})
    out[k]['hitFrames'] = wins
json.dump(out, open(os.path.join(W, 'framedata_skin7.json'), 'w', encoding='utf-8'), indent=1)
