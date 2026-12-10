# A static Collada mesh (one <triangles> set, VERTEX/NORMAL/TEXCOORD, one diffuse texture) to a .glb, Z-up -> Y-up.
# Skinning is dropped: the mesh is taken in its bind shape (fine for single-bone props like TF2's ammo packs).
#   py tools/props/dae2glb.py <in.dae> <texture.png> <out.glb> [scale] [yup]   (yup: the file is already Y-up)
import sys, os, re, struct, json, xml.etree.ElementTree as ET
src, tex, out = sys.argv[1:4]; scale = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
yup = len(sys.argv) > 5 and sys.argv[5] == 'yup'
ns = {'c': 'http://www.collada.org/2005/11/COLLADASchema'}
root = ET.parse(src).getroot()
mesh = root.find('.//c:geometry/c:mesh', ns)
arrays = {s.get('id'): ([float(v) for v in s.find('c:float_array', ns).text.split()], int(s.find('.//c:accessor', ns).get('stride'))) for s in mesh.findall('c:source', ns)}
vsrc = mesh.find('c:vertices/c:input[@semantic="POSITION"]', ns).get('source')[1:]
tri = mesh.find('c:triangles', ns)
ins = {i.get('semantic'): (int(i.get('offset')), i.get('source')[1:]) for i in tri.findall('c:input', ns)}
stride = max(o for o, _ in ins.values()) + 1
p = [int(v) for v in tri.find('c:p', ns).text.split()]
P, Ps = arrays[vsrc]; N, Ns = arrays[ins['NORMAL'][1]]; T, Ts = arrays[ins['TEXCOORD'][1]]
pos, nor, uv, idx, seen = [], [], [], [], {}
for k in range(0, len(p), stride):
  key = (p[k + ins['VERTEX'][0]], p[k + ins['NORMAL'][0]], p[k + ins['TEXCOORD'][0]])
  if key not in seen:
    a, b, c = key; seen[key] = len(pos) // 3
    x, y, z = P[a * Ps:a * Ps + 3]; pos += [x * scale, y * scale, z * scale] if yup else [x * scale, z * scale, -y * scale]
    x, y, z = N[b * Ns:b * Ns + 3]; nor += [x, y, z] if yup else [x, z, -y]
    u, v = T[c * Ts:c * Ts + 2]; uv += [u, 1 - v]
  idx.append(seen[key])
png = open(tex, 'rb').read()
def pad(b, c=b'\0'): return b + c * (-len(b) % 4)
bufs = [struct.pack('<%df' % len(pos), *pos), struct.pack('<%df' % len(nor), *nor), struct.pack('<%df' % len(uv), *uv), struct.pack('<%dI' % len(idx), *idx), png]
views, off, blob = [], 0, b''
for i, b in enumerate(bufs):
  v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(b)}
  if i < 3: v['target'] = 34962
  elif i == 3: v['target'] = 34963
  views.append(v); b = pad(b); blob += b; off += len(b)
n = len(pos) // 3
mn = [min(pos[i::3]) for i in range(3)]; mx = [max(pos[i::3]) for i in range(3)]
gl = {'asset': {'version': '2.0', 'generator': 'dae2glb.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': os.path.splitext(os.path.basename(out))[0]}],
  'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2}, 'indices': 3, 'material': 0}]}],
  'materials': [{'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 0.8}}],
  'textures': [{'source': 0, 'sampler': 0}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987}], 'images': [{'bufferView': 4, 'mimeType': 'image/png'}],
  'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': n, 'type': 'VEC3', 'min': mn, 'max': mx}, {'bufferView': 1, 'componentType': 5126, 'count': n, 'type': 'VEC3'},
    {'bufferView': 2, 'componentType': 5126, 'count': n, 'type': 'VEC2'}, {'bufferView': 3, 'componentType': 5125, 'count': len(idx), 'type': 'SCALAR'}],
  'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
js = pad(json.dumps(gl).encode(), b' ')
with open(out, 'wb') as f:
  f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
  f.write(struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)
print(n, 'verts', len(idx) // 3, 'tris; bounds', [round(v, 3) for v in mn], [round(v, 3) for v in mx])
