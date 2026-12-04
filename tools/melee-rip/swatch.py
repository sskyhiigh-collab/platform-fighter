import json, struct, glob, os, io
import numpy as np
from PIL import Image
def imgs(p):
    b = open(p, 'rb').read(); jl = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + jl]); bin0 = 20 + jl + 8; out = []
    for im in j.get('images', []):
        v = j['bufferViews'][im['bufferView']]; o = bin0 + v.get('byteOffset', 0)
        out.append(np.asarray(Image.open(io.BytesIO(b[o:o + v['byteLength']])).convert('RGBA')).astype(float) / 255)
    mats = [m['pbrMetallicRoughness'].get('baseColorFactor') for m in j['materials'] if 'baseColorTexture' not in m['pbrMetallicRoughness']]
    return out, mats
out = {}
R = 'work folder (temp files)/melee'
for id in sorted(os.listdir(R)):
    d = os.path.join(R, id)
    if not os.path.isdir(d): continue
    base, bm = imgs(os.path.join(d, id + '.glb'))
    for p in sorted(glob.glob(os.path.join(d, id + '-*.glb'))):
        n = os.path.basename(p)[:-4]
        if n.endswith('-anims'): continue
        im, mm = imgs(p); px = []
        for a, b0 in zip(im, base):
            if a.shape != b0.shape: continue
            dif = np.abs(a[..., :3] - b0[..., :3]).sum(-1); m = (dif > 0.25) & (a[..., 3] > 0.5)
            if m.any(): px.append(a[..., :3][m])
        for x, y in zip(mm, bm):
            if x and y and sum(abs(p - q) for p, q in zip(x[:3], y[:3])) > 0.25: px.append(np.array([x[:3]] * 400))
        if not px: continue
        c = np.concatenate(px).mean(0); out[n] = '%02x%02x%02x' % tuple(int(min(1, x) * 255) for x in c)
print(out)
json.dump(out, open(os.path.join(R, 'swatches.json'), 'w'), indent=0)
