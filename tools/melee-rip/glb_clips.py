# Copy animations from one glb into another, renamed, their channels matched to the target's nodes by name (both rips of
# the same fighter's skeleton); a clip of the same new name in the target is replaced:
#   py glb_clips.py <from.glb> <into.glb> old=new [old=new ...]
import sys, json, struct
def load(p):
    b = open(p, 'rb').read(); l = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + l]); o = 20 + l + 8
    return j, bytearray(b[o:o + j['buffers'][0]['byteLength']])
S, sb = load(sys.argv[1]); T, tb = load(sys.argv[2]); REN = dict(a.split('=') for a in sys.argv[3:])
TN = {n['name']: i for i, n in enumerate(T['nodes']) if 'name' in n}
T['animations'] = [a for a in T['animations'] if a['name'] not in REN.values()]
def copy_acc(i):
    a = dict(S['accessors'][i]); v = S['bufferViews'][a['bufferView']]
    data = sb[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
    while len(tb) % 4: tb.append(0)
    nv = dict(v, byteOffset=len(tb)); nv.pop('byteStride', None) if not v.get('byteStride') else None; tb.extend(data)
    T['bufferViews'].append(nv); a['bufferView'] = len(T['bufferViews']) - 1; T['accessors'].append(a); return len(T['accessors']) - 1
for a in S['animations']:
    if a['name'] not in REN: continue
    cache = {}; sm = []
    for s in a['samplers']:
        for k in ('input', 'output'):
            if s[k] not in cache: cache[s[k]] = copy_acc(s[k])
        sm.append({'input': cache[s['input']], 'output': cache[s['output']], 'interpolation': s.get('interpolation', 'LINEAR')})
    ch = [{'sampler': c['sampler'], 'target': {'node': TN[S['nodes'][c['target']['node']]['name']], 'path': c['target']['path']}} for c in a['channels']]
    T['animations'].append({'name': REN[a['name']], 'channels': ch, 'samplers': sm}); print('copied', a['name'], '->', REN[a['name']], len(ch), 'channels')
while len(tb) % 4: tb.append(0)
T['buffers'][0]['byteLength'] = len(tb)
js = json.dumps(T, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
open(sys.argv[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(tb)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(tb), 0x004E4942) + bytes(tb))
