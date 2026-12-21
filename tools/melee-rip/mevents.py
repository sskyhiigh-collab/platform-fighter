# Every move's script events, from Melee's own subaction scripts (decomp ft/ftaction.c): MC=<code> py mevents.py <id>
# Writes them into src/characters/<id>-frames.js as each move's `ev` (run it after gen-data.py / mfd.py, which keep it).
# The hitbox tools only read Create Hitbox; everything else the scripts do was dropped, and the specials' code was then
# guessed by frame. ev: [[frame, kind, ...args]] on Melee's 1-based frames (commands before any timer run on frame 1,
# Async N = frame N, Sync N = N frames on; loops and subroutines followed, as ftaction.c runs them):
#   ['flag', n, v]   Set Flag: fp->cmd_vars[n] = v (the specials' C code polls these: when to fire, spawn, turn...)
#   ['body', s]      Set Body Collision State: 0 normal, 1 invincible, 2 intangible
#   ['model', g, s]  Change Model State (part group g to state s); ['revert'] Revert Models
#   ['hide', on]     Character Invisibility
#   ['iasa']         Allow Interrupt
#   ['gfx', id, bone, x, y, z]  Graphic Effect (bone: the fighter's joint index; offsets in Melee units)
#   ['sgfx', id]     Sound and Graphic Effect's graphic
#   ['hlv', bone, damage, level]  Create Hitbox's Hit SFX Severity (the hit spark's extra 1007 at level 1+)
#   ['tf1']          Set flag 0x2210 to 10 (fp->throw_flags b1: the move's code makes an effect, e.g. Falcon Punch's fire)
#   ['aura', id, frames], ['color', id, frames]   Body Aura, Color Animation (ftCo colour animations)
#   ['throw']        Projectile Flag (fp->throw_flags: the move's code spawns its article)
#   ['trail', on]    Sword Trail; ['rev']  Reverse Direction; ['self', dmg] Self Damage
import sys, re, json, os
from mlib import *
import ftcmd
from parts import parts
ID = sys.argv[1]; GAME = r'C:/Users/shaya/Documents/apollo/feebling game'
KIND = {'Fx': 1, 'Ca': 2, 'Dk': 3, 'Sk': 7, 'Lk': 6, 'Pk': 12, 'Ss': 13, 'Pr': 15, 'Lg': 17, 'Ms': 18, 'Fc': 22, 'Mr': 0, 'Ns': 8, 'Pe': 9, 'Gn': 25, 'Gkp': 5}.get(CODE, CODE)   # (Gkp: Giga Bowser, Bowser's bones: see fd_game.py)
P2J_L = list(parts(KIND).values())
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
def events(k, total):
    t = PL.ptr(FT + 0xC); sc = PL.ptr(t + 0x18 * k + 0xC)
    if sc is None: return []
    st = {'f': 1}; ev = []
    def run(off, depth=0):
        cmds = ftcmd.decode_script(PL.data, off, PL); i = 0; loop = None
        while i < len(cmds):
            p, code, name, prm = cmds[i]; f = st['f']
            if f > total + 1: return
            if name == 'AsyncTimer': st['f'] = max(f, prm['value'])
            elif name == 'SyncTimer': st['f'] += prm['value']
            elif name == 'SetLoop': loop = [i, prm['value']]
            elif name == 'ExecLoop' and loop:
                loop[1] -= 1
                if loop[1] > 0: i = loop[0]
            elif name in ('Subroutine', 'Goto') and prm.get('target') is not None and depth < 6:
                run(prm['target'], depth + 1)
                if name == 'Goto': return
            elif name in ('Return', 'End'): return
            elif name == 'Set Flag': ev.append([f, 'flag', prm['Flag'], prm['Value']])
            elif name == 'Set Body Collision State': ev.append([f, 'body', prm['Body State']])
            elif name == 'Change Model State': ev.append([f, 'model', prm['Struct ID'], prm['Object ID']])
            elif name == 'Revert Models': ev.append([f, 'revert'])
            elif name == 'Character Invisibility': ev.append([f, 'hide', prm['Flag']])
            elif name == 'Allow Interrupt': ev.append([f, 'iasa'])
            elif name == 'Create Hitbox':   # its SFX severity, for the hit spark (ftcoll.c): [f, 'hlv', bone, damage, level]
                b = prm['Bone']
                if prm.get('Use Common Bone IDs'): b = P2J_L[b] if b < len(P2J_L) else b
                ev.append([f, 'hlv', b, prm['Damage'], prm['Hit SFX Severity']])
            elif name == 'Set flag 0x2210 to 10': ev.append([f, 'tf1'])   # throw_flags b1 (ftAction_80071908): e.g. Falcon / Warlock Punch's fire
            elif name == 'Projectile Flag': ev.append([f, 'throw'])   # fp->throw_flags b0: the code spawns its article
            elif name == 'Graphic Effect':
                b = prm['Bone ID']
                if prm.get('Use Common Bone IDs'): b = P2J_L[b] if b < len(P2J_L) else b
                ev.append([f, 'gfx', prm['GFX ID'], b, prm['X'], prm['Y'], prm['Z']])
            elif name == 'Sound and Graphic Effect': ev.append([f, 'sgfx', prm['Graphic ID']])
            elif name == 'Body Aura': ev.append([f, 'aura', prm['Unknown'], prm['Duration']])
            elif name == 'Color Animation': ev.append([f, 'color', prm['ID'], prm['Duration']])
            elif name == 'Sword Trail': ev.append([f, 'trail', prm['Render Status']])
            elif name == 'Reverse Direction': ev.append([f, 'rev'])
            elif name == 'Self Damage': ev.append([f, 'self', prm['Unknown']])
            i += 1
    run(sc)
    return ev
path = os.path.join(GAME, 'src', 'characters', ID + '-frames.js'); txt = open(path, encoding='utf-8').read()
i = txt.index('= {') + 2; j = txt.rindex('}') + 1; FD = json.loads(txt[i:j])
ALL = dict(LOCO); ALL.update(MOVES)
n = 0; missing = []
for name, e in FD.items():
    if not e: continue
    k = idx_of(ALL.get(name)) if name in ALL else None
    if k is None: missing.append(name); e.pop('ev', None); continue
    ev = events(k, SPEC.get('evlen', {}).get(name) or e.get('totalFrames') or 400)   # evlen: a looping motion whose script runs on past the animation
    if ev: e['ev'] = ev; n += 1
    else: e.pop('ev', None)
txt = txt[:i] + json.dumps(FD, separators=(',', ':')) + txt[j:]
open(path, 'w', encoding='utf-8').write(txt)
print(ID, 'moves with events', n, 'of', len(FD), '| no action:', missing)
if '-v' in sys.argv:
    for name, e in FD.items():
        if e and e.get('ev'): print(' ', name, e['ev'])
