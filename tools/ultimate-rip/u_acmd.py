# Ultimate fighter move scripts (OpenSmash's decompiled ACMD, fighters/<name>/acmd/game.cpp) -> the frame data JSON
# gen-data.py reads (framedata_skinN.json's shape), one entry per engine clip name (u_names.py's MOVES).
#   py tools/ultimate-rip/u_acmd.py <fighter> <out.json>
# - The motion list ties a motion kind to its script (row.game = hash40("game_attacks4")) and its animation (length).
# - Time: the scripts count animation frames (frame(x) / wait(n)); FT_MOTION_RATE(r) plays the animation r per game
#   frame, so game frames come from the rate's integral, and game frame g(x) is the script's frame(x): a box placed
#   at frame(x) is out from frame x, cleared at frame(y) its last frame is y - 1; the move lasts final_frame_index
#   frames, and the motion list's cancel frame is the first actionable one (iasa). This is Ultimate Frame Data's
#   numbering (checked on Little Mac: jab 1 out on 1, fair 10-12, fsmash 14-15, KO Uppercut 9-11, forward throw hit
#   15 / release 17 / 44 frames).
# - ATTACK(id, part, bone, damage, angle, kbg, fkb, bkb, size, x, y, z, x2, y2, z2, hitlag, sdi, ..., shield damage,
#   ..., situation mask, ..., collision_attr, sound level, sound attr, region) -> a hitbox; fkb is Melee's set knockback
#   (weightDepKb). An id given again replaces its box; AttackModule::clear(id) / clear_all end boxes. Extended boxes
#   (x2/y2/z2: a capsule) become spheres along the segment, no further apart than the radius. CATCH -> 'grab' boxes.
# - Offsets: Ultimate's are in the bone's own space (on "top", the fighter's origin: z forward, y up). The engine's
#   bone boxes read the data's z as the bone's x (hitboxes.js boneBox), so x and z trade places here. Bones are
#   indices into the model's skeleton (u_model.py keeps Ultimate's order); "top" is bone 0 (Trans, at rest in clips).
#   Sizes and offsets stay in Ultimate units: the engine scales boxes with the model.
# - Damage and knockback are Ultimate's raw numbers (the conversion to Melee terms is the calibration step, u_compare).
# - ev (game frames): ['body', 1 invincible / 2 intangible / 0] from WHOLE_HIT / HitModule::set_whole;
#   ['hitnode', bone, status] (one part intangible); ['armor', mode, value] from the NO_REACTION damage calls
#   (always: super armor; damage_power: heavy armor under that damage; normal: off); ['uflag', name, 1 | 0] for
#   WorkModule flags (the character's code reads them, as Melee's cmd vars); ['uset', name, value] for set_float /
#   set_int. Blocks that test the fighter kind (FIGHTER_KIND_KIRBY: Kirby's copy of the move) are skipped. The engine ignores kinds it doesn't know.
# - chargeFrame: FIGHTER_STATUS_ATTACK_FLAG_START_SMASH_HOLD. iasa: the motion list's cancel frame, when it has one.
# - Throws (game_extra.cpp, u_acmd_extra.py): ATTACK_ABS(THROW) -> throw (the launch), ATK_HIT_ABS(THROW) -> throwRelease;
#   their ATTACK boxes are catch-only (set_catch_only_all: only the fighter held) -> throwHits [{frame, damage,
#   angle, knockback, element}], the hit before the launch; the character's code applies them (gen-data keeps only its
#   KEEP fields, so this rides in the JSON for the character file). Also written: throws_ult.json (grabs, pummel, throws).
# - Intangibility from the motion list's transparency frames (getups, techs, ledge options) -> ['body', 2] / ['body', 0].
# - throws_ult.json: a grab's totalFrames is its first actionable frame (applyThrows uses it as the move's length).
# - Aerials: landing lag from fighter_param (landing_attack_air_frame_*); Ultimate has no L-cancel, so the
#   L-cancelled lag is the same. Autocancel: FIGHTER_STATUS_ATTACK_AIR_FLAG_ENABLE_LANDING on -> autoCancelBefore,
#   off -> autoCancelAfter.
import json, math, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import u_names                                   # noqa: E402
sys.path.insert(0, os.path.join(u_names.OS, 'ssbu-recomp', 'fighter_sdk', 'tools', 'brawl'))
import ssbh, prc                                 # noqa: E402
from motion_list import hash40                   # noqa: E402

fighter, out_path = sys.argv[1], sys.argv[2]
ROOT = os.path.join(HERE, '..', '..', 'work folder (temp files)', 'ultimate', fighter)
FROOT = os.path.join(ROOT, 'fighter', fighter)
MOTION, ROWS, LOCO, MOVES, SPEC = u_names.load(fighter)
BONES = [b['name'] for b in ssbh.load(os.path.join(FROOT, 'model', 'body', 'c00', 'model.nusktb'))[2]['bone_entries']]
BIDX = {b.lower(): i for i, b in enumerate(BONES)}
BIDX['top'] = 0

# ---------- scripts ----------
SRC = open(os.path.join(u_names.OS, 'ssbu-recomp', 'fighters', fighter, 'acmd', 'game.cpp'), encoding='utf-8').read()
SCRIPTS = {}
EXTRA = os.path.join(ROOT, 'data', 'game_extra.cpp')   # u_acmd_extra.py: the throws, which the first decompile refused
if os.path.exists(EXTRA): SRC += '\n' + open(EXTRA, encoding='utf-8').read()
# the decompiler's report: which game scripts exist and why one was refused
REFUSED = {hash40(x['name']): x.get('why', '') for x in json.load(open(os.path.join(u_names.OS, 'ssbu-recomp', 'fighters', 'tools_out',
           fighter + '_acmd.json')))['scripts'] if x['kind'] == 'game' and not x['ok']}
for m in re.finditer(r'^ACMD\(\w+, (\w+)\) \{\n(.*?)^\}', SRC, re.M | re.S):
    SCRIPTS[hash40(m.group(1))] = (m.group(1), m.group(2))

def args(s):
    out, depth, cur = [], 0, ''
    for ch in s:
        if ch in '([': depth += 1
        elif ch in ')]': depth -= 1
        if ch == ',' and depth == 0: out.append(cur.strip()); cur = ''
        else: cur += ch
    if cur.strip(): out.append(cur.strip())
    return out
def num(a):
    a = a.strip()
    if a == 'NIL': return None
    m = re.match(r'^L2CValue\((.*)\)\.as_number\(\)$', a)
    if m: a = m.group(1)
    try: return float(a.rstrip('f'))
    except ValueError: return a
def hname(a):
    m = re.match(r'hash40\("(.*)"\)', a); return m.group(1) if m else a

ELEMENT = {'collision_attr_normal': 'normal', 'collision_attr_fire': 'fire', 'collision_attr_elec': 'electric',
           'collision_attr_cutup': 'slash', 'collision_attr_ice': 'ice', 'collision_attr_sleep': 'sleep',
           'collision_attr_purple': 'darkness', 'collision_attr_bury': 'ground', 'collision_attr_bury_r': 'ground',
           'collision_attr_coin': 'coin', 'collision_attr_paralyze': 'electric',
           'collision_attr_rush': 'normal'}   # (rush: Rising Uppercut's pulling multi-hit; ultAttr keeps the original)
SOUND = {'COLLISION_SOUND_ATTR_PUNCH': 1, 'COLLISION_SOUND_ATTR_KICK': 2, 'COLLISION_SOUND_ATTR_CUTUP': 3}
LEVEL = {'ATTACK_SOUND_LEVEL_S': 0, 'ATTACK_SOUND_LEVEL_M': 1, 'ATTACK_SOUND_LEVEL_L': 2, 'ATTACK_SOUND_LEVEL_LL': 3}
BODY = {'HIT_STATUS_NORMAL': 0, 'HIT_STATUS_INVINCIBLE': 1, 'HIT_STATUS_XLU': 2, 'HIT_STATUS_OFF': 2}

def spheres(bone, size, p1, p2):
    """one sphere, or spheres along the capsule p1 -> p2; data x / z traded (see the header)"""
    pts = [p1]
    if p2 and all(v is not None for v in p2):
        n = max(1, math.ceil(math.dist(p1, p2) / max(size, 0.1)))
        pts = [tuple(p1[k] + (p2[k] - p1[k]) * i / n for k in range(3)) for i in range(n + 1)]
    return [dict(bone=bone, size=size, x=p[2], y=p[1], z=p[0]) for p in pts]

class Run:
    def __init__(s, name, body):
        s.name, s.cur, s.rates, s.boxes, s.open, s.ev, s.notes = name, 0.0, [(0.0, 1.0)], [], {}, [], set()
        s.flags_at, s.throw, s.release = {}, None, None
        s.parse(body)
    def g(s, f):   # anim frame -> game frames elapsed
        t, prev_f, prev_r = 0.0, 0.0, 1.0
        for at, r in s.rates[1:]:
            if at >= f: break
            t += (at - prev_f) / prev_r; prev_f, prev_r = at, r
        return t + (f - prev_f) / prev_r
    def gf(s): return int(round(s.g(s.cur)))
    def close(s, key):
        b = s.open.pop(key, None)
        if b: b['end'] = int(round(s.g(s.cur))) - 1
        if b and b['end'] >= b['start']: s.boxes.append(b)
    def parse(s, body):
        skip = []   # brace depths of blocks being skipped: a condition on another fighter's kind (Kirby's copy)
        depth = 0
        for raw in body.splitlines():
            ln = raw.strip()
            opens, closes = ln.count('{'), ln.count('}')
            if ln.startswith(('if', '} else')) and 'FIGHTER_KIND_' in ln and not skip: skip.append(depth)
            elif ln.startswith(('for', 'while')) and not skip: s.notes.add('loop')
            elif ln.startswith('if') and 'is_excute' not in ln and not skip: s.notes.add('condition')
            depth += opens - closes
            if skip and depth <= skip[-1]: skip.pop(); continue
            if skip: continue
            m = re.match(r'^([A-Za-z_:0-9]+)\((.*)\);$', ln)
            if not m: continue
            fn, a = m.group(1), args(m.group(2))
            if fn == 'frame': s.cur = float(num(a[1]))
            elif fn == 'wait': s.cur += float(num(a[1]))
            elif fn == 'FT_MOTION_RATE': s.rates.append((s.cur, float(num(a[1]))))
            elif fn == 'ATTACK':
                bone = BIDX.get(hname(a[3]).lower())
                if bone is None: s.notes.add('bone ' + hname(a[3])); bone = 0
                sit = a[29]
                h = dict(damage=num(a[4]), angle=int(num(a[5])), kbGrowth=num(a[6]), weightDepKb=num(a[7]), baseKb=num(a[8]),
                         element=ELEMENT.get(hname(a[33]), 'normal'), shieldDamage=num(a[21]),
                         sfx=SOUND.get(a[35], 1) | LEVEL.get(a[34], 0) << 5,
                         hitGrounded='G' in sit.split('MASK_')[-1], hitAirborne='A' in sit.split('MASK_')[-1], hitboxInteraction=3,
                         ultAttr=hname(a[33]), hitlag=num(a[16]), sdi=num(a[17]))
                if hname(a[33]) not in ELEMENT: s.notes.add('attr ' + hname(a[33]))
                key = ('hit', int(num(a[1])))
                s.close(key)
                s.open[key] = dict(id=key, start=s.gf(), sph=[dict(h, **p) for p in spheres(bone, num(a[9]), (num(a[10]), num(a[11]), num(a[12])), (num(a[13]), num(a[14]), num(a[15])))])
            elif fn == 'ATTACK_ABS' and a[1] == 'FIGHTER_ATTACK_ABSOLUTE_KIND_THROW':
                # (agent, kind, id, damage, angle, kbg, fkb, bkb, hitlag, ?, lr check, ?, ?, collision_attr, sound level, sound, region)
                s.throw = dict(damage=num(a[3]), angle=int(num(a[4])), kbGrowth=num(a[5]), weightDepKb=num(a[6]), baseKb=num(a[7]),
                               element=ELEMENT.get(hname(a[13]), 'normal'), ultAttr=hname(a[13]))
            elif fn == 'ATK_HIT_ABS' and a[1] == 'FIGHTER_ATTACK_ABSOLUTE_KIND_THROW':
                s.release = s.gf()
            elif fn == 'CATCH':
                bone = BIDX.get(hname(a[2]).lower(), 0)
                h = dict(damage=0, angle=0, kbGrowth=0, weightDepKb=0, baseKb=0, element='grab', shieldDamage=0, sfx=0,
                         hitGrounded='G' in a[11].split('MASK_')[-1], hitAirborne='A' in a[11].split('MASK_')[-1], hitboxInteraction=3)
                key = ('grab', int(num(a[1])))
                s.close(key)
                s.open[key] = dict(id=key, start=s.gf(), sph=[dict(h, **p) for p in spheres(bone, num(a[3]), (num(a[4]), num(a[5]), num(a[6])), (num(a[7]), num(a[8]), num(a[9])))])
            elif fn == 'AttackModule::set_catch_only_all' and a[1] == 'true':
                for k, b in s.open.items():
                    if k[0] == 'hit': b['catchOnly'] = True
            elif fn == 'AttackModule::clear_all':
                for k in [k for k in s.open if k[0] == 'hit']: s.close(k)
            elif fn == 'AttackModule::clear':
                s.close(('hit', int(num(a[1]))))
            elif fn in ('grab!', 'GrabModule::clear_all') or (fn == 'sv_module_access::grab' and 'CLEAR_ALL' in ln):
                for k in [k for k in s.open if k[0] == 'grab']: s.close(k)
            elif fn == 'AttackModule::set_size':
                key = ('hit', int(num(a[1])))
                if key in s.open:
                    b = s.open[key]; s.close(key)
                    s.open[key] = dict(b, start=s.gf(), sph=[dict(p, size=num(a[2])) for p in b['sph']])
            elif fn in ('WHOLE_HIT', 'HitModule::set_whole', 'HitModule::set_status_all'):
                st = next((BODY[x] for x in a if x in BODY), None)
                if st is not None: s.ev.append([s.gf(), 'body', st])
            elif fn == 'HIT_NODE':
                st = next((BODY[x] for x in a if x in BODY), 0)
                s.ev.append([s.gf(), 'hitnode', BIDX.get(hname(a[1]).lower(), 0), st])
            elif fn == 'sv_module_access::damage' and 'NO_REACTION' in ln:
                mode = a[2].replace('DAMAGE_NO_REACTION_MODE_', '').lower()
                s.ev.append([s.gf(), 'armor', mode, num(a[3])])
            elif fn in ('WorkModule::set_float', 'WorkModule::set_int'):
                s.ev.append([s.gf(), 'uset', a[2], num(a[1])])
            elif fn in ('WorkModule::on_flag', 'WorkModule::off_flag'):
                flag = a[1]; on = fn.endswith('on_flag')
                s.ev.append([s.gf(), 'uflag', flag, 1 if on else 0])
                s.flags_at.setdefault(flag, []).append((s.gf(), on))
        s.end_frame = s.cur

def windows(boxes, total):
    for b in boxes: b['end'] = min(b['end'], total)
    edges = sorted({b['start'] for b in boxes} | {b['end'] + 1 for b in boxes})
    out = []
    for a, z in zip(edges, edges[1:]):
        act = sorted([b for b in boxes if b['start'] <= a and b['end'] >= z - 1], key=lambda b: b['id'])
        if not act: continue
        hb = [h for b in act for h in b['sph']]
        if out and out[-1]['end'] == a - 1 and out[-1]['hitboxes'] == hb: out[-1]['end'] = z - 1
        else: out.append(dict(start=a, end=z - 1, hitboxes=hb))
    return out

# landing lag (fighter_param)
LAB = prc.labels(os.path.join(u_names.OS, 'deps', 'reference', 'param-labels', 'ParamLabels.csv'))
FP = {}
for row in prc.load(os.path.join(ROOT, 'fighter', 'common', 'param', 'fighter_param.prc')).root[1][0][1][1]:
    d = {LAB.get(k, hex(k)): v[1] for k, v in row[1]}
    if LAB.get(d.get('fighter_kind')) == 'fighter_kind_' + fighter: FP = d
AIR_LAND = dict(nair='n', fair='f', bair='b', uair='hi', dair='lw')

def xlu_ev(row):
    # the motion list's two transparency frames (getups, techs, ledge options): intangible from the first, normal again
    # on the second (Ultimate's tech in place: 1-20 from [1, 21])
    a, b = row.extra[0], row.extra[1]
    return [[a, 'body', 2], [b, 'body', 0]] if b else []
fd, report = {}, []
for name, src in MOVES.items():
    kind = next((k for k in (src if isinstance(src, list) else [src]) if k in ROWS), None)
    if not kind: continue
    row = ROWS[kind]
    anim = MOTION.get(kind)
    final = ssbh.load(os.path.join(FROOT, 'motion', 'body', 'c00', anim))[2]['final_frame_index'] if anim else 0
    sc = SCRIPTS.get(row.game)
    if not sc:
        why = REFUSED.get(row.game)
        report.append(('refused', '%s (%s): %s' % (name, kind, why)) if why is not None else ('none', name))
        if anim: fd[name] = dict(totalFrames=int(round(final)), iasa=row.extra[2] or None, hitFrames=[], ev=xlu_ev(row))
        continue
    r = Run(*sc)
    total = int(round(r.g(final)))
    e = dict(totalFrames=total, hitFrames=windows(r.boxes + [dict(b, end=total) for b in r.open.values()], total), ev=sorted(xlu_ev(row) + r.ev, key=lambda x: x[0]))
    cancel = row.extra[2]
    e['iasa'] = int(round(r.g(cancel))) if cancel else None
    if r.throw:
        e['throw'] = r.throw
        # the throw's own hit on the fighter held (set_catch_only_all: it hits no one else), before the launch
        co = [b for b in r.boxes if b.get('catchOnly')]
        if co:
            e['throwHits'] = [dict(frame=b['start'], **{x: b['sph'][0][x] for x in ('damage', 'angle', 'baseKb', 'kbGrowth', 'weightDepKb', 'element')}) for b in co]
            e['hitFrames'] = windows([b for b in r.boxes if not b.get('catchOnly')], total)
    if r.release: e['throwRelease'] = r.release
    hold = r.flags_at.get('FIGHTER_STATUS_ATTACK_FLAG_START_SMASH_HOLD')
    if hold: e['chargeFrame'] = hold[0][0]
    if name in AIR_LAND:
        lag = FP.get('landing_attack_air_frame_' + AIR_LAND[name])
        e['landingLag'] = e['lcancelledLandingLag'] = int(lag) if lag is not None else None
        fl = r.flags_at.get('FIGHTER_STATUS_ATTACK_AIR_FLAG_ENABLE_LANDING', [])
        e['autoCancelBefore'] = next((f for f, on in fl if on), None)
        e['autoCancelAfter'] = next((f for f, on in fl if not on), None)
    fd[name] = e
    if r.notes: report.append(('notes', '%s (%s): %s' % (name, sc[0], ', '.join(sorted(r.notes)))))
# uspec "custom": the user's own changes from their earlier build, laid over the Ultimate moves: strength fields box by
# box (below), timing fields replace the move's; hitbox placement and active frames stay Ultimate's.
CU = SPEC.get('custom')
if CU:
    t = open(os.path.join(HERE, '..', '..', CU['from']), encoding='utf-8').read()
    OLD = json.loads(t[t.index('= {') + 2:t.rindex('}') + 1])
    for k in CU['moves']:
        o, e = OLD.get(k), fd.get(k)
        if not o or not e: continue
        # box by box within a window, in order (Ultimate lists a move's boxes strongest first, as the old port does);
        # a box past the old window's count takes its last one; windows past the old move's count take its last window
        for i, w in enumerate(e['hitFrames']):
            ow = o['hitFrames'][min(i, len(o['hitFrames']) - 1)]['hitboxes']
            for j, h in enumerate(w['hitboxes']):
                h.update({f: ow[min(j, len(ow) - 1)][f] for f in CU['strength']}); h['custom'] = True
        e.update({f: o.get(f) for f in CU['timing']})
        e['hitFrames'] = [dict(w, end=min(w['end'], e['totalFrames'])) for w in e['hitFrames'] if w['start'] <= e['totalFrames']]
    print('custom (the user\'s build):', ', '.join(CU['moves']))
json.dump(fd, open(out_path, 'w'), indent=1)
# the grabs and throws table (throws_skinN.json's shape, framedata.js applyThrows): grab active frames and length,
# pummel damage, and each throw's launch (the same as its frame data entry's throw)
def first_box(e, grab):
    ws = [w for w in (e or {}).get('hitFrames', []) if any((h['element'] == 'grab') == grab for h in w['hitboxes'])]
    return ws, (ws[0]['hitboxes'][0] if ws else {})
TH = {}
for k in ('grab', 'dashgrab', 'pivotgrab'):
    ws, _ = first_box(fd.get(k), True)
    if fd.get(k): TH[k] = dict(firstActive=ws[0]['start'] if ws else None, lastActive=ws[-1]['end'] if ws else None,
                               totalFrames=fd[k]['iasa'] or fd[k]['totalFrames'], iasa=fd[k]['iasa'], damage=None, angle=361, element='grab',
                               baseKb=None, kbGrowth=100, weightDepKb=None)
ws, b = first_box(fd.get('pummel'), False)
TH['pummel'] = dict(firstActive=ws[0]['start'] if ws else None, lastActive=ws[-1]['end'] if ws else None, totalFrames=(fd.get('pummel') or {}).get('totalFrames'),
                    iasa=None, damage=b.get('damage'), angle=b.get('angle'), element=b.get('element', 'normal'), baseKb=b.get('baseKb'),
                    kbGrowth=b.get('kbGrowth'), weightDepKb=b.get('weightDepKb'))
for k in ('fthrow', 'bthrow', 'uthrow', 'dthrow'):
    t = (fd.get(k) or {}).get('throw')
    if t: TH[k] = dict(firstActive=None, lastActive=None, totalFrames=fd[k]['totalFrames'], iasa=fd[k]['iasa'], **{x: t[x] for x in ('damage', 'angle', 'element', 'baseKb', 'kbGrowth', 'weightDepKb')})
th_path = os.path.join(os.path.dirname(out_path), 'throws_ult.json')
json.dump(TH, open(th_path, 'w'), indent=1)
print('%d moves (%d with hitboxes) -> %s' % (len(fd), sum(1 for v in fd.values() if v and v['hitFrames']), out_path))
print('no game script (nothing scripted; e.g. rolls and getups take intangibility from params):',
      ', '.join(l for k, l in report if k == 'none'))
for head, kind in (('refused by the decompiler (need the lifted C or by hand):', 'refused'), ('parsed with notes:', 'notes')):
    print(head)
    for k, l in report:
        if k == kind: print('  ' + l)
