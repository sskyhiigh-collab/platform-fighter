# Regenerate a fighter's hitboxes from Melee's own subaction scripts (Melee bone numbers and the bones' own axes, for the
# full ripped rigs): py mfd.py <id>   (env MC = the Melee code). Rewrites src/characters/<id>-frames.js in place; every
# other field (timings, landing lag, throws, projectiles) is kept.
import sys, re, json, struct, os
from mlib import *
import ftcmd
from parts import parts
ID = sys.argv[1]; GAME = r'C:/Users/shaya/Documents/apollo/feebling game'
KIND = {'Fx': 1, 'Ca': 2, 'Dk': 3, 'Lk': 6, 'Ss': 13, 'Pr': 15, 'Lg': 17, 'Ms': 18, 'Mr': 0, 'Ns': 8, 'Pe': 9, 'Gn': 25}.get(CODE, CODE)
P2J = parts(KIND); P2J_L = list(P2J.values())
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mrip.py'), encoding='utf-8').read()
tab = src[src.index('ACT = {'):src.index('def src_of')]
exec(tab)
SPEC = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mspec.json')))[ID]
MOVES.update(SPEC.get('clips', {}))
NAME2K = {}
for k, nm, a_, s_ in ACTIONS:
    if nm: NAME2K.setdefault(short(nm), k)
def idx_of(src):
    for s in (src if isinstance(src, list) else [src]):
        if isinstance(s, int): return s
        if s in NAME2K: return NAME2K[s]
EL = ['normal', 'fire', 'electric', 'slash', 'coin', 'ice', 'sleep', 'sleep', 'grab', 'ground', 'cape', 'empty', 'disable', 'darkness', 'screw', 'flower', 'nothing']
def script_hits(k):
    t = PL.ptr(FT + 0xC); sc = PL.ptr(t + 0x18 * k + 0xC)
    if sc is None: return []
    st = {'f': 1, 'act': {}, 'wins': []}   # 1-based frames: commands before any timer run on frame 1; Async N = frame N; Sync N = N frames on
    def close(end):
        A = st['act']
        if A and A['b'] and end - 1 >= max(1, A['s']): st['wins'].append({'start': max(1, A['s']), 'end': end - 1, 'hitboxes': [dict(b) for b in A['b'].values()]})
    def touch():   # something changed: the open window ends here and a new one starts with the boxes as they now are
        A = st['act']
        if A and A['s'] != st['f']: close(st['f']); st['act'] = {'s': st['f'], 'b': A['b']}
    def run(off, depth=0):
        cmds = ftcmd.decode_script(PL.data, off, PL); i = 0; loop = None
        while i < len(cmds):
            p, code, name, prm = cmds[i]
            if st['f'] > 400: return
            if name == 'AsyncTimer': st['f'] = max(st['f'], prm['value'])
            elif name == 'SyncTimer': st['f'] += prm['value']
            elif name == 'SetLoop': loop = [i, prm['value']]
            elif name == 'ExecLoop' and loop:
                loop[1] -= 1
                if loop[1] > 0: i = loop[0]
            elif name in ('Subroutine', 'Goto') and prm.get('target') is not None and depth < 4:
                run(prm['target'], depth + 1)
                if name == 'Goto': return
            elif name == 'Return' or name == 'End': return
            elif name == 'Create Hitbox':
                touch()
                if not st['act']: st['act'] = {'s': st['f'], 'b': {}}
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
                touch(); st['act']['b'] = {k: v for k, v in st['act']['b'].items() if k != prm['Index']}
            elif name == 'Clear Hitboxes': close(st['f']); st['act'] = {}
            i += 1
    run(sc); close(st['f'] + 1)
    return st['wins']
path = os.path.join(GAME, 'src', 'characters', ID + '-frames.js'); txt = open(path, encoding='utf-8').read()
i = txt.index('= {') + 2; j = txt.rindex('}') + 1; FD = json.loads(txt[i:j])
ALL = dict(LOCO); ALL.update(MOVES)
changed = []; missing = []
for name, e in FD.items():
    if not e or name not in ALL: missing.append(name); continue
    if name in SPEC.get('keep_old', []): continue
    k = idx_of(ALL[name])
    if k is None: missing.append(name); continue
    new = script_hits(k); old = e.get('hitFrames') or []
    tf = e.get('totalFrames') or 999
    new = [dict(w, end=min(w['end'], tf)) for w in new if w['start'] <= tf]   # (a looping script unrolls past the clip)
    if not new and not old: continue
    sig = lambda W: [(w['start'], w['end'], len(w['hitboxes'])) for w in W]
    if old and sig(new)[:len(old)] == sig(old): new = new[:len(old)]   # an unrolled loop: the clip loops it already
    if sig(new) != sig(old): changed.append((name, sig(old), sig(new)))
    e['hitFrames'] = new
txt = txt[:i] + json.dumps(FD, separators=(',', ':')) + txt[j:]
txt = re.sub(r'^// Frame data.*\n', lambda m: m.group(0) + '// Hitboxes: regenerated from Melee\'s subaction scripts (Melee bone numbers) by the rip scripts.\n' if 'regenerated' not in txt else m.group(0), txt, count=1, flags=re.M)
open(path, 'w', encoding='utf-8').write(txt)
print(ID, 'moves', len(FD), 'no action:', missing)
for c in changed: print('  timing differs', c[0], 'old', c[1][:4], 'new', c[2][:4])
