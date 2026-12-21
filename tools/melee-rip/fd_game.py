# A fighter's data files for tools/gen-data.py, read entirely from the user's Melee files (no website frame data):
#   MC=<code> py fd_game.py <work dir> <skin number> <id> [compare.framedata.json]
# For every move the rip names (mrip.py MOVES + mspec.json <id>.clips), it runs the move's subaction script as
# ftaction.c does (1-based frames, timers, loops, subroutines; the hitbox runner is mfd.py's) and writes:
#   totalFrames   the motion's length (its figatree)
#   iasa          the Allow Interrupt frame (none when it comes after the motion)
#   chargeFrame   the Start Smash Charge frame
#   autoCancelBefore / After (aerials)   where Set Flag 0 turns on / the frame before it turns off (as melee.theshoemaker.de)
#   (the website's throw knockback is misread: its baseKb is the script's >> 2, e.g. Pikachu's fthrow 11 for 45)
#   landingLag    ftData attributes 0xE8-0xF8 (n/f/b/u/d air), lcancelledLandingLag half of it
#   throw         the Throw command (type 0)
#   hitFrames     the Create Hitbox windows (Melee bone numbers, common bones mapped through PlCo's parts table)
# and attributes_skinN.json (as fd_data.py) and an empty throws_skinN.json. With a compare file (Downloads/<Name>.framedata.json)
# it prints where the two disagree, to check the reader on a fighter that has one.
import sys, json, os, struct
from mlib import *
import ftcmd
from parts import parts
W, N, ID = sys.argv[1:4]; os.makedirs(W, exist_ok=True)
CMP = sys.argv[4] if len(sys.argv) > 4 else None
KINDS = {'Mr': 0, 'Fx': 1, 'Ca': 2, 'Dk': 3, 'Lk': 6, 'Sk': 7, 'Ns': 8, 'Pe': 9, 'Pk': 12, 'Ss': 13, 'Pr': 15, 'Lg': 17, 'Ms': 18, 'Fc': 22, 'Gn': 25,
         'Gkp': 5}   # (Giga Bowser, ACE's PlGkp: his bones are Bowser's, kind 5; ACE's PlCo row 31 is its Goku slot's)
P2J_L = list(parts(KINDS.get(CODE, CODE)).values())
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mrip.py'), encoding='utf-8').read()
exec(src[src.index('ACT = {'):src.index('def src_of')])
SPEC = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mspec.json')))[ID]
MOVES.update(SPEC.get('clips', {}))
for k in SPEC.get('drop', []): MOVES.pop(k, None)
NAME2K = {}
for k, nm, a_, s_ in ACTIONS:
    if nm: NAME2K.setdefault(short(nm), k)
def idx_of(s):
    for x in (s if isinstance(s, list) else [s]):
        if isinstance(x, int): return x
        if x in NAME2K: return NAME2K[x]
EL = ['normal', 'fire', 'electric', 'slash', 'coin', 'ice', 'sleep', 'sleep', 'grab', 'ground', 'cape', 'empty', 'disable', 'darkness', 'screw', 'flower', 'nothing']
c = PL.ptr(FT); f32 = lambda o: struct.unpack_from('>f', PL.data, c + o)[0]
LL = {'nair': 0xE8, 'fair': 0xEC, 'bair': 0xF0, 'uair': 0xF4, 'dair': 0xF8}

def run_script(k):
    t = PL.ptr(FT + 0xC); sc = PL.ptr(t + 0x18 * k + 0xC)
    out = {'wins': [], 'iasa': None, 'charge': None, 'flag0': [], 'throw': None}
    if sc is None: return out
    st = {'f': 1, 'act': {}}
    def close(end):
        A = st['act']
        if A and A['b'] and end - 1 >= max(1, A['s']): out['wins'].append({'start': max(1, A['s']), 'end': end - 1, 'hitboxes': [dict(b) for b in A['b'].values()]})
    def touch():
        A = st['act']
        if A and A['s'] != st['f']: close(st['f']); st['act'] = {'s': st['f'], 'b': A['b']}
    def run(off, depth=0):
        cmds = ftcmd.decode_script(PL.data, off, PL); i = 0; loop = None
        while i < len(cmds):
            p, code, name, prm = cmds[i]; f = st['f']
            if f > 400: return
            if name == 'AsyncTimer': st['f'] = max(f, prm['value'])
            elif name == 'SyncTimer': st['f'] += prm['value']
            elif name == 'SetLoop': loop = [i, prm['value']]
            elif name == 'ExecLoop' and loop:
                loop[1] -= 1
                if loop[1] > 0: i = loop[0]
            elif name in ('Subroutine', 'Goto') and prm.get('target') is not None and depth < 4:
                run(prm['target'], depth + 1)
                if name == 'Goto': return
            elif name in ('Return', 'End'): return
            elif name == 'Allow Interrupt' and out['iasa'] is None: out['iasa'] = f
            elif name == 'Start Smash Charge' and out['charge'] is None: out['charge'] = f
            elif name == 'Set Flag' and prm['Flag'] == 0: out['flag0'].append((f, prm['Value']))
            # Melee's throw release: command 0x14 index 0 (ftAction_800718A4 -> throw_flags_b3, ftCo_800DD724 lets go);
            # ftcmd calls it "Reverse Direction" (index 1 is the turn-round, throw_flags_b4). grabs.js releases at throw.f
            elif name == 'Reverse Direction' and prm.get('Enabled') == 0 and out.get('release') is None: out['release'] = f
            elif name == 'Throw' and prm['Throw Type'] == 0 and out['throw'] is None:
                out['throw'] = {'damage': prm['Damage'], 'angle': prm['Angle'], 'kbGrowth': prm['Knockback Growth'], 'weightDepKb': prm['Weight Knockback'], 'baseKb': prm['Base Knockback'], 'element': prm['Element']}
            elif name == 'Create Hitbox':
                touch()
                if not st['act']: st['act'] = {'s': f, 'b': {}}
                bone = prm['Bone']
                if prm.get('Use Common Bone IDs'): bone = P2J_L[bone] if bone < len(P2J_L) else bone
                st['act']['b'][prm['ID']] = {'bone': bone, 'damage': prm['Damage'], 'size': prm['Size'] / 255, 'x': prm['X-Offset'] / 255, 'y': prm['Y-Offset'] / 255, 'z': prm['Z-Offset'] / 255,
                    'angle': prm['Angle'], 'kbGrowth': prm['Knockback Growth'], 'weightDepKb': prm['Weight Set Knockback'], 'baseKb': prm['Base Knockback'], 'element': EL[prm['Element']] if prm['Element'] < len(EL) else 'normal',
                    'shieldDamage': prm['Shield Damage'], 'sfx': prm['Hit SFX Kind'], 'hitGrounded': bool(prm['Hit Grounded Fighters']), 'hitAirborne': bool(prm['Hit Aerial Fighters']), 'hitboxInteraction': 3}
            elif name in ('Adjust Hitbox Damage', 'Adjust Hitbox Size') and st['act'] and prm['Hitbox ID'] in st['act']['b']:
                touch(); b = dict(st['act']['b'][prm['Hitbox ID']])
                if 'Damage' in prm and name.endswith('Damage'): b['damage'] = prm['Damage']
                else: b['size'] = prm['Size'] / 255
                st['act']['b'] = {**st['act']['b'], prm['Hitbox ID']: b}
            elif name == 'Remove Hitbox' and st['act'] and prm['Index'] in st['act']['b']:
                touch(); st['act']['b'] = {k2: v for k2, v in st['act']['b'].items() if k2 != prm['Index']}
            elif name == 'Clear Hitboxes': close(st['f']); st['act'] = {}
            i += 1
    run(sc); close(st['f'] + 1)
    return out

out = {}
for name, s in MOVES.items():
    k = idx_of(s)
    if k is None: continue
    nm, a_, s_ = next((nm, a_, s_) for kk, nm, a_, s_ in ACTIONS if kk == k)
    if not s_: continue
    total = int(np.ceil(figa(AJ, a_, s_)['frames'])) - 1   # (the figatree's frame count includes the end frame)
    r = run_script(k)
    e = {'subactionIndex': k, 'totalFrames': total, 'iasa': r['iasa'] if r['iasa'] is not None and r['iasa'] <= total else None}
    if r['charge'] is not None: e['chargeFrame'] = r['charge']
    if name in LL:
        on = [fr for fr, v in r['flag0'] if v]; off = [fr for fr, v in r['flag0'] if not v]
        if on: e['autoCancelBefore'] = on[0]
        if off: e['autoCancelAfter'] = off[-1] - 1
        e['landingLag'] = round(f32(LL[name])); e['lcancelledLandingLag'] = e['landingLag'] // 2
    if r['throw']: e['throw'] = r['throw']
    if r.get('release'): e['throwRelease'] = r['release']
    e['hitFrames'] = [dict(w, end=min(w['end'], total)) for w in r['wins'] if w['start'] <= total]
    out[name] = e
json.dump(out, open(os.path.join(W, 'framedata_skin%s.json' % N), 'w', encoding='utf-8'), indent=1)
print(ID, len(out), 'moves')

g = f32(0x5C); dashF = 0; t = 0
tb = PL.ptr(FT + 0xC); dsc = PL.ptr(tb + 0x18 * NAME2K['Dash'] + 0xC)
for p, code, name, prm in ftcmd.decode_script(PL.data, dsc, PL):
    if name == 'AsyncTimer': t = prm['value']
    elif name == 'SyncTimer': t += prm['value']
    elif name == 'Set Flag' and prm['Flag'] == 0 and prm['Value'] == 1: dashF = t - 1; break
attrs = {'weight': f32(0x88), 'gravity': g, 'fallSpeed': f32(0x60), 'fastFallSpeed': f32(0x74), 'walkSpeed': f32(0x8), 'runSpeed': f32(0x28), 'initialDash': f32(0x1C), 'initialDashSpeed': f32(0x1C),
         'dashFrames': dashF, 'traction': f32(0x18), 'airFriction': f32(0x70), 'airSpeed': f32(0x6C), 'airAccelerationBase': f32(0x64), 'airAccelerationAdditional': f32(0x68),
         'jumpSquat': round(f32(0x38)), 'jumpHeight': f32(0x40) ** 2 / (2 * g), 'shortHopHeight': f32(0x4C) ** 2 / (2 * g), 'doubleJumpHeight': (f32(0x40) * f32(0x50)) ** 2 / (2 * g),
         'emptyLandingLag': round(f32(0xE4)), 'canWallJump': CODE in ('Mr', 'Fx', 'Ca', 'Sk', 'Ss', 'Fc'), 'jumpHInitial': f32(0x3C), 'jumpHMax': f32(0x48), 'maxJumps': struct.unpack_from('>i', PL.data, c + 0x58)[0],
         'djumpHMul': f32(0x54)}
print(attrs)
json.dump(attrs, open(os.path.join(W, 'attributes_skin%s.json' % N), 'w'), indent=1)
json.dump({}, open(os.path.join(W, 'throws_skin%s.json' % N), 'w'))

if CMP:
    ref = json.load(open(CMP, encoding='utf-8'))
    sig = lambda W_: [(w['start'], w['end'], len(w['hitboxes'])) for w in W_ or []]
    bad = 0
    for name, e in out.items():
        r = ref.get(name)
        if not r: continue
        for key in ('totalFrames', 'iasa', 'chargeFrame', 'autoCancelBefore', 'autoCancelAfter', 'landingLag'):
            if r.get(key) != e.get(key): print('  %-12s %-16s game %s  ref %s' % (name, key, e.get(key), r.get(key))); bad += 1
        if sig(r.get('hitFrames')) != sig(e['hitFrames']): print('  %-12s hits  game %s  ref %s' % (name, sig(e['hitFrames'])[:4], sig(r.get('hitFrames'))[:4])); bad += 1
        if r.get('throw') and e.get('throw') and {k2: r['throw'][k2] for k2 in ('damage', 'angle', 'kbGrowth', 'baseKb')} != {k2: e['throw'][k2] for k2 in ('damage', 'angle', 'kbGrowth', 'baseKb')}: print('  %-12s throw game %s ref %s' % (name, e['throw'], r['throw'])); bad += 1
    print('differences', bad)
