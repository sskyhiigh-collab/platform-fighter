# Regenerates a character's data modules from the JSON files in "work folder (temp files)".
#   py tools/gen-data.py <skin number> <id> <CONST> [folder]      e.g.  py tools/gen-data.py 6 pluto PLUTO "boy from pluto"
# Reads framedata_skinN.json (or framedata_skinN_1.json / framedataN_1.json), attributes_skinN_1.json (or
# attributes_skinN.json) and throws_skinN.json from the work folder (or a folder inside it) and writes
# src/characters/<id>-frames.js (<CONST>_FD) and, when the folder has the attribute files, src/characters/<id>-attrs.js
# (<CONST>_ATTR, <CONST>_THROWS). Empty (null) frame data entries are left out.
import json, os, sys

n, cid, C = sys.argv[1], sys.argv[2], sys.argv[3]
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
W = os.path.join(root, 'work folder (temp files)', *sys.argv[4:5])
load = lambda f: json.load(open(os.path.join(W, f), encoding='utf-8'))
has = lambda f: os.path.exists(os.path.join(W, f))
ATTR = next((f for f in ('attributes_skin%s_1.json' % n, 'attributes_skin%s.json' % n) if has(f)), None)
FDF = next(f for f in ('framedata_skin%s.json' % n, 'framedata_skin%s_1.json' % n, 'framedata%s_1.json' % n) if has(f))
KEEP = {'ev', 'totalFrames', 'iasa', 'hitFrames', 'chargeFrame', 'autoCancelBefore', 'autoCancelAfter', 'landingLag', 'lcancelledLandingLag', 'throw', 'throwRelease', 'projectiles', 'projectileHitboxes'}
BOX = ['bone', 'damage', 'size', 'x', 'y', 'z', 'angle', 'kbGrowth', 'weightDepKb', 'baseKb', 'element', 'shieldDamage', 'sfx', 'hitGrounded', 'hitAirborne', 'hitboxInteraction']
fd = {}
for k, v in load(FDF).items():
    if v is None: continue
    e = {f: v[f] for f in v if f in KEEP}
    e['hitFrames'] = [{'start': w['start'], 'end': w['end'], 'hitboxes': [{f: b[f] for f in BOX if f in b} for b in w['hitboxes']]} for w in v.get('hitFrames') or []]
    fd[k] = e
js = lambda o: json.dumps(o, separators=(',', ':'))
out = os.path.join(root, 'src', 'characters')
with open(os.path.join(out, cid + '-frames.js'), 'w', encoding='utf-8') as f:
    f.write('// Frame data for character index %s (skin%s), generated from "%s" by tools/gen-data.py.\n' % (n, n, FDF))
    f.write('// Edit the JSON and regenerate.\nexport const %s_FD = %s;\n' % (C, js(fd)))
if ATTR:
  with open(os.path.join(out, cid + '-attrs.js'), 'w', encoding='utf-8') as f:
    f.write('// Character index %s (skin%s): attributes and grabs/throws, generated from "%s" and "throws_skin%s.json"\n' % (n, n, ATTR, n))
    f.write('// by tools/gen-data.py (Melee units: see faFromAttr / applyThrows in fighter/framedata.js). Edit the JSON and regenerate.\n')
    f.write('export const %s_ATTR = %s;\nexport const %s_THROWS = %s;\n' % (C, js(load(ATTR)), C, js(load('throws_skin%s.json' % n))))
print('wrote %s-frames.js and %s-attrs.js (%d moves)' % (cid, cid, len(fd)))
