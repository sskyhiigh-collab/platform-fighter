# Star Fox Assault: NUDC models + NUTC textures -> one .glb (each NUDC block a mesh node, textures embedded as PNG).
#   py sfa2glb.py <out.glb> <model file> [<texture file>...] [--scale S] [--only i,j,...]
# Model / texture files: nud_pack_XX.pac / tex_pack_XX.nut from the disc root, or any file holding NUDC / NUTC blocks.
# Coordinates: SFA is y-up like glTF; positions are scaled by --scale (default 1).
import sys, struct, json, io, os
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nudc, nut

def read(spec):
    # 'file' or 'file@N' (entry N of an .fpc archive: u32 count, u32 offsets; models and textures come in pairs there)
    if '@' in spec:
        p, n = spec.rsplit('@', 1); d = open(p, 'rb').read(); c = struct.unpack_from('>I', d, 0)[0]
        offs = [struct.unpack_from('>I', d, 4 + 4 * i)[0] for i in range(c)] + [len(d)]; n = int(n)
        return d[offs[n]:offs[n + 1]]
    return open(spec, 'rb').read()

def load_textures(paths):
    T = {}
    for p in paths:
        d = read(p); i = d.find(b'NUTC')
        while i >= 0:
            try:
                for e in nut.entries(d, i):
                    if e['gid'] is not None and e['gid'] not in T: T[e['gid']] = (d, e)
            except Exception as ex: print('nut skip', p, hex(i), ex)
            i = d.find(b'NUTC', i + 4)
    return T

def build(model_path, tex_paths, scale=1.0, only=None, skip_fail=True, skin=None):   # skin(bi, sk, d, b, src): per vertex (joints, weights) (pilot2glb.py)
    d = read(model_path)
    TEX = load_textures(tex_paths)
    bins, views, accs, meshes, nodes, mats, images, textures, samplers = bytearray(), [], [], [], [], [], [], [], []
    matIx, fails = {}, []
    def view(b, target=None):
        while len(bins) % 4: bins.append(0)
        views.append({'buffer': 0, 'byteOffset': len(bins), 'byteLength': len(b), **({'target': target} if target else {})}); bins.extend(b); return len(views) - 1
    def acc(arr, typ, comp=5126, target=34962, mm=False):
        v = view(arr.tobytes(), target); a = {'bufferView': v, 'componentType': comp, 'count': len(arr), 'type': typ}
        if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a); return len(accs) - 1
    def material(h):
        key = (h['tex'], h['flags'], h['bm'], h.get('layer', 0), h.get('env', False), tuple(h.get('scroll') or ()))
        if key in matIx: return matIx[key]
        m = {'name': 'm%08x' % (h['tex'] or 0), 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1, 'baseColorFactor': [*[min(1, c / 0.8) for c in h['diffuse']], 1]}, 'extras': {'flags': h['flags'], 'tex': h['tex'], 'bm': h['bm'], 'layer': h.get('layer', 0), 'env': h.get('env', False), **({'scroll': h['scroll']} if h.get('scroll') else {})}}
        if h['tex'] in TEX:
            td, e = TEX[h['tex']]
            try:
                img = nut.decode(td, e); buf = io.BytesIO(); Image.fromarray(img, 'RGBA').save(buf, 'PNG')
                m['extras']['amin'] = int(img[..., 3].min())   # (the texture's least alpha: 255 opaque, 0 a cut-out, between: a soft overlay)
                images.append({'bufferView': view(buf.getvalue()), 'mimeType': 'image/png'})
                textures.append({'source': len(images) - 1, 'sampler': 0}); m['pbrMetallicRoughness']['baseColorTexture'] = {'index': len(textures) - 1}
                if h['blend']: m['alphaMode'] = 'BLEND'; m['extras']['blend'] = h['blend']   # (shadow / cloud-shadow overlays)
                elif not h.get('layer') and not h.get('env') and img[..., 3].min() < 250: m['alphaMode'] = 'MASK'; m['alphaCutoff'] = 0.5; m['doubleSided'] = True
            except Exception as ex: print('tex fail', hex(h['tex']), e['fmt'], ex)
        mats.append(m); matIx[key] = len(mats) - 1; return matIx[key]
    for bi, b in enumerate(nudc.find_all(d)):
      if only is not None and bi not in only: continue
      prims = []
      for sk in range(nudc.count(d, b)):   # (each submesh: its own material and display list)
          try: h, P, N, C, T, tris, na = nudc.mesh(d, b, sk)
          except Exception as ex: fails.append((bi, sk, str(ex))); continue
          if not tris: continue
          has_n = bool(N); has_c = bool(C); nuv = len(T)
          vmap, pos, nrm, col, idx, src = {}, [], [], [], [], []
          uvs = [[] for _ in range(nuv)]
          for t in tris:
              for v in t:
                  if v not in vmap:
                      vmap[v] = len(pos); k = 0; src.append(v[0])
                      pos.append(P[v[k]]); k += 1
                      if has_n: nrm.append(N[v[k]]); k += 1
                      if has_c: col.append(C[v[k]]); k += 1
                      for j in range(nuv):   # (a layer listed with no uvs of its own takes layer 0's)
                          L = T[j] if T[j] else T[0]; ix = v[k + j] if T[j] else v[k]
                          uvs[j].append(L[ix] if ix < len(L) else (0.0, 0.0))
                  idx.append(vmap[v])
          pa = np.array(pos, np.float32) * scale
          attrs = {'POSITION': acc(pa, 'VEC3', mm=True)}
          if has_n:
              na_ = np.array(nrm, np.float32); na_ /= np.maximum(1e-6, np.linalg.norm(na_, axis=1, keepdims=True)); attrs['NORMAL'] = acc(na_, 'VEC3')
          if has_c:   # GX vertex colours; on lit submeshes 0x80 is full brightness (scale 2), on unlit ones (the sky) as they are
              ca = np.array(col, np.float32) / 255
              if h['lit']: ca[:, :3] = np.minimum(1, ca[:, :3] * 2)
              attrs['COLOR_0'] = acc(ca, 'VEC4')
          if skin:
              J, W = skin(bi, sk, d, b, src)
              attrs['JOINTS_0'] = acc(np.array(J, np.uint16), 'VEC4', 5123); attrs['WEIGHTS_0'] = acc(np.array(W, np.float32), 'VEC4')
          ia = acc(np.array(idx, np.uint32), 'SCALAR', 5125, 34963)
          uvacc = {}
          # one primitive per texture layer, each on its own uv set: the first opaque (or a lone overlay), the rest blended
          # over it. A layer with flags bits 0x300 (0x181, 0x281, 0x500) is a reflection map: extras.env, drawn sphere-mapped
          # from the normals in the game (MeshMatcapMaterial), its uvs unused.
          for j, l in enumerate(h['layers'] or [None]):
              hl = dict(h)
              if l: hl.update(tex=l['tex'], bm=l['bm'], overenv=False, layer=j, env=bool(l['flags'] & 0x300), scroll=l.get('scroll'))
              hl['blend'] = int(hl['bm'][:2], 16) if hl['bm'] else 0
              pa_ = dict(attrs)
              if nuv:
                  u = l['uv'] if l and l['uv'] < nuv else min(j, nuv - 1)   # (the layer's own uv set: material entry +0x19)
                  if u not in uvacc: uvacc[u] = acc(np.array(uvs[u], np.float32), 'VEC2')
                  pa_['TEXCOORD_0'] = uvacc[u]
              prims.append({'attributes': pa_, 'indices': ia, 'material': material(hl)})
      if not prims: continue
      meshes.append({'name': 'nudc%d' % bi, 'primitives': prims}); nodes.append({'name': 'nudc%d' % bi, 'mesh': len(meshes) - 1, 'extras': {'sphere': [x * scale for x in h['sphere']]}})
    if images: samplers.append({'wrapS': 10497, 'wrapT': 10497, 'magFilter': 9729, 'minFilter': 9987})
    g = {'asset': {'version': '2.0', 'generator': 'sfa2glb'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
         'materials': mats, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(bins)}]}
    if images: g.update(images=images, textures=textures, samplers=samplers)
    return g, bytes(bins), fails

def write_glb(path, g, bins):
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); bins += b'\0' * (-len(bins) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bins)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bins), 0x004E4942) + bins
    open(path, 'wb').write(out); return len(out)

if __name__ == '__main__':
    a = sys.argv[1:]; scale = 1.0; only = None
    if '--scale' in a: i = a.index('--scale'); scale = float(a[i + 1]); del a[i:i + 2]
    if '--only' in a: i = a.index('--only'); only = set(int(x) for x in a[i + 1].split(',')); del a[i:i + 2]
    g, b, fails = build(a[1], a[2:], scale, only)
    n = write_glb(a[0], g, b)
    print('wrote', a[0], n, 'meshes', len(g['meshes']), 'fails', len(fails), fails[:4])
