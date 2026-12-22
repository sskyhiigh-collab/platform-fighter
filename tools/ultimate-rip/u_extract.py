# Extracts one Ultimate fighter's files from the game's data.arc (13.0.5, read in place through OpenSmash's layered
# RomFS) into "work folder (temp files)/ultimate/<fighter>/", keeping the archive's own paths.
#   <OpenSmash venv python> tools/ultimate-rip/u_extract.py <fighter> [costumes, default 0-7]
#   e.g. ..\OpenSmash\deps\venv\Scripts\python.exe tools/ultimate-rip/u_extract.py littlemac
# The archive stores only hashes of paths, so names come from what the files themselves say:
#   - params: fighter/common/param/fighter_param.prc and fighter/<f>/param/vl.prc (fixed paths)
#   - motions: motion_list.bin's animation-file hashes, named through param-labels' motion_list/Labels.txt
#   - models: the usual model.* files per costume; textures named by the strings in model.numatb
# Reads OpenSmash's tools/arc.py and its fighter_sdk Python readers (OPENSMASH env, default ../OpenSmash).
import os, re, sys, zlib

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OS = os.environ.get('OPENSMASH') or os.path.normpath(os.path.join(ROOT, '..', 'OpenSmash'))
sys.path[:0] = [os.path.join(OS, 'tools'), os.path.join(OS, 'ssbu-recomp', 'fighter_sdk', 'tools', 'brawl')]
from arc import Arc                      # noqa: E402  (OpenSmash: layered RomFS -> data.arc)
from motion_list import MotionList       # noqa: E402

fighter = sys.argv[1]
costumes = [int(c) for c in sys.argv[2].split(',')] if len(sys.argv) > 2 else list(range(8))
OUT = os.path.join(ROOT, 'work folder (temp files)', 'ultimate', fighter)
LABELS = os.path.join(OS, 'deps', 'reference', 'param-labels', 'motion_list', 'Labels.txt')
MODEL_FILES = ['model.numdlb', 'model.numshb', 'model.nusktb', 'model.numatb', 'model.nuhlpb', 'model.numshexb',
               'model.xmb', 'model.adjb', 'model.nuanmb', 'model.nusrcmdlb']

def h40(s):
    b = s.lower().encode('ascii')
    return len(b) << 32 | (zlib.crc32(b) & 0xFFFFFFFF)

arc = Arc(os.path.join(OS, 'dump', 'modules', 'romfs.cfg'))
got, missing = [], []

def get(path, quiet=False):
    data = arc.get(path)
    if data is None:
        if not quiet:
            missing.append(path)
        return None
    dst = os.path.join(OUT, *path.split('/'))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(dst, 'wb') as f:
        f.write(data)
    got.append((path, len(data)))
    return data

# params
get('fighter/common/param/fighter_param.prc')
get('fighter/common/param/fighter_param_motion.prc')   # (per fighter: dodge intangibility, escape speeds)
get('fighter/common/param/common.prc')   # (shared by every fighter: dodge intangibility, shield, hitstun)
get('fighter/%s/param/vl.prc' % fighter)

# motions (shared by every costume: motion/body/c00)
mdir = 'fighter/%s/motion/body/c00/' % fighter
ml = get(mdir + 'motion_list.bin')
if ml:
    names = {}
    with open(LABELS, encoding='utf-8', errors='replace') as f:
        for line in f:
            n = line.strip()
            if n:
                names[h40(n)] = n
                names.setdefault(h40('c00' + n), 'c00' + n)   # labels may lack the costume prefix
    want = {a for r in MotionList(ml).rows for a in r.anims if a}
    unnamed = 0
    for a in sorted(want):
        if a in names:
            get(mdir + names[a], quiet=True) or missing.append(mdir + names[a])
        else:
            unnamed += 1
    print('motion_list: %d animation files, %d without a label' % (len(want), unnamed))

# models and their textures, per costume
for c in costumes:
    bdir = 'fighter/%s/model/body/c%02d/' % (fighter, c)
    for name in MODEL_FILES:
        get(bdir + name, quiet=True)
    matl = arc.get(bdir + 'model.numatb')
    if matl is None:
        print('c%02d: no model.numatb' % c)
        continue
    for tex in sorted(set(re.findall(rb'[A-Za-z0-9_\-#]{3,}', matl))):
        t = tex.decode()
        get(bdir + t + '.nutexb', quiet=True)

# articles (projectiles and props: fighter/<f>/model/<article>/c00), named from the scripts' ARTICLE_* kinds
# (OpenSmash's decompile: fighters/<f>/acmd/game.cpp and status/*.cpp), and their motion lists
FSRC = os.path.join(OS, 'ssbu-recomp', 'fighters', fighter)
arts = set()
for dp, _, fs in os.walk(FSRC):
    for fn in fs:
        if fn.endswith('.cpp'):
            arts |= set(re.findall(r'ARTICLE_([A-Z0-9]+)\b', open(os.path.join(dp, fn), encoding='utf-8', errors='replace').read()))
arts = sorted(a.lower() for a in arts if not a.startswith('OPE'))
for a in arts:
    adir = 'fighter/%s/model/%s/c00/' % (fighter, a)
    n0 = len(got)
    for name in MODEL_FILES:
        get(adir + name, quiet=True)
    matl = arc.get(adir + 'model.numatb')
    if matl is not None:
        for tex in sorted(set(re.findall(rb'[A-Za-z0-9_\-#]{3,}', matl))):
            get(adir + tex.decode() + '.nutexb', quiet=True)
    am = 'fighter/%s/motion/%s/c00/' % (fighter, a)
    aml = get(am + 'motion_list.bin', quiet=True)
    try: arows = MotionList(aml).rows if aml and ml else []
    except ValueError: arows = []   # (some articles' lists have a shorter row: their motions are skipped, the models are what's used)
    if arows:
        for an in sorted({x for r in arows for x in r.anims if x}):
            if an in names:
                get(am + names[an], quiet=True)
    print('article %-20s %d files' % (a, len(got) - n0))

# sound banks -> sound/<bank>.nus3audio (u_sounds.py's folder)
def sget(cands, name):
    for c in cands:
        d = arc.get(c)
        if d is not None:
            dst = os.path.join(OUT, 'sound', name)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            open(dst, 'wb').write(d); got.append((c, len(d))); return True
    missing.append(cands[0]); return False
for bank, dirs in [('se_%s', ['fighter']), ('vc_%s', ['fighter_voice']), ('vc_%s_cheer', ['fighter_voice', 'fighter'])]:
    b = bank % fighter
    for ext in ('.nus3audio', '.nus3bank'):
        sget(['sound/bank/%s/%s%s' % (d, b, ext) for d in dirs], b + ext)

total = sum(n for _, n in got)
print('%d files, %.1f MB -> %s' % (len(got), total / 1e6, OUT))
if missing:
    print('missing (%d):' % len(missing))
    for m in missing:
        print('  ' + m)
