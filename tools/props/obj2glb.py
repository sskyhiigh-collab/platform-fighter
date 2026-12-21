# A static Wavefront .obj (v / vt / vn, triangles or polygons, one texture) to a .glb, Y-up as written.
#   py tools/props/obj2glb.py <in.obj> <texture.png> <out.glb> [scale]
import sys, os, struct, json
src, tex, out = sys.argv[1:4]; scale = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
V, VT, VN, pos, nor, uv, idx, seen = [], [], [], [], [], [], [], {}
for ln in open(src, encoding='utf-8', errors='replace'):
  t = ln.split()
  if not t: continue
  if t[0] == 'v': V.append([float(x) for x in t[1:4]])
  elif t[0] == 'vt': VT.append([float(x) for x in t[1:3]])
  elif t[0] == 'vn': VN.append([float(x) for x in t[1:4]])
  elif t[0] == 'f':
    corners = []
    for c in t[1:]:
      p = (c.split('/') + ['', ''])[:3]; key = tuple(int(x) if x else 0 for x in p)
      if key not in seen:
        a, b, n = key; seen[key] = len(pos) // 3
        pos += [x * scale for x in V[a - 1]]; nor += VN[n - 1] if n else [0, 1, 0]
        u, v = VT[b - 1] if b else (0, 0); uv += [u, 1 - v]
      corners.append(seen[key])
    for k in range(1, len(corners) - 1): idx += [corners[0], corners[k], corners[k + 1]]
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
gl = {'asset': {'version': '2.0', 'generator': 'obj2glb.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': os.path.splitext(os.path.basename(out))[0]}],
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
