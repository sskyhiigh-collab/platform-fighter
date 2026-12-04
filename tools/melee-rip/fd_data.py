# A fighter's data files for tools/gen-data.py: MC=<code> py fd_data.py <work dir> <skin number> <id> "<frame data name>"
#   (generalized from ss_data.py, Samus's). The frame data's specials come keyed by subaction (0x127...): they are
#   renamed by mspec.json <id>.clips (name -> action index).
#   framedata_skinN.json: Downloads/<name>.framedata.json (melee.theshoemaker.de, full hitboxes), plus the ledge and
#     get-up attacks read from PlSs.dat's subaction scripts (needs <work dir>/clip-lengths.json from mrip.py; skipped without)
#   attributes_skin8.json: PlSs.dat's common attributes (decomp ftCo_DatAttrs offsets); dash frames from her Dash script
#     (the frame it sets flag 0, as for Fox's 11)
#   throws_skin8.json: empty (the frame data has the throws)
import sys, json, os, struct
from mlib import *
import ftcmd
W, N, ID, NAME = sys.argv[1:5]; os.makedirs(W, exist_ok=True)
fd = json.load(open(r'C:/Users/shaya/Downloads/%s.framedata.json' % NAME, encoding='utf-8'))
CL = {v: k for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mspec.json')))[ID].get('clips', {}).items()}
fd = {(CL.get(int(k, 16), k) if k.startswith('0x') else k): v for k, v in fd.items()}
print('unnamed', [k for k in fd if k.startswith('0x')])
lp = os.path.join(W, 'clip-lengths.json'); lens = json.load(open(lp)) if os.path.exists(lp) else {}
EL = {0: 'normal', 1: 'fire', 2: 'electric', 3: 'slash'}
def script(k):
    t = PL.ptr(FT + 0xC); sc = PL.ptr(t + 0x18 * k + 0xC)
    return ftcmd.decode_script(PL.data, sc, PL) if sc is not None else []
def script_hits(k):
    f = 0; act = {}; wins = []
    def close(end):
        if act: wins.append({'start': act['s'], 'end': end - 1, 'hitboxes': list(act['b'].values())})
    for p, code, name, prm in script(k):
        if name == 'AsyncTimer': f = prm['value']
        elif name == 'SyncTimer': f += prm['value']
        elif name == 'Create Hitbox':
            if not act or act['s'] != f: close(f); act.clear(); act.update(s=f, b={})
            act['b'][prm['ID']] = {'bone': prm['Bone'], 'damage': prm['Damage'], 'size': prm['Size'] / 255, 'x': prm['X-Offset'] / 255, 'y': prm['Y-Offset'] / 255, 'z': prm['Z-Offset'] / 255,
                'angle': prm['Angle'], 'kbGrowth': prm['Knockback Growth'], 'weightDepKb': prm['Weight Set Knockback'], 'baseKb': prm['Base Knockback'], 'element': EL.get(prm['Element'], 'normal'),
                'shieldDamage': prm['Shield Damage'], 'sfx': prm['Hit SFX Kind'], 'hitGrounded': bool(prm['Hit Grounded Fighters']), 'hitAirborne': bool(prm['Hit Aerial Fighters']), 'hitboxInteraction': 3}
        elif name == 'Clear Hitboxes': close(f); act.clear()
    close(f + 1)
    return wins
NAME2K = {}
for k, nm, a_, s_ in ACTIONS:
    if nm: NAME2K.setdefault(nm.split('ACTION_')[-1].replace('_figatree', ''), k)
out = dict(fd)
# specials the frame data leaves without hits: their subaction scripts' own hitboxes (Pikachu's Thunder strike, Quick
# Attack, Skull Bash hold; Sheik's Chain); hits made by items (needles, jolts, blasts) aren't in these
for name, k in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mspec.json')))[ID].get('clips', {}).items():
    v = out.get(name)
    if v is not None and not v.get('hitFrames'):
        w = script_hits(k)
        if w: v['hitFrames'] = w; print('script hits', name, [(x['start'], x['end']) for x in w])
if lens:
    for name, act in (('ledge_attack', 'CliffAttackQuick'), ('ledge_attack_slow', 'CliffAttackSlow'), ('getup_attack_up', 'DownAttackU'), ('getup_attack_down', 'DownAttackD')):
        out[name] = {'totalFrames': lens[name], 'iasa': lens[name], 'hitFrames': script_hits(NAME2K[act])}
        print(name, [(w['start'], w['end'], len(w['hitboxes'])) for w in out[name]['hitFrames']])
json.dump(out, open(os.path.join(W, 'framedata_skin%s.json' % N), 'w', encoding='utf-8'), indent=1)
# Attributes (Melee units). Jump heights are v^2 / 2g (faFromAttr turns them back into the same take-off speeds).
c = PL.ptr(FT); f = lambda o: struct.unpack_from('>f', PL.data, c + o)[0]
g = f(0x5C)
dashF = 0; t = 0
for p, code, name, prm in script(NAME2K['Dash']):
    if name == 'AsyncTimer': t = prm['value']
    elif name == 'SyncTimer': t += prm['value']
    elif name == 'Set Flag' and prm['Flag'] == 0 and prm['Value'] == 1: dashF = t - 1; break
attrs = {'weight': f(0x88), 'gravity': g, 'fallSpeed': f(0x60), 'fastFallSpeed': f(0x74), 'walkSpeed': f(0x8), 'runSpeed': f(0x28), 'initialDash': f(0x1C), 'initialDashSpeed': f(0x1C),
         'dashFrames': dashF, 'traction': f(0x18), 'airFriction': f(0x70), 'airSpeed': f(0x6C), 'airAccelerationBase': f(0x64), 'airAccelerationAdditional': f(0x68),
         'jumpSquat': round(f(0x38)), 'jumpHeight': f(0x40) ** 2 / (2 * g), 'shortHopHeight': f(0x4C) ** 2 / (2 * g), 'doubleJumpHeight': (f(0x40) * f(0x50)) ** 2 / (2 * g),
         'emptyLandingLag': round(f(0xE4)), 'canWallJump': True, 'jumpHInitial': f(0x3C), 'jumpHMax': f(0x48), 'maxJumps': struct.unpack_from('>i', PL.data, c + 0x58)[0]}
print(attrs)
json.dump(attrs, open(os.path.join(W, 'attributes_skin%s.json' % N), 'w'), indent=1)
json.dump({}, open(os.path.join(W, 'throws_skin%s.json' % N), 'w'))
