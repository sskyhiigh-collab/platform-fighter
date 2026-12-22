# Ultimate hurtboxes (vl.prc hit_data, via u_attrs.py's attributes_ult.json) -> src/characters/<id>-hurt.js, in HURT's
# shape (characters/hurtboxes.js): [bone, zone (0 low, 1 mid, 2 high), grabbable, ax, ay, az, bx, by, bz, radius].
#   py tools/ultimate-rip/u_hurt.py <fighter> <model .glb> <id> <CONST>
# bone: the node's place in the model's skin joints (rig.js byIdx for named bones). Offsets stay in the bone's own
# space (hurtboxes.js localToWorld takes them as they are: no axis swap, unlike hitboxes). Ultimate's hurtboxes have
# no grab flag: all are grabbable. hit_height_high / center / low -> zone 2 / 1 / 0.
import json, os, struct, sys
fighter, glb, cid, C = sys.argv[1:5]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
A = json.load(open(os.path.join(ROOT, 'work folder (temp files)', 'ultimate', fighter, 'data', 'attributes_ult.json')))
V = A['ult']['vl'] if 'vl' in A.get('ult', {}) else A['vl']
b = open(glb, 'rb').read(); j = json.loads(b[20:20 + struct.unpack_from('<I', b, 12)[0]])
joints = [j['nodes'][i]['name'].lower() for i in j['skins'][0]['joints']]
ZONE = {'hit_height_high': 2, 'hit_height_center': 1, 'hit_height_low': 0}
out = []
for h in V['hit_data']:
    if h['node_id'] not in joints: print('no bone', h['node_id']); continue
    out.append([joints.index(h['node_id']), ZONE.get(h['height'], 1), 1, h['offset1_x'], h['offset1_y'], h['offset1_z'], h['offset2_x'], h['offset2_y'], h['offset2_z'], h['size']])
p = os.path.join(ROOT, 'src', 'characters', cid + '-hurt.js')
open(p, 'w', encoding='utf-8').write('// %s\'s hurtboxes, from Ultimate\'s vl.prc hit_data by tools/ultimate-rip/u_hurt.py: don\'t edit by hand.\nexport const %s_HURT = %s;\n' % (fighter, C, json.dumps(out, separators=(',', ':'))))
print('%d hurtboxes -> %s' % (len(out), p))
