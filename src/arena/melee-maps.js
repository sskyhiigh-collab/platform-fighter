// Melee-themed arena maps: FPS-style layouts blocked out from basic shapes, sized for their player counts, then dressed
// as the Melee stages: surfaces use each stage's own textures (models/arena/melee-<stage>-materials.glb, ripped by
// tools/melee-rip/mstagetex.py, one named quad per texture) mapped in world space, and a few parts are the stages' own
// models (models/arena/melee-<stage>.glb, tools/melee-rip/mstage.py: one node per stage joint, g<GObj>_j<joint>, in
// Melee units), such as the backdrops and Whispy Woods. Each map is built on first use, far from the others, into the
// shared collision world; arena/map.js swaps it in. The blockout collides at once (only decoration waits on a model).
//   Battlefield (2-8): a floating ruin deck. A raised dais in the middle under Melee's three platforms, a bunker with a
//     roof at each end, cover walls and pillars on the flanks, jump pads up to the top platform.
//   Final Destination (2-4): a small octagon, flat but for a raised ledge each side (with a health pack).
//   Yoshi's Story (2): a papercraft duel board: a hill in the middle under three platforms, cardboard crates, Randall the
//     cloud looping round it (randall.js).
//   Dreamland 64 (8-16, teams): floating islands in Dreamland's own textures, under an original Kirby-style sky. A base island at each end (a fort), a middle
//     island with Whispy Woods (whispy.js: he blows toward the busier side) between scaffold platforms, two lanes of
//     small islands between, flank islands reached by jump pads.
//   Pokémon Stadium (8-16, teams): floating platforms inside the stadium (its outer section from the stage model, scaled
//     up to wrap round). The stage on its own in the middle, a team platform each end with a fort, low and high bridges.
// Maps carry hills (King of the Hill spots), bases (a team's flag spot) and teamSpawns for the arena gametypes.
import * as THREE from 'three';
import { camera, scene } from '../core/renderer.js';
import { addMeshCollider, addPlatform, buildCollision, triTotal } from '../world/collision.js';
import { brighten, loadGlb } from '../fighter/rig.js';
import { loadBg, battlefieldBg, finalDestinationBg } from './melee-bg.js';
import { brawlBg } from './brawl-bg.js';
import { whispy, whispyFrame } from './whispy.js';
import { randall, randallFrame } from './randall.js';
import { ammoPack, packY, snapAmmo } from './ammo.js';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { metal, metalEnv, pbrMaps, floorRing, flicker, lightPool, captureEnv, bakeLight } from './research-look.js';

// ---------- materials: a stage texture by name, tinted, tile metres per repeat (mapped in world space) ----------
const lam = (color, tex, tile = 4) => { const m = new THREE.MeshLambertMaterial({ color }); m.userData.tex = tex; m.userData.tile = tile; return m; };
// a band: the texture once over a face h metres tall whose top edge is at local y `top`, repeating sideways every h * aspect
// metres (the texture's own width / height), the right way up (glTF textures load with flipY off)
const band = (tex, h, top, aspect = 1, color = 0xffffff) => { const m = lam(color, tex, 1); m.userData.rep = [1 / (h * aspect), -1 / h]; m.userData.off = [0, top / h]; return m; };
const glow = (color, tex, tile = 2) => { const m = new THREE.MeshBasicMaterial({ color }); m.userData.tex = tex; m.userData.tile = tile; return m; };
// World-space box mapping (as Red Mesa's): each triangle takes the two axes across its facing
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _bv = new THREE.Vector3();
function worldUV(m, tile) {
  let g = m.geometry; if (g.index) { g = g.toNonIndexed(); m.geometry = g; }
  m.updateMatrix(); const S = 1 / tile, p = g.attributes.position, uv = new Float32Array(p.count * 2), w = [], l = [];
  const mats = [].concat(m.material), groups = g.groups.length ? g.groups : [{ start: 0, count: p.count, materialIndex: 0 }];
  g.computeBoundingBox(); const bb = g.boundingBox;
  for (const gr of groups) {
    const f = (mats[gr.materialIndex] || mats[0]).userData.uvf;
    for (let i = gr.start; i < gr.start + gr.count; i += 3) {
      for (let k = 0; k < 3; k++) { l[k] = new THREE.Vector3().fromBufferAttribute(p, i + k); w[k] = l[k].clone().applyMatrix4(m.matrix); }
      const q = f ? l : w;   // (a material's own mapping works in the mesh's local space; the default in world space)
      _n.crossVectors(_a.subVectors(q[1], q[0]), _b.subVectors(q[2], q[0]));
      const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z), face = ay >= ax && ay >= az ? 'y' : ax >= az ? 'x' : 'z';
      for (let k = 0; k < 3; k++) {
        const v = q[k], j = (i + k) * 2;
        if (f) { const t = f(v, face, bb); uv[j] = t[0]; uv[j + 1] = t[1]; }
        else if (face === 'y') { uv[j] = v.x * S; uv[j + 1] = v.z * S; } else if (face === 'x') { uv[j] = v.z * S; uv[j + 1] = v.y * S; } else { uv[j] = v.x * S; uv[j + 1] = v.y * S; }
      }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
// the textures, onto every material that names one
function loadTextures(M, file) {
  loadGlb('models/arena/' + file, g => {
    const maps = {}; g.scene.traverse(o => { if (o.isMesh && o.material.map) { const t = o.material.map; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; brighten(o.material); maps[o.name] = t; } });
    M.tex = Object.assign(M.tex || {}, maps);   // (every texture of the pack, by name: horde.js's doors use one no surface does)
    M.group.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m.userData.tex && maps[m.userData.tex] && !m.map) {
      let t = maps[m.userData.tex];
      if (m.userData.rep) { t = t.clone(); t.repeat.set(...m.userData.rep); if (m.userData.off) t.offset.set(...m.userData.off); if (m.userData.mirror) t.wrapS = THREE.MirroredRepeatWrapping; t.needsUpdate = true; }   // its own repeat (a side band fitted to its height; -y: the right way up)
      if (m.userData.wrap) { t = t.clone(); t.wrapS = t.wrapT = m.userData.wrap === 'clamp' ? THREE.ClampToEdgeWrapping : THREE.MirroredRepeatWrapping; t.needsUpdate = true; }   // (Melee's own wrap: mirrored, or clamped to one copy)
      m.map = t; m.needsUpdate = true;
      if (m.userData.pbr) pbrMaps(m, t);   // (research-look.js: normal and roughness maps from the texture)
    } });
  }, () => console.info(file + ' not loaded'));
}

// Small detail parts (trims, ribs, beams, LEDs: hundreds of them) batched per material into one mesh each: no
// colliders, a few draw calls. box() as box(); done() adds the meshes.
function batcher(M) {
  const B = new Map();
  return {
    box(x, y0, z, w, h, d, mat, ry = 0) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y0 + h / 2, z); m.rotation.y = ry;
      worldUV(m, mat.userData.tile || 4); m.updateMatrix(); m.geometry.applyMatrix4(m.matrix); m.geometry.clearGroups();
      if (!B.has(mat)) B.set(mat, []); B.get(mat).push(m.geometry);
    },
    done() {
      for (const [mat, gs] of B) { const m = new THREE.Mesh(BufferGeometryUtils.mergeBufferGeometries(gs), mat); m.castShadow = m.receiveShadow = !mat.isMeshBasicMaterial; M.group.add(m); }
      B.clear();
    },
  };
}
// ---------- blockout shapes (local metres; y0 the bottom) ----------
function add(M, m, col, tile) {
  worldUV(m, tile); m.castShadow = m.receiveShadow = true; m.userData.col = col; M.group.add(m);
  if (col) { M.group.updateMatrixWorld(true); addMeshCollider(m); }
  return m;
}
const tileOf = mat => { const l = [].concat(mat); return l[Math.min(2, l.length - 1)].userData.tile || 4; };
// a box: centre x, z; size w (x), h (y), d (z); turned ry. mat: one material, or [sides, top]
function box(M, x, y0, z, w, h, d, mat, col = true, ry = 0) {
  const mats = Array.isArray(mat) ? [mat[0], mat[0], mat[1], mat[0], mat[0], mat[0]] : mat;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats); m.position.set(x, y0 + h / 2, z); m.rotation.y = ry;
  return add(M, m, col, tileOf(mat));
}
// a cylinder (n sides, a flat side facing each axis when n is a multiple of 4), top at y0 + h, bottom radius r0. mat: one, or [sides, top]
function cyl(M, x, y0, z, r, h, n, mat, col = true, r0 = r) {   // (mat [sides, top, bottom]: the bottom is the sides' unless given)
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r0, h, n), Array.isArray(mat) ? [mat[0], mat[1], mat[2] || mat[0]] : mat);
  m.position.set(x, y0 + h / 2, z); m.rotation.y = Math.PI / n; return add(M, m, col, tileOf(mat));
}
// a ramp from (x0, y0, z0) up h metres to (x1, y0 + h, z1), w wide
function ramp(M, x0, z0, x1, z1, y0, h, w, mat) {
  // a solid wedge down to y0 (a slab left a low gap under it that players walked into and clipped through): the slope,
  // its two sides, the back wall under the high end and the floor. The slope runs 0.05 past each end, so it laps onto
  // the floor and the landing.
  const L = Math.hypot(x1 - x0, z1 - z0), hw = w / 2, e = 0.05;
  const A = [-hw, 0, -e], B = [hw, 0, -e], C = [hw, h, L + e], D = [-hw, h, L + e], E = [hw, 0, L + e], Fv = [-hw, 0, L + e];
  const tris = [A, C, B, A, D, C, B, C, E, A, Fv, D, Fv, E, C, Fv, C, D, A, B, E, A, E, Fv];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3)); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(tris.length * 2), 2));
  const m = new THREE.Mesh(g, [].concat(mat)[0]);
  m.rotation.y = Math.atan2(x1 - x0, z1 - z0); m.position.set(x0, y0, z0);
  return add(M, m, true, tileOf(mat));
}
// a soft platform (drop through it, jump up through it): top at y
function soft(M, x, y, z, w, d, mat, th = 0.4) {
  box(M, x, y - th, z, w, th, d, mat, false);
  addPlatform(M.o.x + x, M.o.y + y, M.o.z + z, w / 2, d / 2, 0);
}
// a floating island: a grass-topped slab (top y 0), its sides, a tapered underside (decoration)
function island(M, x, z, r, T, n = 16) {
  cyl(M, x, -1.2, z, r, 1.2, n, T.ledge ? [T.side, T.grass, T.ledge] : [T.side, T.grass]);
  cyl(M, x, -1.2 - r * 0.8, z, r * 0.94, r * 0.8, n, T.under, false, r * 0.15);
}
// a glowing edge strip (no collision)
const trim = (M, x, y, z, w, d, mat) => box(M, x, y, z, w, 0.06, d, mat, false);
// Jump pads (as Foundry's): stepping on one throws you to `to`, apexing `arc` metres above the higher end
const padGeo = new THREE.CylinderGeometry(1.2, 1.35, 0.16, 20);
function pad(M, x, y, z, to, arc) {
  const c = M.padColor, mat = new THREE.MeshBasicMaterial({ color: c }), beamMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  const m = new THREE.Mesh(padGeo, mat); m.position.set(x, y + 0.08, z); M.group.add(m);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 3, 20, 1, true), beamMat); b.position.set(x, y + 1.5, z); M.group.add(b);
  M.pads.push({ x: M.o.x + x, y: M.o.y + y, z: M.o.z + z, to: V(M, ...to), arc, beam: b });
}
// Health packs: +heal, back 15 s after being taken
const crossMat = new THREE.MeshBasicMaterial({ color: 0x5fdc7a });
function pack(M, x, y, z, heal = 50) {
  const m = new THREE.Group(); m.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.22), crossMat), new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.22), crossMat));
  m.position.set(x, y + 0.9, z); M.group.add(m);
  M.packs.push({ x: M.o.x + x, y: M.o.y + y, z: M.o.z + z, heal, t: 0, m });
}
const ammo = (M, x, y, z) => ammoPack(M, M.group, x, y, z);   // ammo packs: away from the health packs (ammo.js)
const V = (M, x, y, z) => new THREE.Vector3(M.o.x + x, M.o.y + y, M.o.z + z);
const spawn = (M, x, y, z, team) => { const p = V(M, x, y, z); M.spawns.push(p); if (team != null) M.teamSpawns[team].push(p); };
const hill = (M, x, y, z) => M.hills.push(V(M, x, y, z)), flag = (M, x, y, z) => M.bases.push(V(M, x, y, z));

// ---------- parts copied from the stage models (decoration: no collision) ----------
const base = n => (n.match(/^g\d+_j\d+/) || [''])[0];
function pick(root, want, not = []) {   // 'g6' (a whole GObj) or 'g6_j12' (one joint), minus `not`
  const has = (list, b) => list.includes(b) || list.includes(b.split('_')[0]);
  const out = []; root.traverse(o => { if (!o.isMesh) return; const b = base(o.name) || base(o.parent.name); if (has(want, b) && !has(not, b)) out.push(o); });
  return out;
}
// s: n / not (the meshes), k (metres per Melee unit), at (local: where the top centre of their box goes; with bottom,
// the bottom centre; with origin, Melee's origin), ref (centre on these meshes' box instead), keepY (Melee's y 0 at
// at's y), ry, bg (a backdrop: no fog, no shadows), unlit (textures as they are, no lighting), layers (coplanar layers, drawn over each other in Melee's order),
// fill (a ring missing a side: see fillGap), glow (texels brighter than this glow: see glowMap; glowSize: only textures this size, e.g. the stadium's lamps),
// mirror ('z': a box open on its +z side, as Melee's backdrops are toward the camera: a copy mirrored front to back fills it;
// each half is clipped at the box's middle, so the two meet with no overlap), fix (c => ...: a change to each copied mesh),
// to (the parent, if not the map's group)
function part(M, src, s) {
  const ms = pick(src, s.n, s.not); if (!ms.length) { console.info(M.id + ': no meshes for', s.n); return; }
  const inner = new THREE.Group(), outer = new THREE.Group();
  ms.forEach((m, i) => {
    const c = m.clone(), mats = [].concat(m.material).map(x => {
      let y = s.bg || s.layers ? x.clone() : x; brighten(y); if (s.bg) y.fog = false;
      if (s.unlit) y = new THREE.MeshBasicMaterial({ map: y.map, color: y.color, vertexColors: y.vertexColors, transparent: y.transparent, opacity: y.opacity, alphaTest: y.alphaTest, side: y.side, depthWrite: y.depthWrite, fog: false });
      if (s.glow && y.map && y.emissive && (!s.glowSize || s.glowSize === y.map.image.width + 'x' + y.map.image.height)) { y.emissiveMap = glowMap(y.map, s.glow); y.emissive.set(0xffffff); y.emissiveIntensity = 1; }
      if (s.layers) { y.polygonOffset = true; y.polygonOffsetFactor = -i; y.polygonOffsetUnits = -4 * i; }
      return y;
    });
    c.material = mats.length === 1 ? mats[0] : mats; c.castShadow = !s.bg; c.receiveShadow = !s.bg; if (s.fix) s.fix(c); inner.add(c);
  });
  if (s.fill) fillGap(inner);
  const bx = new THREE.Box3().setFromObject(s.ref ? (() => { const r = new THREE.Group(); for (const m of pick(src, s.ref)) r.add(m.clone()); return r; })() : inner), ctr = bx.getCenter(new THREE.Vector3());
  if (!s.origin) inner.position.set(-ctr.x, s.keepY ? 0 : s.bottom ? -bx.min.y : -bx.max.y, -ctr.z);
  outer.add(inner); outer.scale.setScalar(s.k); outer.rotation.y = s.ry || 0; outer.position.set(...s.at); (s.to || M.group).add(outer);
  if (s.mirror === 'z') {
    const twin = outer.clone(true); twin.scale.z *= -1; M.group.add(twin);
    outer.updateMatrixWorld(true); const zc = new THREE.Vector3().setFromMatrixPosition(outer.matrixWorld).z;
    const clip = (g, n) => g.traverse(o => {
      if (!o.isMesh) return;
      const l = [].concat(o.material).map(m => { const c = m.clone(); c.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, n), -n * zc)]; c.side = THREE.DoubleSide; return c; });
      o.material = l.length === 1 ? l[0] : l;
    });
    clip(outer, -1); clip(twin, 1);   // the original keeps z < zc, the mirrored copy z > zc
  }
}
// Lights in a texture (stadium lamps, lit windows): its texels brighter than thr, the rest black, as an emissive map
const glowMaps = new Map();
function glowMap(t, thr) {
  const key = t.uuid + thr; if (glowMaps.has(key)) return glowMaps.get(key);
  const im = t.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) if ((0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]) / 255 < thr) p[i] = p[i + 1] = p[i + 2] = 0;
  g.putImageData(d, 0, 0);
  const e = t.clone(); e.image = c; e.needsUpdate = true; glowMaps.set(key, e); return e;
}
// A ring (a regular polygon round a centre) missing one side: copy the side next to the gap one side round, about the
// ring's own centre, so its edges meet the panels either side
function fillGap(G) {
  const box = new THREE.Box3().setFromObject(G), cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const ang = (x, z) => Math.atan2(x - cx, z - cz), all = [];
  for (const c of G.children) { const p = c.geometry.attributes.position; for (let i = 0; i < p.count; i++) all.push(ang(p.getX(i), p.getZ(i))); }
  all.sort((a, b) => a - b);
  let a0 = all[all.length - 1], w = all[0] + 2 * Math.PI - a0;   // the widest gap between neighbouring vertices (wrapping round)
  for (let i = 1; i < all.length; i++) if (all[i] - all[i - 1] > w) { w = all[i] - all[i - 1]; a0 = all[i - 1]; }
  const inSide = a => { let d = a - (a0 - w); d -= Math.floor(d / (2 * Math.PI)) * 2 * Math.PI; return d <= w + 1e-3; };
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), w), v = new THREE.Vector3();
  for (const c of [...G.children]) {
    const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry, p = g.attributes.position, keep = [];
    for (let t = 0; t < p.count / 3; t++) if (inSide(ang((p.getX(t * 3) + p.getX(t * 3 + 1) + p.getX(t * 3 + 2)) / 3, (p.getZ(t * 3) + p.getZ(t * 3 + 1) + p.getZ(t * 3 + 2)) / 3))) keep.push(t);   // by the triangle's centre
    if (!keep.length) continue;
    const out = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const n = a.itemSize, arr = new Float32Array(keep.length * 3 * n);
      keep.forEach((t, j) => { for (let k = 0; k < 3; k++) for (let e = 0; e < n; e++) arr[(j * 3 + k) * n + e] = a.getComponent ? a.getComponent(t * 3 + k, e) : a.array[(t * 3 + k) * n + e]; });
      out.setAttribute(name, new THREE.BufferAttribute(arr, n));
    }
    const P = out.attributes.position, N = out.attributes.normal, mid = a0 + w / 2;
    for (let i = 0; i < P.count; i++) {
      v.set(P.getX(i) - cx, P.getY(i), P.getZ(i) - cz).applyQuaternion(q);
      let d = Math.atan2(v.x, v.z) - mid; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;   // stretched 3% about the gap's middle: no seam at its edges
      const r = Math.hypot(v.x, v.z), a = mid + d * 1.03; P.setXYZ(i, Math.sin(a) * r + cx, v.y, Math.cos(a) * r + cz);
      if (N) { v.fromBufferAttribute(N, i).applyQuaternion(q); N.setXYZ(i, v.x, v.y, v.z); }
    }
    const m = new THREE.Mesh(out, c.material); m.renderOrder = c.renderOrder; G.add(m);
  }
}
function loadParts(M, file, parts) {
  loadGlb('models/arena/' + file, g => { for (const s of parts) part(M, g.scene, s); }, () => console.info(file + ' not loaded'));
}

function frame(M, t) {
  for (const p of M.packs) { p.m.visible = p.t <= 0; p.m.rotation.y = t * (p.ammo ? 0.9 : 1.8); p.m.position.y = p.y - M.o.y + packY(p, t); }
  for (const p of M.pads) p.beam.material.opacity = 0.14 + 0.08 * Math.sin(t * 5);
  if (M.bgFrame) M.bgFrame(t);   // the animated background (melee-bg.js)
  if (M.whispy) whispyFrame(M.whispy);
  if (M.skyFrame) M.skyFrame(t);
  if (M.randall) randallFrame(M.randall, t);
  if (M.tick) M.tick(t);
}
// A map: o (world offset); def { stage (file name stem), killY, look, padColor, build(M) (the blockout), parts (from the stage model),
//   bg (its animated background: k, copies or at, make(bg) -> the frame step; melee-bg.js),
//   music ({ main, alt, chance }: the stage's VS row of grGroundParam's stage params; see pickMusic in map.js) }
function meleeMap(id, name, o, def) {
  const M = { id, name, o: new THREE.Vector3(...o), group: new THREE.Group(), spawns: [], pads: [], packs: [], hills: [], bases: [], teamSpawns: [[], []],
    killY: def.killY, half: 60, look: def.look, padColor: def.padColor || 0x3fd8ff, music: def.music, built: false };
  M.frame = t => frame(M, t);
  M.build = () => {
    if (M.built) return M;
    M.built = true; M.group.visible = false; M.group.position.copy(M.o); scene.add(M.group);
    def.build(M); buildCollision(); snapAmmo(M);
    for (const f of def.texFiles || [def.stage, ...(def.moreTex || [])].map(f => 'melee-' + f + '-materials.glb')) loadTextures(M, f);   // (texFiles: other games' packs)
    if (def.parts) {   // (a part with its own file: another stage's model)
      const by = new Map(); for (const s of def.parts) { const f = s.file || 'melee-' + def.stage + '.glb'; if (!by.has(f)) by.set(f, []); by.get(f).push(s); }
      for (const [f, l] of by) loadParts(M, f, l);
    }
    if (def.bg) loadBg(M, 'melee-' + def.stage + '-bg.glb', def.bg, bg => def.bg.make(bg, M));
    return M;
  };
  return M;
}

// ---------- Battlefield (2-8): a floating ruin deck, 64 x 44 m ----------
export const BATTLEFIELD = meleeMap('battlefield', 'Battlefield', [1400, 0, 0], {
  stage: 'battlefield', killY: -30,
  music: { main: 'sp_zako', alt: 'hyaku', chance: 12 },
  look: { bg: 0x241d4a, fog: 0x2c2556, near: 140, far: 700, camFar: 2600, sun: 0xffd2b0, sunI: 0.85, hemiSky: 0xb49cff, hemiGround: 0x40285a, hemiI: 0.75, fill: 0x7a5cff, fillI: 0.4 },
  // Melee's backgrounds round the map (two copies, back to back), swapping as on the stage (melee-bg.js)
  bg: { k: 1.5, copies: [[0, 0, 0, 0], [0, 0, 0, Math.PI]], make: bg => battlefieldBg(bg) },
  build(M) {
    // Textured as Melee's stage is (GrNBa g6_j12 and the platforms g6_j13-15: their UVs and wrap modes, measured from
    // the rip), at 0.15 m per Melee unit:
    //   GrdBattleYuka, the top: one copy of its gradient stretched front to back across each top (clamped), under an
    //     untextured 75% dark grey layer (here a dark tint plus that layer's grey as emissive)
    //   GrdBattleGround, the rim: mirrored, both u and v running along the edge (0.2 and 0.8 a unit): gold and black dashes
    //   GrdBattleWall0 / Wall1 / Wall2 / Bit, the bands: mirrored, at Melee's density along the face and down from its top
    //   GrdBattleWall4 / Wall5, the grimy stone: one copy per piece (clamped); large faces mirror them every 4.5 m, so
    //     they join without seams; Wall7, Core0, Core1: one copy (clamped)
    const F = 1 / 0.15;
    const along = (p, face) => face === 'x' ? p.z : p.x;
    const mat = (c, name, wrap, uvf, basic) => { const m = basic ? glow(c, name) : lam(c, name, 1); m.userData.wrap = wrap; m.userData.uvf = uvf; return m; };
    const strip = (name, du, dv, c = 0xffffff) => mat(c, name, 'mirror', (p, f, b) => [along(p, f) * du * F, (b.max.y - p.y) * dv * F]);
    const big = (c, name, size = 4.5) => mat(c, name, 'mirror', (p, f, b) => f === 'y' ? [p.x / size, p.z / size] : [along(p, f) / size, (b.max.y - p.y) / size]);
    const once = (c, name) => mat(c, name, 'clamp', (p, f, b) => {
      const u = f === 'x' ? (p.z - b.min.z) / (b.max.z - b.min.z) : (p.x - b.min.x) / (b.max.x - b.min.x);
      return [u, f === 'y' ? (p.z - b.min.z) / (b.max.z - b.min.z) : (b.max.y - p.y) / (b.max.y - b.min.y)];
    });
    const round = (c, name, wrap, reps = 1, basic) => mat(c, name, wrap, (p, f, b) => f === 'y' ? [0.5 + p.x / (b.max.x - b.min.x), 0.5 + p.z / (b.max.z - b.min.z)]
      : [(Math.atan2(p.x, p.z) / Math.PI * 0.5 + 0.5) * reps, (b.max.y - p.y) / (b.max.y - b.min.y)], basic);
    const top = mat(0x57525e, 'GrdBattleYuka', 'clamp', (p, f, b) => [0.5, (p.z - b.min.z) / (b.max.z - b.min.z)]); top.emissive.set(0x1e1a24);
    const T = {
      top, rim: mat(0xffffff, 'GrdBattleGround', 'mirror', (p, f) => { const a = along(p, f); return [a * 0.2 * F, a * 0.8 * F]; }),
      w0: strip('GrdBattleWall0', 0.106, 0.334, 0xb4acc8), w1: strip('GrdBattleWall1', 0.11, 0.45, 0xb4acc8), w2: strip('GrdBattleWall2', 0.14, 0.4, 0xb4acc8),
      bit: strip('GrdBattleBit', 0.55, 1.09), stone: big(0x8a84a0, 'GrdBattleWall5'), stone4: big(0x8a84a0, 'GrdBattleWall4'),
      w7: once(0xffffff, 'GrdBattleWall7'), core0: round(0xffffff, 'GrdBattleCore0', 'mirror', 4), core: round(0xffffff, 'GrdBattleCore1', 'clamp', 1, true),
      orange: glow(0xff8c00),
    };
    const slab = [once(0x7a7490, 'GrdBattleWall4'), once(0x7a7490, 'GrdBattleWall5')];
    // the deck (top 0): the rim, the circuit band (Wall0), grimy stone; orange strips round it
    box(M, 0, -0.4, 0, 64, 0.4, 44, [T.rim, T.top]);
    box(M, 0, -1.6, 0, 64, 1.2, 44, T.w0);
    box(M, 0, -3, 0, 64, 1.4, 44, T.stone);
    for (const s of [-1, 1]) { box(M, 0, -1.74, s * 22.03, 64.06, 0.1, 0.06, T.orange, false); box(M, s * 32.03, -1.74, 0, 0.06, 0.1, 44.06, T.orange, false); }
    // the deck's top: rim-dashed lines down the walkway's sides, and grimy stone slabs on the flanks (each one copy of
    // Wall4 or Wall5, as Melee's stone pieces are)
    for (const s of [-1, 1]) {
      box(M, 0, 0, s * 7.2, 64, 0.03, 0.3, T.rim, false);
      for (let i = 0; i < 14; i++) for (let r = 0; r < 4; r++) box(M, -28.6 + i * 4.4, 0, s * (9.6 + r * 3.1), 4.2, 0.02, 2.9, slab[(i + r) % 2], false);
    }
    // the ruin hanging under it: a Wall1 band, stone, orange strips, a Bit band, and the crystal core
    box(M, 0, -4.2, 0, 46, 1.2, 30, T.w1, false);
    box(M, 0, -9, 0, 44, 4.8, 28, T.stone4, false);
    for (const s of [-1, 1]) { box(M, 0, -6.6, s * 14.03, 44.06, 0.12, 0.06, T.orange, false); box(M, s * 22.03, -6.6, 0, 0.06, 0.12, 28.06, T.orange, false); }
    box(M, 0, -9.6, 0, 26, 0.6, 16, T.bit, false);
    box(M, 0, -15, 0, 22, 5.4, 14, T.stone, false);
    cyl(M, 0, -15.8, 0, 5, 0.8, 16, T.core0, false);
    cyl(M, 0, -19, 0, 4, 3.2, 16, T.core, false, 1.2);
    // the dais (top 1.5): the Wall0 band under the rim, ramps north and south; Melee's three platforms over it
    box(M, 0, 0, 0, 18, 1.1, 8, [T.w0, T.top]); box(M, 0, 1.1, 0, 18, 0.4, 8, [T.rim, T.top]);
    for (const s of [-1, 1]) ramp(M, 0, s * 9, 0, s * 4, 0, 1.5, 6, T.stone);
    for (const [x, y] of [[-7.5, 4.6], [7.5, 4.6], [0, 7.7]]) {   // (Melee's platform: the Yuka top, the rim, a Wall1 band, Bit studs under it)
      soft(M, x, y, 0, 7, 3.5, [T.rim, T.top], 0.3);
      box(M, x, y - 0.75, 0, 6.8, 0.45, 3.3, T.w1, false); box(M, x, y - 1.05, 0, 6.4, 0.3, 2.9, T.bit, false);
    }
    for (const s of [-1, 1]) {
      // a bunker at each end: walls round a room with a door toward the middle; its roof (y 4) up a ramp alongside
      const x = s * 25;
      box(M, x + s * 4.5, 0, 0, 1, 4, 12, T.w0); box(M, x, 0, 5.5, 10, 4, 1, T.w0); box(M, x, 0, -5.5, 10, 4, 1, T.w0);
      box(M, x - s * 4.5, 0, 3.75, 1, 4, 4.5, T.w0); box(M, x - s * 4.5, 0, -3.75, 1, 4, 4.5, T.w0);
      box(M, x, 4, 0, 10, 0.5, 12, [T.rim, T.stone4]);
      ramp(M, x, -19, x, -6, 0, 4.5, 4, T.stone);
      // flank cover: a long low wall (Wall2) and two stone pillars (Wall7 caps) each side, a low wall by each bunker door
      box(M, 0, 0, s * 14, 14, 1.4, 1, T.w2);
      for (const px of [-13, 13]) { box(M, px, 0, s * 17, 2.2, 3.6, 2.2, T.stone); box(M, px, 3.6, s * 17, 2.3, 0.4, 2.3, [T.w7, T.top]); }
      box(M, s * 14, 0, 0, 1, 1.4, 6, T.w2);
      pad(M, s * 18, 0, s * 9, [0, 7.7, 0], 2);
      pack(M, x, 4.5, 0); flag(M, x, 0, 0); hill(M, x, 4.5, 0); ammo(M, s * 14, 0, -s * 8);
      for (const [px, pz] of [[s * 25, 0], [s * 28, s * 15], [s * 20, -s * 15], [s * 28, -s * 17]]) spawn(M, px, 0, pz);
    }
    pack(M, 0, 7.7, 0); hill(M, 0, 1.5, 0);
  },
});

// ---------- Final Destination (2-4): an octagon 44 m across, open in the middle ----------
export const FINAL_DESTINATION = meleeMap('fd', 'Final Destination', [1400, 0, -700], {
  stage: 'final-destination', killY: -30, padColor: 0xff5fd8,
  music: { main: 'sp_end', alt: 'hyaku2', chance: 12 },
  look: { bg: 0x07040f, fog: 0x0b0718, near: 160, far: 900, camFar: 8000, sun: 0xf0e8ff, sunI: 1.0, hemiSky: 0xc8b8ff, hemiGround: 0x201830, hemiI: 0.8 },
  // Melee's background phases round the map (two copies, back to back) (melee-bg.js)
  bg: { k: 0.3, copies: [[0, 0, 0, 0], [0, 0, 0, Math.PI]], make: bg => finalDestinationBg(bg, 0x07040f) },
  build(M) {
    // Melee's stage top: dark grey noise (GrdLastTile2, tinted in-engine, at a fine scale) in sections, with the
    // chevron "lightning" inlays (GrdLastYuka1) and dashed bands (GrdLastYuka0), all edged in bright pink
    const T = { floor: lam(0x3c3c46, 'GrdLastTile2', 1.4), floor2: lam(0x2a2a33, 'GrdLastTile2', 1.4), side: lam(0x3a52c8, 'GrdLastRipple1', 4), wall: lam(0x4a4a5a, 'GrdLastWall1', 2),
      chev: lam(0x9a90e8, 'GrdLastYuka1', 1.6), dash: lam(0x8a8aa0, 'GrdLastYuka0', 1.2),
      edge: glow(0xff3fd2, 'GrdLastLine2', 1.5), pink: glow(0xff3fd2), under: lam(0x2a3a9a, 'GrdLastRipple3', 6) };
    cyl(M, 0, -2, 0, 23.8, 2, 8, [T.side, T.floor]);                 // the stage (octagon, 22 m to a flat side)
    cyl(M, 0, -0.45, 0, 23.95, 0.35, 8, T.edge, false);             // its pink rim, a band round the edge
    cyl(M, 0, -0.16, 0, 24.0, 0.08, 8, T.edge, false);              // ...and a second, thinner pink line just under the top (a disc: only its rim shows)
    cyl(M, 0, -14, 0, 21, 12, 8, T.under, false, 6);                 // the underside
    // floor sections: a darker octagon band round the outside, inside a pink ring
    cyl(M, 0, -0.04, 0, 23.75, 0.05, 8, T.floor2, false); cyl(M, 0, -0.03, 0, 19.2, 0.05, 8, T.floor, false);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = 17.75, L = 2 * r * Math.tan(Math.PI / 8) + 0.12;
      box(M, Math.sin(a) * r, 0, Math.cos(a) * r, L, 0.03, 0.14, T.pink, false, a); }
    // the lightning: two chevron bands crossing the middle at a slant, each edged in pink
    for (const [z, ry] of [[1.6, 0.22], [-1.6, 0.22]]) {
      const c = Math.cos(ry), s = Math.sin(ry), L = 26, w = 1.6;
      box(M, s * z, 0, c * z, L, 0.025, w, T.chev, false, ry);
      for (const e of [-1, 1]) box(M, s * (z + e * (w / 2 + 0.06)), 0, c * (z + e * (w / 2 + 0.06)), L, 0.035, 0.1, T.pink, false, ry);
    }
    // dashed bands front and back, pink-edged
    for (const z of [-12, 12]) {
      box(M, 0, 0, z, 16, 0.025, 1.4, T.dash, false);
      for (const e of [-1, 1]) box(M, 0, 0, z + e * 0.76, 16, 0.035, 0.1, T.pink, false);
    }
    for (const s of [-1, 1]) {   // a ledge each side (top 2.5), ramps up from the middle
      box(M, s * 17, 0, 0, 7, 2.5, 10, [T.wall, T.floor]); trim(M, s * 13.45, 2.5, 0, 0.1, 10, T.edge);
      ramp(M, s * 9, 6.5, s * 13.5, 6.5, 0, 2.5, 3, T.floor); ramp(M, s * 9, -6.5, s * 13.5, -6.5, 0, 2.5, 3, T.floor);
      spawn(M, s * 17, 2.5, 0); spawn(M, 0, 0, s * 17); pack(M, s * 17, 2.5, 0); ammo(M, s * 6, 0, -s * 12);
    }
    hill(M, 0, 0, 0);
  },
});

// ---------- Yoshi's Story (2): a papercraft board 34 x 28 m ----------
const YS_D = 14, YS_HILL = YS_D + 3.2;   // the board's half depth; the hills' centres (10.4 m deep at k 0.15: 2 m of each on the board)
const YS_SEA = ['g3_j12', 'g3_j13', 'g3_j14', 'g3_j15', 'g3_j17', 'g3_j19', 'g3_j20'];
const dropFront = c => { c.geometry.computeBoundingBox(); if (c.geometry.boundingBox.min.z > 30) { c.geometry = new THREE.BufferGeometry(); c.visible = false; } };   // (g3_j3's strip in front of Melee's stage)
// a hedge of Melee's bushes (the lower row of GrdStoryFabGrsA, 2:1): an upright strip from (x0, z0) to (x1, z1), h tall, its foot at y
function hedge(M, x0, z0, x1, z1, y, h, mat) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = L / (h * 2), g = new THREE.PlaneGeometry(L, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * n, uv.getY(i) > 0.5 ? 0.5 : 1);   // (flipY off: v 0.5 is the row's top)
  const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, y + h / 2, (z0 + z1) / 2); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); M.group.add(m); return m;
}
export const YOSHIS_STORY = meleeMap('yoshi', "Yoshi's Story", [1400, 0, 700], {
  stage: 'yoshis-story', killY: -30, padColor: 0xff8fb0,
  music: { main: 'ystory' },
  look: { bg: 0x7fb8dc, fog: 0x9cc8e4, near: 150, far: 700, camFar: 1600, sun: 0xfff0c0, sunI: 0.9, hemiSky: 0xbfe4ff, hemiGround: 0x7aa050, hemiI: 0.72, fill: 0xffa0c8, fillI: 0.25 },
  // the box round it (Melee leaves its camera side open: mirrored to close it), the sea behind with Melee's two far
  // islands of trees in it (g3_j16 / j18), and Melee's back hill with its paper trees, the hand sign and the watering-can
  // elephant (g3_j3 / j6 / j7, its foreground strip dropped) on the board's back edge, and a copy on its front edge, each on a
  // shelf of the board under it
  parts: [{ n: ['g1'], k: 0.15, at: [0, 40, 0], bg: true, unlit: true, mirror: 'z' },
    { n: [...YS_SEA, 'g3_j16', 'g3_j18'], ref: YS_SEA, k: 0.15, at: [0, -4, -30], bg: true, unlit: true },
    { n: ['g3_j3', 'g3_j6', 'g3_j7'], k: 0.15, at: [0, -0.6, -YS_HILL], bottom: true, fix: dropFront },
    { n: ['g3_j3', 'g3_j6', 'g3_j7'], k: 0.15, at: [0, -0.6, YS_HILL], bottom: true, ry: Math.PI, fix: dropFront }],
  build(M) {
    // As Melee's stage (GrSt g3_j4): a felt top (GrdStoryPE green, GrdStoryPK lime in the middle, GrdStoryPB dark green
    // to front and back), the wavy cardboard rim (GrdStoryPC) over cardboard sides (PA), the quilted body hanging under
    // it (PGrdA) on a cardboard foot, Melee's grass bushes (FabGrsA) round its edge, and the red zig-zag platforms
    // (GrdStoryStandA). Randall (randall.js) loops round it.
    const red = lam(0xffffff, 'GrdStoryStandA', 1); red.userData.rep = [0.02, 0.02]; red.userData.off = [0, 0.1];   // (the platform's top: the texture's red)
    const T = { felt: lam(0xffffff, 'GrdStoryPE', 3), lime: lam(0xffffff, 'GrdStoryPK', 3), dkfelt: lam(0xffffff, 'GrdStoryPB', 3),
      card: lam(0xffffff, 'GrdStoryPA', 2.5), quilt: lam(0xffffff, 'GrdStoryPGrdA', 4), foot: lam(0xffffff, 'GrdStoryTPA', 2),
      paper: lam(0xffffff, 'GrdStoryPTreeA', 3), crate: lam(0xffffff, 'GrdStoryPL', 2), grass: leafy('GrdStoryFabGrsA') };
    const D = YS_D, W = 2 * D;
    box(M, 0, -1.2, 0, 34, 1.2, W, [band('GrdStoryPC', 1.2, 0, 2), T.felt]);    // the board: felt top, wavy rim
    box(M, 0, -4, 0, 34, 2.8, W, T.card);                                        // its cardboard sides
    box(M, 0, -14, 0, 33.6, 10, W - 0.4, T.quilt, false);                        // the quilted body
    box(M, 0, -14.6, 0, 34.2, 0.6, W + 0.2, band('GrdStoryPC', 0.6, -14, 2), false);
    box(M, 0, -20, 0, 28, 5.4, W - 5, T.card, false); box(M, 0, -20.6, 0, 22, 0.6, W - 10, T.foot, false);
    box(M, 0, 0, 0, 24, 0.02, W - 8, T.lime, false);                             // the felt's lime middle and dark green ends
    for (const s of [-1, 1]) box(M, 0, 0, s * (D - 1.4), 34, 0.025, 2.8, T.dkfelt, false);
    for (const s of [-1, 1]) {   // a felt lip, Melee's bushes along the outside of it (not where a hill's shelf joins)
      box(M, 0, 0, s * (D - 0.5), 34, 0.5, 1, T.felt); box(M, s * 16.5, 0, 0, 1, 0.5, W - 2, T.felt);
      for (const e of [-1, 1]) hedge(M, e * 17, s * (D + 0.03), e * 11.6, s * (D + 0.03), -0.9, 1.6, T.grass);
      hedge(M, s * 17.03, -D, s * 17.03, D, -0.9, 1.6, T.grass);
      // the hill's shelf: the board carried out under it (its top just under the hill's ground), with the board's rim and
      // sides; shallow, so Randall passes under it
      box(M, 0, -2.2, s * (YS_HILL + 0.2), 23, 1.6, 2 * (YS_HILL - D) + 6.4, [band('GrdStoryPC', 1.6, -0.6, 2), T.felt]);
    }
    // the hill in the middle (top 1.5), slopes to east and west
    box(M, 0, 0, 0, 6, 1.5, 10, [band('GrdStoryPC', 1.5, 1.5, 2), T.lime]);
    for (const s of [-1, 1]) ramp(M, s * 9, 0, s * 3, 0, 0, 1.5, 10, T.felt);
    for (const [x, y] of [[-8.5, 4.4], [8.5, 4.4], [0, 6.6]]) soft(M, x, y, 0, 6, 3, [band('GrdStoryStandA', 0.7, y, 4), red], 0.7);
    for (const s of [-1, 1]) {   // crates and a paper wall for cover
      box(M, s * 11, 0, s * 6, 2, 2, 2, T.crate); box(M, s * 13, 0, -s * 5, 2, 2, 2, T.crate); box(M, s * 13, 2, -s * 5, 1.4, 1.4, 1.4, T.crate);
      box(M, s * 5, 0, -s * 7.5, 3, 1.2, 1, T.paper);
      spawn(M, s * 14, 0, 0);
    }
    pack(M, 0, 6.6, 0); hill(M, 0, 1.5, 0); for (const s of [-1, 1]) ammo(M, s * 8.5, 4.4, 0);   // (the side platforms)
    randall(M, 20.5, D + 3.5);   // (round the board; along the long sides he dips under the hills' shelves)
  },
});

// ---------- Dreamland 64 (8-16, teams): floating islands ----------
// Dressed in Dreamland's own textures (GrdOldpupupu*, StgKirbywgrassfloor1) and plants, with Green Greens' 3D Whispy
// Woods on the middle (whispy.js). Round it an original Kirby-style sky (kirbySky: a blue dome with soft clouds and
// star-shaped islands far off), a bed of clouds under the map, and King Dedede and Meta Knight (the mod's PlDe / PlMk,
// models/arena/melee-dedede.glb / melee-metaknight.glb, tools/melee-rip/mrip_deco.py) flying round far off in their
// multi-jump. All of that is render-time decoration (no collision, no rollback).
// a cross of two quads (bushes, flowers, trees): w x h metres, its foot at (x, y, z). The UVs are turned over: glTF
// textures load with flipY off, so PlaneGeometry's would draw them upside down
const plantGeo = new Map();
function plant(M, x, y, z, mat, w, h, ry = 0) {
  const key = w + 'x' + h;
  if (!plantGeo.has(key)) { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); plantGeo.set(key, g); }
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
  for (const r of [0, Math.PI / 2]) { const q = new THREE.Mesh(plantGeo.get(key), mat); q.position.y = h / 2; q.rotation.y = r; g.add(q); }
  M.group.add(g); return g;
}
const leafy = tex => { const m = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide }); m.userData.tex = tex; return m; };   // (unlit, as the stages draw them)
// a material whose texture keeps its own repeat (rep [u, v]), not the mesh's world tiling
const lamRep = (color, tex, rep) => { const m = lam(color, tex); m.userData.rep = rep; return m; };
// a seeded random 0-1 (Park-Miller), the same every build
const rng = seed => { let x = Math.floor(seed * 2147483646) + 1; return () => (x = x * 16807 % 2147483647) / 2147483647; };
// soft cloud puffs, drawn on a canvas (the bed under the map)
function puffTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const r = rng(0.83);
  for (let i = 0; i < 26; i++) {
    const x = 50 + r() * 156, y = 70 + r() * 116, rr = 26 + r() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.6, 'rgba(250,246,255,0.8)'); gr.addColorStop(1, 'rgba(240,236,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
  }
  return new THREE.CanvasTexture(c);
}
function cloudBed(M, y) {
  const tex = puffTex(), r = rng(0.37);
  // layers of puffs under the map (the sky's lower half is cloud too, so their edge meets it)
  const mats = [0xffffff, 0xe4ecff, 0xfff2fb, 0xd6e2fa].map(c => new THREE.MeshBasicMaterial({ map: tex, color: c, transparent: true, depthWrite: false, fog: false }));
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * 420, s = 50 + r() * 80;
    const q = new THREE.Mesh(new THREE.PlaneGeometry(s, s), mats[i % 4]);
    q.rotation.x = -Math.PI / 2; q.rotation.z = r() * 6.28; q.position.set(Math.sin(a) * d, y - 25 + r() * 22, Math.cos(a) * d); q.renderOrder = -1; M.group.add(q);
  }
}
// An original Kirby-style sky: a dome round the camera (a shader: deep blue overhead, pale at the horizon, soft fbm
// clouds; below the horizon a sea of cloud), the same every way, unlit and unfogged, behind everything. Far off in it,
// star-shaped floating islands (grassy tops, golden sides) bob slowly. Returns the frame step.
const SKY_VS = `varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }`;
const SKY_FS = `
varying vec3 vDir; uniform float uT;
float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir); float y = d.y;
  vec3 top = vec3(0.14, 0.52, 1.0), mid = vec3(0.36, 0.70, 1.0), hor = vec3(0.80, 0.92, 1.0);
  vec3 col = mix(hor, mix(mid, top, smoothstep(0.25, 0.9, y)), smoothstep(0.0, 0.3, y));
  // soft clouds: heavier toward the horizon, a few high ones
  vec3 q = d * 3.2 + vec3(uT * 0.004, 0.0, uT * 0.002);
  float c = fbm(q * vec3(1.0, 2.2, 1.0));
  float band = mix(0.62, 0.5, exp(-abs(y) * 6.0));
  float a = smoothstep(band, band + 0.16, c) * smoothstep(-0.02, 0.06, y + 0.04);
  vec3 cc = mix(vec3(0.90, 0.88, 1.0), vec3(1.0), smoothstep(band, band + 0.3, fbm(q * vec3(1.0, 2.2, 1.0) + vec3(0.0, 0.05, 0.0))));
  col = mix(col, cc, a * 0.95);
  // below the horizon: a sea of cloud (white, faintly lilac in its hollows)
  float lo = smoothstep(0.02, -0.08, y), s = fbm(d * 6.0 + vec3(uT * 0.003, 0.0, 0.0));
  col = mix(col, mix(vec3(0.86, 0.88, 1.0), vec3(1.0, 1.0, 1.0), smoothstep(0.35, 0.7, s)), lo);
  gl_FragColor = vec4(col, 1.0);
}`;
// Dreamland's own trees and fence (melee-dreamland.glb GObj 5, the grove behind the stage), taken off their patch of
// ground: the tree is its three trunks (j4 j5 j7), the crown (j13, its underside j3), the stars in it (j14-19) and the
// plants at its feet (j8-11); the fence is j1's first mesh (its second is the ground's underside). Both are half-hulls
// built to be seen from Melee's camera, +z: turned so that side faces the middle of the map. ~216 x 127 units.
const DL_TREE = ['g5_j3', 'g5_j4', 'g5_j5', 'g5_j7', 'g5_j8', 'g5_j9', 'g5_j10', 'g5_j11', 'g5_j13', 'g5_j14', 'g5_j15', 'g5_j16', 'g5_j17', 'g5_j18', 'g5_j19'];
const flatOnly = c => { c.geometry.computeBoundingBox(); const z = c.geometry.boundingBox.getSize(new THREE.Vector3()); if (Math.min(z.x, z.y, z.z) > 1) { c.geometry = new THREE.BufferGeometry(); c.visible = false; } };   // (the fence is flat; the underside isn't, and is dropped: out of the box `bottom` sits on)
const dlTree = (x, y, z, k, ry, extra = {}) => ({ n: DL_TREE, k, at: [x, y, z], bottom: true, ry, ...extra });
const dlFence = (x, y, z, k, ry) => ({ n: ['g5_j1'], k, at: [x, y, z], bottom: true, ry, fix: flatOnly });
// a star-shaped floating island (points r0, notches r1): a slab h thick, its top at y 0, and a point of earth under it.
// Groups: 0 the grass top, 1 the sides, 2 the underside
function starGeo(r0, r1, h, spin) {
  const pts = []; for (let i = 0; i < 10; i++) { const a = spin + i / 10 * Math.PI * 2, r = i % 2 ? r1 : r0; pts.push([Math.sin(a) * r, Math.cos(a) * r]); }
  const P = [], G = [[], [], []], tri = (g, ...v) => { for (const p of v) P.push(...p); G[g].push(P.length / 3 - 3); };
  const low = [0, -h * 3.2, 0];
  for (let i = 0; i < 10; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % 10];
    tri(0, [0, 0, 0], [x0, 0, z0], [x1, 0, z1]);
    tri(1, [x0, 0, z0], [x0, -h, z0], [x1, -h, z1]); tri(1, [x0, 0, z0], [x1, -h, z1], [x1, 0, z1]);
    tri(2, [x0 * 0.9, -h, z0 * 0.9], low, [x1 * 0.9, -h, z1 * 0.9]);
    tri(2, [x0, -h, z0], [x0 * 0.9, -h, z0 * 0.9], [x1 * 0.9, -h, z1 * 0.9]); tri(2, [x0, -h, z0], [x1 * 0.9, -h, z1 * 0.9], [x1, -h, z1]);
  }
  // reorder by group (three.js draws a group as one range)
  const g = new THREE.BufferGeometry(), out = []; let at = 0;
  G.forEach((l, gi) => { for (const t of l) out.push(...P.slice(t * 3, t * 3 + 9)); g.addGroup(at, l.length * 3, gi); at += l.length * 3; });
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeVertexNormals();
  return g;
}
// distance haze for the sky's islands (the scene's fog would hide them whole): the material tinted toward the sky's
// horizon blue by f (0-1), and as much of that blue added as light, so their shadowed sides fade too
const HAZE = new THREE.Color(0x9cc8ff);
function haze(m, f) { m.color.lerp(HAZE, f * 0.6); if (m.emissive) m.emissive.copy(HAZE).multiplyScalar(f * 0.75); return m; }
function kirbySky(M) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), new THREE.ShaderMaterial({
    vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: { uT: { value: 0 } }, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }));
  sky.renderOrder = -10; sky.frustumCulled = false; M.group.add(sky);
  // in the platforms' Dreamland textures: grass on top, the grass-and-earth band round the sides (fitted to their
  // height: the islands' tile is their thickness), earth under. Lit, not fogged (they are far past the fog)
  const nofog = m => { m.fog = false; return m; };
  const mats = [nofog(lam(0xbcd8b4, 'StgKirbywgrassfloor1')), nofog(lamRep(0xffffff, 'GrdOldpupupuWwall3', [1, -1])), nofog(lam(0xffffff, 'GrdOldpupupuWwall2n'))], isl = [], trees = [];
  const r = rng(0.29);
  // 24 islands round the map, spread evenly: one per slice of the circle (a little jitter) and their distances from a
  // golden-ratio sequence, so near and far alternate round it. 350 m (still well past the arena) to 2150 m out; up to
  // 250 m below the map, and never far above it (those that would be, x0.25). Most 15-90 m across the points; every
  // fourth one huge (90-230 m, further out). All hazed toward the sky's blue with distance (haze), even the nearest.
  // Some have a lake (Dreamland's pond: a blue surface under its Wpond2 ripples) running off a point and falling into
  // the clouds below (water(): cheap, unlit, the ripples' textures scrolled).
  const N = 24, W = water(M); let lakes = 0;
  for (let i = 0; i < N; i++) {
    const huge = i % 4 === 1, a = (i + 0.2 + r() * 0.6) / N * Math.PI * 2, u = (0.37 + i * 0.618034) % 1;
    const d = huge ? 1000 + u * 1150 : 350 + u * 1500, k = huge ? 90 + r() * 140 : 15 + r() * 75;
    const h = k * 0.3, hz = Math.min(0.85, 0.25 + (d - 350) / 2200), spin = r() * 6.28;
    const m = new THREE.Mesh(starGeo(k, k * 0.5, h, spin), mats.map(x => haze(x.clone(), hz)));
    worldUV(m, h);   // (mapped in its own space, before it is placed. Tile = its thickness: the side band fits it once)
    let y = -250 + r() * 600; if (y > 0) y *= 0.25;
    m.position.set(Math.sin(a) * d, y, Math.cos(a) * d);
    // its local +z points away from the map; tipped toward it when above the map (the top shows), less when below
    m.rotation.set(0, Math.atan2(m.position.x, m.position.z), 0); m.rotateX((y > 0 ? -0.25 : -0.08) - r() * 0.15);
    M.group.add(m);
    const lake = lakes < 6 && y > -170 && r() < 0.45; if (lake) lakes++;
    const o = { m, hz, y, ph: r() * 6.28, sp: 0.35 + r() * 0.3, amp: 3 + d * 0.012, rx: m.rotation.x, rz: m.rotation.z, sw: 0.012 + r() * 0.012 };   // (bob: a few metres near, ~25 far, so it reads at any distance; a slight sway)
    if (lake) o.fall = W.lake(m, k, spin, hz);
    // Dreamland's trees on some, facing the middle (behind the lake, if it has one)
    if (r() < (huge ? 0.9 : 0.5)) for (let j = (huge ? 2 : 1) + (r() * (huge ? 3 : 2) | 0); j > 0; j--)
      trees.push(dlTree((r() - 0.5) * k * 0.7, 0, lake ? k * (0.15 + r() * 0.3) : (r() - 0.5) * k * 0.5, k / 300 * (0.7 + r() * 0.5), Math.PI, { to: m, bg: true }));
    isl.push(o);
  }
  loadGlb('models/arena/melee-dreamland.glb', g => {
    for (const s of trees) part(M, g.scene, s);
    for (const o of isl) o.m.traverse(c => { if (c !== o.m && c.isMesh && !c.userData.water) [].concat(c.material).forEach(x => haze(x, o.hz)); });   // (their trees' materials are their own: bg parts clone them)
  }, () => {});
  const _c = new THREE.Vector3();
  return t => {
    sky.position.copy(camera.getWorldPosition(_c)).sub(M.o); sky.material.uniforms.uT.value = t;
    for (const o of isl) {
      const b = Math.sin(t * o.sp + o.ph) * o.amp; o.m.position.y = o.y + b; if (o.fall) o.fall.position.y = o.fall.userData.y + b;
      if (!o.fall) { o.m.rotation.x = o.rx + Math.sin(t * o.sp * 0.7 + o.ph * 2) * o.sw; o.m.rotation.z = o.rz + Math.cos(t * o.sp * 0.6 + o.ph) * o.sw; }   // (the lake islands only bob: their falls stay joined)
    }
    W.frame(t);
  };
}
// The sky islands' water: a lake on an island's top with a river out to the star point facing the map, and a waterfall
// from that point down past the clouds, out of sight (a vertical strip, paling a little as it falls).
// Two layers each: a plain blue surface, and Dreamland's pond ripples (GrdOldpupupuWpond2, alpha-tested) over it, their
// texture scrolled: slowly on the lakes, fast down the falls. Unlit; four shared materials (the surface's hazed per
// island); the frame step moves two texture offsets.
function water(M) {
  const BLUE = new THREE.Color(0x4f9cf0), CLOUD = new THREE.Color(0xf2f4ff), TILE = 8;
  const ripple = (rep, col) => { const m = new THREE.MeshBasicMaterial({ color: col, alphaTest: 0.5, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); m.userData.tex = 'GrdOldpupupuWpond2'; m.userData.rep = rep; return m; };
  const lakeRip = ripple([1, 1], 0xd8f4ff), fallRip = ripple([1, 1], 0xffffff); fallRip.vertexColors = true; fallRip.side = THREE.DoubleSide;
  const two = (g, base, rip) => { const G = new THREE.Group(), a = new THREE.Mesh(g, base), b = new THREE.Mesh(g, rip); a.userData.water = b.userData.water = true; G.add(a, b); return G; };
  const scaleUV = (g, su, sv) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; };
  return {
    lake(m, k, spin, hz) {
      const surf = new THREE.MeshBasicMaterial({ color: BLUE.clone().lerp(HAZE, hz * 0.6), fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      // the star point most toward the map (local -z), and the lake between it and the middle
      let best = 0, bd = 9; for (let i = 0; i < 5; i++) { const ang = spin + i / 5 * Math.PI * 2, dd = Math.abs(Math.atan2(Math.sin(ang - Math.PI), Math.cos(ang - Math.PI))); if (dd < bd) { bd = dd; best = ang; } }
      const dx = Math.sin(best), dz = Math.cos(best), lr = k * 0.26, lc = k * 0.3, y = 0.05;
      const disc = two(scaleUV(new THREE.CircleGeometry(lr, 20), lr * 2 / TILE, lr * 2 / TILE), surf, lakeRip);
      disc.rotation.x = -Math.PI / 2; disc.position.set(dx * lc, y, dz * lc); m.add(disc);
      const len = k - lc, w = k * 0.07;   // the river: from the lake's middle out over the point
      const riv = two(scaleUV(new THREE.PlaneGeometry(w, len), w / TILE, len / TILE), surf, lakeRip);
      riv.rotation.y = best; riv.children.forEach(c => c.rotation.x = -Math.PI / 2);
      riv.position.set(dx * (lc + len / 2), y, dz * (lc + len / 2)); m.add(riv);
      // the fall: from the point (world space, kept upright), down well under the horizon, facing the map
      const top = new THREE.Vector3(dx * k * 1.005, y, dz * k * 1.005).applyQuaternion(m.quaternion).add(m.position);   // (in the map's space)
      const dist = Math.hypot(top.x, top.z), bottom = -0.8 * dist - 400, H = top.y - bottom;   // (on down past the clouds, out of sight)
      const g = scaleUV(new THREE.PlaneGeometry(w, H, 1, 4), w / TILE, H / TILE), P = g.attributes.position, C = new Float32Array(P.count * 3), c = new THREE.Color();
      for (let i = 0; i < P.count; i++) { const f = Math.min(0.55, Math.max(0, (0.2 - (P.getY(i) / H)) * 0.8)); c.copy(surf.color).lerp(CLOUD, f); C.set([c.r, c.g, c.b], i * 3); }   // (its colour, paling a little lower down, into the haze of the cloud sea)
      g.setAttribute('color', new THREE.BufferAttribute(C, 3));
      const fsurf = surf.clone(); fsurf.color.set(0xffffff); fsurf.vertexColors = true; fsurf.side = THREE.DoubleSide;
      const fall = two(g, fsurf, fallRip); fall.position.set(top.x, top.y - H / 2, top.z); fall.rotation.y = Math.atan2(top.x, top.z);
      fall.userData.y = fall.position.y;
      M.group.add(fall); return fall;
    },
    frame(t) {
      if (lakeRip.map) lakeRip.map.offset.set(t * 0.02, t * 0.013);
      if (fallRip.map) fallRip.map.offset.y = t * 1.2;   // (its UVs run TILE metres a repeat)
    },
  };
}
// King Dedede and Meta Knight, far off: each loops its multi-jump ('flap') round the map, bobbing up and down
function floaters(M) {
  const F = [];
  for (const [file, R, h, k, sp, a0] of [['melee-dedede.glb', 380, 70, 0.7, 0.035, 0.5], ['melee-metaknight.glb', 330, 95, 0.8, -0.05, 3.4]]) {
    loadGlb('models/arena/' + file, g => {
      const o = g.scene; o.scale.setScalar(k);
      o.traverse(c => { if (c.isMesh) { c.frustumCulled = false; for (const m of [].concat(c.material)) brighten(m); } });
      const mixer = new THREE.AnimationMixer(o), clip = g.animations.find(a => a.name === 'flap') || g.animations[0];
      if (clip) mixer.clipAction(clip).play();
      M.group.add(o); F.push({ o, mixer, R, h, sp, a0, ph: a0 * 2 });
    }, () => console.info(file + ' not loaded'));
  }
  let last = 0;
  return t => {
    const dt = Math.min(0.1, Math.max(0, t - last)); last = t;
    for (const f of F) {
      const a = f.a0 + t * f.sp;
      f.o.position.set(Math.sin(a) * f.R, f.h + Math.sin(t * 0.9 + f.ph) * 6, Math.cos(a) * f.R);
      f.o.rotation.y = a + (f.sp > 0 ? Math.PI / 2 : -Math.PI / 2);   // facing the way it flies
      f.mixer.update(dt);
    }
  };
}
export const DREAMLAND = meleeMap('dreamland', 'Dreamland 64', [-1100, 0, -1300], {
  stage: 'dreamland', killY: -30, padColor: 0xffe25f, moreTex: ['green-greens'],   // (Green Greens' grass tufts and bushes)
  music: { main: 'old_kb' },
  // Dreamland's trees and fences (GObj 5's, off their ground; dlTree / dlFence), their seen side toward the middle
  // (ry PI: facing -z, 0: +z, -PI/2: -x, PI/2: +x). A tree at the back of each team base, and on each flank island;
  // fences along the outer edges of the lane and flank islands, and behind the bases' scaffolds
  parts: [-1, 1].flatMap(s => [
    dlTree(0, 0, s * 86, 0.11, s > 0 ? Math.PI : 0), dlTree(s * 48, 0, -4, 0.045, s > 0 ? -Math.PI / 2 : Math.PI / 2),
    dlFence(-12, 0, s * 41, 0.09, s > 0 ? Math.PI : 0), dlFence(12, 0, s * 41, 0.09, s > 0 ? Math.PI : 0),
    dlFence(s * 52, 0, 0, 0.09, s > 0 ? -Math.PI / 2 : Math.PI / 2),
    dlFence(-13, 0, s * 83, 0.07, s > 0 ? Math.PI : 0), dlFence(13, 0, s * 83, 0.07, s > 0 ? Math.PI : 0)]),   // (every fence well inside its island's edge)
  look: { bg: 0x4aa8ff, fog: 0xbfe0ff, near: 220, far: 1100, camFar: 3200, sun: 0xffe8b8, sunI: 0.95, hemiSky: 0xa8d4ff, hemiGround: 0x6fa050, hemiI: 0.72, fill: 0x8cc0ff, fillI: 0.3 },
  build(M) {
    const T = { grass: lam(0xbcd8b4, 'StgKirbywgrassfloor1', 3), top: lam(0xbcd8b4, 'StgKirbywgrassfloor1', 3),
      side: lamRep(0xffffff, 'GrdOldpupupuWwall3', [2.5, -2.5]),   // (a 1.2 m band at the island's tile of 3 m: grass at the top, earth below)
      ring: lamRep(0xffffff, 'GrdOldpupupuWwall3', [2.5, -2]),   // (the same band fitted to Whispy's 1.5 m ring: once from its top to its foot)
      ledge: lam(0xffffff, 'GrdOldpupupuWwall2n', 3),   // (the ring under the ledge, round the underside's top: rocky earth)
      under: lam(0xffffff, 'GrdOldpupupuWwall2n', 4), wood: lam(0xffffff, 'GrdOldpupupuWwood3', 2), wall: lam(0xffffff, 'GrdOldpupupuWwall2', 3),
      scaf: lam(0xffffff, 'GrdOldpupupuScaffold4', 1.5), fence: lam(0xffffff, 'GrdOldpupupuWwood2', 1.5) };
    const L = { flowers: leafy('GrdOldpupupuBuilding5'), bush: leafy('GrdOldpupupuWgrass4'), grassA: leafy('GrdGreensGrassA'), grassB: leafy('GrdGreensGrassB'),
      bushA: leafy('GrdGreensWGrassA'), bushB: leafy('GrdGreensWGrassB') };
    L.bush.userData.rep = [2, 1]; L.bush.userData.mirror = true;   // (the flower bush is half a bush: Melee mirrors it across its trunk edge)
    const r = rng(0.61);
    // grass tufts and flowers over an island (r), clear of its middle (r0); bushes round its edge and a few inside
    const dress = (x, z, rad, r0 = 0, bushes = 4) => {
      const at = d => { const a = r() * 6.28; return [x + Math.sin(a) * d, z + Math.cos(a) * d]; };
      for (let i = 0; i < Math.round(rad * 1.6); i++) {
        const [px, pz] = at(r0 + (rad - 1 - r0) * Math.sqrt(r())), k = r();
        const [mt, w, h] = k < 0.4 ? [L.grassA, 1.1, 0.9] : k < 0.75 ? [L.grassB, 1.6, 0.6] : [L.flowers, 1.6, 0.8];
        plant(M, px, 0, pz, mt, w, h, r() * 3);
      }
      for (let i = 0; i < bushes * 2; i++) {
        const [px, pz] = at(i < bushes * 1.5 ? rad - 1.4 - r() * 0.8 : r0 + (rad - 2 - r0) * Math.sqrt(r()));
        plant(M, px, 0, pz, [L.bushA, L.bushB, L.bush][i % 3], 2.2, 1.8, r() * 3);
      }
    };
    // the middle (r 22): a raised ring (top 1.5) with Whispy Woods on it, scaffold platforms either side of him
    island(M, 0, 0, 22, T);
    cyl(M, 0, 0, 0, 6, 1.5, 12, [T.ring, T.top]);
    whispy(M, -45 * 0.12, 1.5, 0, 0.12);   // (Melee has him 45 units behind the stage's middle: brought back over the ring)
    const trunk = cyl(M, 0, 1.5, 0, 2.4, 6, 12, T.wood); trunk.visible = false;   // his trunk's collision
    soft(M, -9, 4.4, 0, 6, 3, T.scaf); soft(M, 9, 4.4, 0, 6, 3, T.scaf);
    dress(0, 0, 22, 7, 6);
    for (const s of [-1, 1]) {
      box(M, s * 13, 0, 8, 1, 1.4, 5, T.fence); box(M, s * 13, 0, -8, 1, 1.4, 5, T.fence);   // cover on the middle
      // the lanes: two small islands each side, with a little cover
      island(M, -12, s * 35, 8, T); island(M, 12, s * 35, 8, T);
      box(M, -12, 0, s * 35, 3, 1.6, 1, T.fence); box(M, 12, 0, s * 35, 3, 1.6, 1, T.fence);
      dress(-12, s * 35, 8, 1.5, 2); dress(12, s * 35, 8, 1.5, 2);
      ammo(M, -12, 0, s * 38); ammo(M, 12, 0, s * 38);   // (behind the lane islands' fences)
      // a flank island east and west (a stump on it), jump pads to and from it
      island(M, s * 45, 0, 9, T); cyl(M, s * 45, 0, 0, 2, 2.5, 8, [T.wood, T.top]);
      dress(s * 45, 0, 9, 3, 3);
      pad(M, s * 17, 0, 0, [s * 42, 0, 0], 4); pad(M, s * 42, 0, 5, [s * 12, 0, 4], 4);
      ammo(M, s * 48, 0, -s * 5);   // (on the flank island, beside the stump)
      // the team base (r 22, centre at z 70): a fort round the flag, its roof (y 4) up two ramps
      const z = s * 70;
      island(M, 0, z, 22, T);
      box(M, -6, 0, z, 1, 4, 10, T.wall); box(M, 6, 0, z, 1, 4, 10, T.wall); box(M, 0, 0, z + s * 5, 13, 4, 1, T.wall);
      box(M, -4.5, 0, z - s * 5, 4, 4, 1, T.wall); box(M, 4.5, 0, z - s * 5, 4, 4, 1, T.wall);
      box(M, 0, 4, z, 13, 0.5, 11, [T.wood, T.top]);
      ramp(M, -13, z + s * 2, -6.5, z + s * 2, 0, 4.5, 3, T.wood); ramp(M, 13, z + s * 2, 6.5, z + s * 2, 0, 4.5, 3, T.wood);
      soft(M, -12, 3.4, z - s * 10, 6, 3, T.scaf); soft(M, 12, 3.4, z - s * 10, 6, 3, T.scaf);
      box(M, -9, 0, z - s * 13, 1, 1.4, 4, T.fence); box(M, 9, 0, z - s * 13, 1, 1.4, 4, T.fence);
      dress(0, z, 22, 15, 5);
      pack(M, -12, 3.4, z - s * 10); pack(M, 12, 3.4, z - s * 10); pack(M, s * 45, 2.5, 0);
      flag(M, 0, 0, z); hill(M, s * 45, 2.5, 0); ammo(M, 0, 4.5, z);   // (on the fort's roof)
      for (let i = 0; i < 8; i++) spawn(M, -17.5 + i * 5, 0, z + s * (i % 2 ? 12 : 9), s < 0 ? 0 : 1);
    }
    pack(M, 9, 4.4, 0); hill(M, -9, 4.4, 0); ammo(M, -9, 4.4, 0);   // (the middle's: on the scaffolds beside Whispy)
    cloudBed(M, -60);
    const sky = kirbySky(M), fl = floaters(M);
    M.skyFrame = t => { sky(t); fl(t); };
  },
});

// ---------- Pokémon Stadium (8-16, teams): floating platforms 112 x 64 m inside the stadium ----------
export const POKEMON_STADIUM = meleeMap('stadium', 'Pokémon Stadium', [600, 0, 1700], {
  stage: 'pokemon-stadium', killY: -25, padColor: 0xff6a4a,
  music: { main: 'pstadium', alt: 'pokesta', chance: 12 },
  look: { bg: 0x000000, fog: 0x000000, near: 900, far: 4000, camFar: 7000, sun: 0xe0ecff, sunI: 0.8, hemiSky: 0x6f88d8, hemiGround: 0x2a3550, hemiI: 0.65, fill: 0xff7a50, fillI: 0.35,
    bloom: { strength: 0.55, radius: 0.35, threshold: 0.85 } },
  // the stadium (its bowl of stands, the big screen on it) round the platforms, as in Melee; far out, the skyline ring
  // (its open camera side patched) with the city between, scaled up so the mountains show over the stadium
  parts: [
    { n: ['g2_j1'], ref: ['g2_j1'], keepY: true, k: 0.75, at: [0, 0, 0], layers: true, glow: 0.85, glowSize: '64x64' },
    { n: ['g1_j1', 'g1_j3'], ref: ['g2_j1'], keepY: true, k: 0.75, at: [0, 0, 0], layers: true },
    { n: ['g1_j11'], ref: ['g1_j11'], keepY: true, k: 2.25, at: [0, 100, 0], bg: true, unlit: true, layers: true, fill: true },
    { n: ['g1_j10'], ref: ['g1_j11'], keepY: true, k: 2.25, at: [0, 100, 0], bg: true, glow: 0.7 },
  ],
  build(M) {
    const T = { field: lam(0xc8dcc8, 'GrdPSNormalBaseA', 6), steel: lam(0xd8dce4, 'GrdPStadiumSteelB', 4), wall: lam(0xe8eaf0, 'GrdPStadiumWallC', 4),
      wallD: lam(0xdfe2ea, 'GrdPStadiumWallD', 3), floor: lam(0xc8ccd4, 'GrdPStadiumFloorB', 3),
      ball: lam(0xffffff, 'GrdPSNormalBaseB', 12), dark: lam(0x9098a8, 'GrdPStadiumSteelJ', 3), pit: lam(0x707880, 'GrdPStadiumFloorB', 6), ground: lam(0x404848, 'GrdPStadiumOVBase', 40) };
    // the stadium's floor, under the platforms (below the kill height), and the ground out to the skyline
    cyl(M, 0, -78, 0, 350, 1, 32, T.pit, false); cyl(M, 0, -140, 0, 2600, 1, 48, T.ground, false);
    // the stage, on its own in the middle (top 2), its two platforms over it, the Poké Ball on top, its drum below
    box(M, 0, 0, 0, 26, 2, 14, [T.wallD, T.field]); // the Poké Ball: a disc with the texture's own UVs (it holds the whole ball; world-space tiling cut it in four)
    const ball = new THREE.Mesh(new THREE.CircleGeometry(6, 48), T.ball); ball.rotation.x = -Math.PI / 2; ball.position.set(0, 2.03, 0); ball.receiveShadow = true; M.group.add(ball);
    cyl(M, 0, -10, 0, 9, 10, 16, T.dark, false, 4);
    soft(M, -6.5, 5.4, 0, 8, 3, T.steel); soft(M, 6.5, 5.4, 0, 8, 3, T.steel);
    for (const s of [-1, 1]) {
      // the team's platform (x 19 to 56), its underside, a low bridge past the stage each side
      box(M, s * 37.5, -1.5, 0, 37, 1.5, 64, [T.steel, T.field]); box(M, s * 37.5, -7.5, 0, 30, 6, 52, T.dark, false);
      box(M, 0, -1, s * 20, 38, 1, 4, [T.steel, T.floor]);
      pad(M, s * 22, 0, -5, [s * 9, 2, -3], 2); pad(M, s * 22, 0, 5, [s * 9, 2, 3], 2);   // up onto the stage
      // a fort (x +-44): walls round the flag, its roof (y 4) up a ramp, doors to the middle
      const x = s * 44;
      box(M, x + s * 5, 0, 0, 1, 4, 16, T.wall); box(M, x, 0, 8, 11, 4, 1, T.wall); box(M, x, 0, -8, 11, 4, 1, T.wall);
      box(M, x - s * 5, 0, 5, 1, 4, 6, T.wall); box(M, x - s * 5, 0, -5, 1, 4, 6, T.wall);
      box(M, x, 4, 0, 11, 0.5, 17, [T.steel, T.floor]);
      ramp(M, x - s * 2, 19, x - s * 2, 8.5, 0, 4.5, 4, T.floor);
      // the high bridges along the long sides (y 4), ramps up on the team platforms
      box(M, 0, 3.5, s * 29.5, 60, 0.5, 5, [T.dark, T.floor]);
      ramp(M, -40, s * 29.5, -30, s * 29.5, 0, 4, 5, T.floor); ramp(M, 40, s * 29.5, 30, s * 29.5, 0, 4, 5, T.floor);
      // cover
      box(M, -24, 0, s * 12, 3, 3, 3, T.steel); box(M, 24, 0, -s * 12, 3, 3, 3, T.steel);
      box(M, -30, 0, -s * 18, 6, 1.4, 1, T.wallD); box(M, 30, 0, s * 18, 6, 1.4, 1, T.wallD);
      box(M, s * 30, 0, 0, 1, 1.4, 8, T.wallD);
      pack(M, 0, 4, s * 29.5); pack(M, x, 4.5, 0);
      flag(M, x, 0, 0); hill(M, 0, 4, s * 29.5); ammo(M, s * 30, 0, s * 10); ammo(M, s * 30, 0, -s * 10);   // (either side of the low wall)
      ammo(M, -s * 10, 0, s * 20); ammo(M, s * 52, 0, -s * 24);   // (the low bridge; the platform's back corner)
      for (const sx of [40, 47]) for (const sz of [-15, -11.5, 11.5, 15]) spawn(M, s * sx, 0, sz, s < 0 ? 0 : 1);   // beside the fort
    }
    pack(M, 0, 2, 0); hill(M, 0, 2, 0);
  },
});

// ---------- Subspace Fortress (Primid Horde, 1-4 players): a CoD Zombies-style survival map (horde.js) ----------
// Hub and spokes that loop: the start room (Battlefield's ruins) opens east and west to Final Destination's hall and
// Yoshi's Story's papercraft workshop; both of those open north into Pokémon Stadium's concourse, so the three outer
// rooms and the hub make a ring. Doors cost coins (horde.js). Every barrier is a window in an outside wall with a small
// Subspace yard behind it, where Primids come out of the Shadow Bugs. Walls are 9 m (no jumping out); no ceilings
// (the third-person camera). Local metres, floor y 0.
const HW = 9;   // wall height
// a wall along x at z (from x0 to x1) or along z at x, with openings [{ c (centre along the wall), w, h }]: a lintel over each
function wallRun(M, axis, at, a0, a1, holes, mat, th = 0.8) {
  const hs = [...holes].sort((p, q) => p.c - q.c); let a = a0;
  const seg = (s0, s1, y0, h) => { if (s1 - s0 < 0.01) return; const c = (s0 + s1) / 2, L = s1 - s0;
    if (axis === 'x') box(M, c, y0, at, L, h, th, mat); else box(M, at, y0, c, th, h, L, mat); };
  for (const o of hs) { seg(a, o.c - o.w / 2, 0, HW); seg(o.c - o.w / 2, o.c + o.w / 2, o.h, HW - o.h); a = o.c + o.w / 2; }
  seg(a, a1, 0, HW);
}
export const SUBSPACE_FORTRESS = meleeMap('fortress', 'Primid Test Map 1', [2600, 0, -1400], {
  stage: 'battlefield', moreTex: ['final-destination', 'yoshis-story', 'pokemon-stadium'], killY: -30, padColor: 0xb060ff,
  music: { main: 'sp_zako' },
  look: { bg: 0x120820, fog: 0x1c0e30, near: 40, far: 220, camFar: 600, sun: 0xd8c0ff, sunI: 0.7, hemiSky: 0x9a7cff, hemiGround: 0x2a1040, hemiI: 0.7, fill: 0x8040ff, fillI: 0.35 },
  build(M) {
    const T = {
      bfFloor: lam(0x6a6478, 'GrdBattleWall5', 4), bfWall: lam(0x8a84a0, 'GrdBattleWall4', 4.5), bfBand: lam(0xb4acc8, 'GrdBattleWall0', 2),
      fdFloor: lam(0x3c3c46, 'GrdLastTile2', 1.4), fdWall: lam(0x4a4a5a, 'GrdLastWall1', 2), fdEdge: glow(0xff3fd2, 'GrdLastLine2', 1.5),
      ysFloor: lam(0xffffff, 'GrdStoryPE', 3), ysWall: lam(0xffffff, 'GrdStoryPA', 3), ysRim: lam(0xffffff, 'GrdStoryPC', 2),
      psFloor: lam(0xc8ccd4, 'GrdPStadiumFloorB', 3), psWall: lam(0xe8eaf0, 'GrdPStadiumWallC', 4), psSteel: lam(0xd8dce4, 'GrdPStadiumSteelB', 4),
      yard: lam(0x3a2a50, 'GrdBattleWall5', 3), yardWall: lam(0x2a2040, 'GrdBattleWall4', 3), bug: glow(0x9040ff),
    };
    M.world = true; M.runes = []; M.weapons = []; M.vehicles = [];   // (world.js: pickups held, rockets, the horde's hooks)
    const H = M.horde = { zones: { hub: 'Battlefield Ruins', west: 'Final Destination Hall', east: "Yoshi's Story Workshop", north: 'Pokémon Stadium Concourse' },
      doors: [], barriers: [], wallbuys: [], boxSpots: [], spawners: [], start: [] };
    const ZR = (zone, x, z, w, d) => ({ zone, x0: M.o.x + x - w / 2, x1: M.o.x + x + w / 2, z0: M.o.z + z - d / 2, z1: M.o.z + z + d / 2 });
    H.rooms = [ZR('hub', 0, 0, 18, 18), ZR('west', -22, 0, 18, 18), ZR('east', 22, 0, 18, 18), ZR('north', 0, 22, 62, 14)];   // (horde.js zoneAt)
    const WIN = { w: 2.2, h: 2.6 }, DOOR = { w: 4, h: 4 };
    // floors (rooms and the corridors between them)
    box(M, 0, -0.5, 0, 18, 0.5, 18, T.bfFloor); box(M, -22, -0.5, 0, 18, 0.5, 18, T.fdFloor); box(M, 22, -0.5, 0, 18, 0.5, 18, T.ysFloor);
    box(M, 0, -0.5, 22, 62, 0.5, 14, T.psFloor);
    box(M, -11, -0.5, 0, 4, 0.5, 4, T.bfFloor); box(M, 11, -0.5, 0, 4, 0.5, 4, T.bfFloor);
    box(M, -22, -0.5, 12, 4, 0.5, 6, T.fdFloor); box(M, 22, -0.5, 12, 4, 0.5, 6, T.ysFloor);
    // a barrier: a window at (x, z) in a wall whose inside is along n; its yard (6 x 5, walled) out behind it
    const barrier = (zone, x, z, nx, nz) => {
      const ox = x - nx * 3.3, oz = z - nz * 3.3;   // the yard's middle
      box(M, ox, -0.5, oz, nx ? 5.2 : 6, 0.5, nz ? 5.2 : 6, T.yard);
      box(M, x - nx * 0.6, -0.5, z - nz * 0.6, nx ? 2.8 : WIN.w + 0.4, 0.5, nz ? 2.8 : WIN.w + 0.4, T.yard);   // the sill: floor through the window, from the yard to the room
      if (nx) { box(M, x - nx * 5.9, 0, z, 0.8, HW, 6, T.yardWall); box(M, ox, 0, z - 3.4, 5.2, HW, 0.8, T.yardWall); box(M, ox, 0, z + 3.4, 5.2, HW, 0.8, T.yardWall); }
      else { box(M, x, 0, z - nz * 5.9, 6, HW, 0.8, T.yardWall); box(M, x - 3.4, 0, oz, 0.8, HW, 5.2, T.yardWall); box(M, x + 3.4, 0, oz, 0.8, HW, 5.2, T.yardWall); }
      box(M, ox, 0.01, oz, 2.4, 0.04, 2.4, T.bug, false);   // the Shadow Bug patch they come out of
      H.barriers.push({ zone, c: V(M, x, 0, z), n: [nx, nz], w: WIN.w, h: WIN.h, spawn: V(M, ox - nx * 0.8, 0, oz - nz * 0.8), out: V(M, x - nx * 0.55, 0, z - nz * 0.55), in: V(M, x + nx * 1.1, 0, z + nz * 1.1) });
      return { c: nx ? z : x, ...WIN };
    };
    // a floor spawner: a Shadow Bug patch in a room that Primids come straight out of (no barrier to board up), as the
    // ground spawns and open entrances of CoD's maps
    const spawner = (zone, x, z) => { box(M, x, 0.01, z, 1.8, 0.04, 1.8, T.bug, false); H.spawners.push({ zone, at: V(M, x, 0, z) }); };
    const door = (id, zones, cost, x, z, axis) => { H.doors.push({ id, zones, cost, c: V(M, x, 0, z), axis, w: DOOR.w, h: DOOR.h }); return { c: axis === 'x' ? x : z, ...DOOR }; };
    // Hub (Battlefield's ruins): 18 x 18, three windows, doors west and east; the box's first spot and the Blaster
    wallRun(M, 'x', -9, -9.4, 9.4, [barrier('hub', -4.5, -9.4, 0, 1), barrier('hub', 4.5, -9.4, 0, 1)], T.bfWall);
    wallRun(M, 'x', 9, -9.4, 9.4, [barrier('hub', 0, 9.4, 0, -1)], T.bfWall);
    wallRun(M, 'z', -9, -9, 9, [door('hubWest', ['hub', 'west'], 750, -9, 0, 'z')], T.bfWall);
    wallRun(M, 'z', 9, -9, 9, [door('hubEast', ['hub', 'east'], 750, 9, 0, 'z')], T.bfWall);
    for (const s of [-1, 1]) { box(M, 0, 2.6, s * 8.55, 18, 0.5, 0.12, T.bfBand, false); box(M, s * 8.55, 2.6, 0, 0.12, 0.5, 18, T.bfBand, false); }
    box(M, 0, 0, 0, 3, 1.1, 3, T.bfWall);   // a low ruin block in the middle (cover, something to circle)
    H.boxSpots.push({ at: V(M, -6, 0, -6.6), ry: 0 });
    H.wallbuys.push({ id: 'sfaBlaster', cost: 500, at: V(M, 4.5, 1.6, 8.55), n: [0, -1] });
    for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) H.start.push(V(M, x, 0, z));
    // corridors west and east (4 m, walled)
    for (const s of [-1, 1]) { box(M, s * 11, 0, 2.4, 4, HW, 0.8, T.bfWall); box(M, s * 11, 0, -2.4, 4, HW, 0.8, T.bfWall); }
    // West: Final Destination's hall (18 x 18): windows west and south, a door north; the Machine Gun
    wallRun(M, 'z', -31, -9, 9, [barrier('west', -31.4, 0, 1, 0)], T.fdWall);
    wallRun(M, 'x', -9, -31.4, -12.6, [barrier('west', -22, -9.4, 0, 1)], T.fdWall);
    wallRun(M, 'x', 9, -31.4, -12.6, [door('westNorth', ['west', 'north'], 1000, -22, 9, 'x')], T.fdWall);
    wallRun(M, 'z', -13, -9, 9, [{ c: 0, w: 4, h: 4 }], T.fdWall);
    for (const s of [-1, 1]) box(M, -22, 0.02, s * 4, 14, 0.04, 0.12, T.fdEdge, false);
    box(M, -22, 0, 0, 2, 2.5, 6, T.fdWall);   // a pillar to circle
    H.boxSpots.push({ at: V(M, -28.2, 0, -6.5), ry: Math.PI / 2 });
    H.wallbuys.push({ id: 'sfaMachineGun', cost: 1000, at: V(M, -30.55, 1.6, 6), n: [1, 0] });
    // East: Yoshi's Story's workshop (18 x 18), the mirror of the hall
    wallRun(M, 'z', 31, -9, 9, [barrier('east', 31.4, 0, -1, 0)], T.ysWall);
    wallRun(M, 'x', -9, 12.6, 31.4, [barrier('east', 22, -9.4, 0, 1)], T.ysWall);
    wallRun(M, 'x', 9, 12.6, 31.4, [door('eastNorth', ['east', 'north'], 1000, 22, 9, 'x')], T.ysWall);
    wallRun(M, 'z', 13, -9, 9, [{ c: 0, w: 4, h: 4 }], T.ysWall);
    for (const s of [-1, 1]) box(M, 22, 2.6, s * 8.55, 18, 0.5, 0.12, T.ysRim, false);
    for (const [x, z] of [[18, 4], [26, -4]]) box(M, x, 0, z, 2.2, 2.2, 2.2, T.ysRim);   // cardboard crates
    H.boxSpots.push({ at: V(M, 28.2, 0, 6.5), ry: -Math.PI / 2 });
    // the corridors north (4 x 6)
    for (const s of [-1, 1]) for (const e of [-1, 1]) box(M, s * 22 + e * 2.4, 0, 12, 0.8, HW, 6, s < 0 ? T.fdWall : T.ysWall);
    // North: Pokémon Stadium's concourse (62 x 14): two windows north, the doors in from the hall and the workshop
    wallRun(M, 'x', 29.4, -31.4, 31.4, [barrier('north', -15, 29.4, 0, -1), barrier('north', 15, 29.4, 0, -1)], T.psWall);
    wallRun(M, 'x', 15, -31.4, 31.4, [{ c: -22, w: 4, h: 4 }, { c: 22, w: 4, h: 4 }], T.psWall);
    wallRun(M, 'z', -31, 15, 29.4, [], T.psWall); wallRun(M, 'z', 31, 15, 29.4, [], T.psWall);
    for (const x of [-8, 8]) box(M, x, 0, 22, 3, 3, 3, T.psSteel);
    H.boxSpots.push({ at: V(M, 0, 0, 27.4), ry: Math.PI });
    spawner('hub', -6.5, 6.5);
    spawner('west', -17, -6); spawner('west', -27, 3.5);
    spawner('east', 27, 3.5); spawner('east', 17, -5.5);
    spawner('north', -27, 22); spawner('north', 27, 22); spawner('north', 0, 19.5);
    // the roof: one solid slab on the walls' tops over the whole fortress, yards included, so no one flies over a wall
    // into a room they haven't opened. Invisible (collision only), so the sky and the light stay as they were.
    const roof = box(M, 0, HW, 10, 77, 1.5, 53, T.yardWall); roof.visible = false; roof.castShadow = roof.receiveShadow = false;
    for (const p of H.start) M.spawns.push(p);
  },
});

// ---------- The Research Facility (Primid Horde, 1-4 players; horde.js) ----------
// The Subspace Emissary's Research Facility (Parts I and II, Brawl stages 14 and 28) as a CoD Zombies-style survival
// map: Brawl's own textures (models/arena/brawl-research-materials.glb, ripped by tools/brawl-rip/stagetex.py) on a 3D
// layout of its places. A loop of five rooms joined by tight corridors, big and small: the Containment Lobby (start),
// the Main Lab (two storeys: a catwalk round three sides, ramps up, Part I's containment tanks), the Suit Chamber
// (Part II's room where Samus finds her Power Suit: small, red-lit), the Cargo Bay (Part II's crates and a loading dock)
// and the Reactor (Part II's ring room: 22 m tall, stepped decks). The lobby opens to the lab and the bay (750 each),
// the lab to the Exit (the old suit chamber: 3000, once every other door is open; horde.js), and the reactor is reached from either the lab or the bay (1250): a loop once
// both are open. Every room is roofed (no flying over a wall); windows are boarded barriers onto Subspace yards.
// the glow rising off a Shadow Bug pad: purple, brightest low and in the middle, fading up and out (additive)
let padGlowMat = null;
function padGlow() {
  if (padGlowMat) return padGlowMat;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const g = cv.getContext('2d');
  const v = g.createLinearGradient(0, 128, 0, 0); v.addColorStop(0, 'rgba(170,90,255,0.75)'); v.addColorStop(0.35, 'rgba(140,60,255,0.3)'); v.addColorStop(1, 'rgba(120,40,255,0)');
  g.fillStyle = v; g.fillRect(0, 0, 64, 128);
  g.globalCompositeOperation = 'destination-in'; const h = g.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.5, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = h; g.fillRect(0, 0, 64, 128);
  return padGlowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
}
const RF_WIN = { w: 2.2, h: 2.6 }, RF_DOOR = { w: 4, h: 4.2 }, RF_YH = 4, RF_TH = 0.6, RF_ENV = 0.25;   // (RF_ENV: the captured environment light's strength)
// a wall along axis ('x': it runs along x at z = at; 'z': along z at x = at) from a0 to a1, H tall, with openings
// (holes: { c, w, h }: from the floor to h, the wall above it closed to the top)
function wallH(M, axis, at, a0, a1, H, holes, mat, th = RF_TH) {
  const hs = [...holes].sort((p, q) => p.c - q.c); let a = a0;
  const seg = (s0, s1, y0, h) => { if (s1 - s0 < 0.01 || h < 0.01) return; const c = (s0 + s1) / 2, L = s1 - s0;
    if (axis === 'x') box(M, c, y0, at, L, h, th, mat); else box(M, at, y0, c, th, h, L, mat); };
  for (const o of hs) { seg(a, o.c - o.w / 2, 0, H); seg(o.c - o.w / 2, o.c + o.w / 2, o.h, H - o.h); a = o.c + o.w / 2; }
  seg(a, a1, 0, H);
}
export const RESEARCH_FACILITY = meleeMap('research', 'The Research Facility', [-2600, 0, 2600], {
  texFiles: ['brawl-research-materials.glb', 'brawl-fd-materials.glb'], killY: -30, padColor: 0x40d0ff,   // (the FD pack: the boss stage)
  music: { main: 'step-subspace.brstm' },   // (Brawl's Step: Subspace, the medley: sounds/music/stages, its own loop point)
  // very dark, high contrast (as Brawl's Part II, picture of the suit room): hard pools of light from the lamps
  // (spotlights down), cyan wall strips, blue floor lights along the walls, rows of small red LEDs, purple
  // light at every place Primids come in, the pod's green glow, flickering corridor lamps; strong bloom. All of them
  // share a fixed pool of real lights (research-look.js lightPool), and each room's ambient light is captured from the
  // room itself (captureEnv)
  look: { bg: 0x010205, fog: 0x020409, near: 12, far: 72, camFar: 400, sun: 0x7a96d0, sunI: 0, hemiSky: 0x22324e, hemiGround: 0x020306, hemiI: 0.07, fill: 0x2a56d8, fillI: 0.04,
    bloom: { strength: 0.85, radius: 0.42, threshold: 0.7 } },
  build(M) {
    // One family of textures (Part II's grey steel: 280im / 2801kd / 2802), all PBR metal (research-look.js metal: normal
    // and roughness maps from each texture), tinted dark; the floors darkest
    const mt = metal;
    const T = {
      floor: mt(0x5a606c, '2801kd_yuka08', 3, { metal: 0.5 }), wall: mt(0x8a90a0, '280im_wall04', 4), ceil: mt(0x4a5060, '2802kd_tenjou01', 4),
      cFloor: mt(0x50565f, '2802st_f02', 3), cWall: mt(0x7c8494, '2802tn_inwallA', 3),
      labFloor: mt(0x565c68, '2801kd_yuka07', 3, { metal: 0.5 }), labWall: mt(0x8a90a0, '280im_wall01', 5), labDeck: mt(0x6a7080, '2802st_f01', 2.5), labCeil: mt(0x40454f, '2802kd_tenjou01', 5),
      tank: mt(0xa0a8b8, 'kt_tank1b', 4, { rough: 0.5 }), tankTop: mt(0x8a90a0, 'kt_tank5', 3), handrail: mt(0xa8b0c0, 'Factry01handrail01', 2, { rough: 0.4 }),
      suitFloor: mt(0x6a6064, '2801kd_yuka01', 2.5), suitWall: mt(0x8a8288, '2801kd_kabe01', 3), suitCeil: mt(0x4a4448, '2802kd_tenjou01', 3), suitObj: mt(0x9a9aa4, '2801kd_obj05', 1.5),
      bayFloor: mt(0x4e545e, '2802tn_floor', 3, { metal: 0.45 }), bayWall: mt(0x7a8090, '2802tn_wall', 4), bayCeil: mt(0x40454f, '2802kd_tenjou01', 4), crate: mt(0x9a9080, 'Factry01Box01', 2.4, { metal: 0.35 }), dock: mt(0x5a606c, '2802st_yuka01', 3),
      reFloor: mt(0x4a505a, '2802st_yuka01', 3), reWall: mt(0x7a8090, '2802st_wall01', 4), reCeil: mt(0x3a3f48, '2802st_kabe01', 4), reDeck: mt(0x6a7080, '2802st_f02', 3),
      base: mt(0x5a606c, '280im_wallbase', 2, { rough: 0.85 }), rib: mt(0x7c8494, '280im_hasira', 2.2, { rough: 0.55 }), frame: mt(0x6a7080, '280im_hasira', 1.5),
      groove: new THREE.MeshStandardMaterial({ color: 0x07080b, metalness: 0.2, roughness: 0.95 }),
      strip: glow(0x7adcff), blue: glow(0x4a90ff), led: glow(0x66d4ff), red: glow(0xffffff, '2802tn_red_light', 1.5), redLed: glow(0xff3020),
      yard: mt(0x5a5068, 'Factry01Floar04', 3, { metal: 0.45 }), yardWall: mt(0x4c4458, 'Factry01Wall08', 3),   // (baked, as the rooms: lit by the yard's purple)
    };
    const D = batcher(M), walls = [], rooms = [], flick = [], zones = [], pool = lightPool(M.group, zones);
    // (the baked light: the rooms' and corridors' insides and the solid things in them; research-look.js bakeLight)
    const aoZones = [], occs = [], solid = (x, y0, z, w, h, d, mat) => { occs.push([x, y0, z, w, h, d]); return box(M, x, y0, z, w, h, d, mat); };
    // a wall's detail (added at the end, once the wall-buys are known): see the detail pass below
    // (f: its inside face's side, +1 or -1: only that face gets detail; ri: its room, for the detail's materials; trim:
    // how far its ends stop short, so the detail of walls that run on into the next wall stays out of it)
    const detail = (axis, at, a0, a1, h, holes, f, ri, trim = RF_TH / 2) => walls.push({ axis, at, a0: a0 + trim, a1: a1 - trim, h, holes, f, ri });
    const wallR = (axis, at, a0, a1, h, holes, mat) => {
      wallH(M, axis, at, a0, a1, h, holes, mat);
      const ri = rooms.length - 1, r = rooms[ri], mid = axis === 'x' ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
      detail(axis, at, a0, a1, h, holes, Math.sign(mid - at), ri);
    };
    M.world = true; M.runes = []; M.weapons = []; M.vehicles = [];   // (world.js: pickups held, rockets, the horde's hooks)
    const H = M.horde = {
      zones: { hub: 'Containment Lobby', hall: 'Main Lab', suit: 'Exit', cargo: 'Cargo Bay', reactor: 'Reactor' },
      doors: [], barriers: [], wallbuys: [], boxSpots: [], spawners: [], start: [], machines: [] };
    // each room's floor plan with its zone, in world coordinates (horde.js zoneAt: which room a point is in; a corridor counts as the nearest room)
    const ZR = (zone, x0, x1, z0, z1) => ({ zone, x0: M.o.x + x0, x1: M.o.x + x1, z0: M.o.z + z0, z1: M.o.z + z1 });
    H.rooms = [ZR('hub', -10, 10, -10, 10), ZR('hall', -22, 22, 14, 44), ZR('suit', -40, -26, 22, 36), ZR('cargo', 14, 50, -13, 13), ZR('reactor', 28, 52, 20, 44)];
    // a room: floor, ceiling (over its walls too); the walls come separately (their openings)
    const room = (x0, x1, z0, z1, h, fl, ce) => { rooms.push({ x0, x1, z0, z1, h }); zones.push({ x0, x1, z0, z1 }); aoZones.push({ x0: x0 + RF_TH / 2, x1: x1 - RF_TH / 2, y0: 0, y1: h, z0: z0 + RF_TH / 2, z1: z1 - RF_TH / 2 }); box(M, (x0 + x1) / 2, -0.5, (z0 + z1) / 2, x1 - x0 + RF_TH, 0.5, z1 - z0 + RF_TH, fl); box(M, (x0 + x1) / 2, h, (z0 + z1) / 2, x1 - x0 + RF_TH, 0.6, z1 - z0 + RF_TH, ce); };
    // a corridor between two rooms' walls, along x (at z, x0..x1) or z (at x, z0..z1): 4 m wide, roofed at the doors' height
    // (a0, a1: the two rooms' wall lines; the corridor's floor, roof and walls run between the walls' outer faces only:
    // inside the doorways the rooms' own walls, floors and the door frames are the surfaces, nothing laid over them)
    const corridor = (axis, at, a0, a1, fl = false) => {   // (fl: its lamp flickers)
      const c = (a0 + a1) / 2, L = a1 - a0 - RF_TH, hw = RF_DOOR.w / 2 + RF_TH / 2;
      zones.push(axis === 'x' ? { x0: a0 + RF_TH / 2, x1: a1 - RF_TH / 2, z0: at - 2, z1: at + 2 } : { x0: at - 2, x1: at + 2, z0: a0 + RF_TH / 2, z1: a1 - RF_TH / 2 });
      aoZones.push({ ...zones[zones.length - 1], y0: 0, y1: RF_DOOR.h });
      if (axis === 'x') { box(M, c, -0.5, at, L, 0.5, RF_DOOR.w, T.cFloor); box(M, c, RF_DOOR.h, at, L, 0.6, RF_DOOR.w + 2 * RF_TH, T.ceil); for (const s of [-1, 1]) box(M, c, 0, at + s * hw, L, RF_DOOR.h, RF_TH, T.cWall); }
      else { box(M, at, -0.5, c, RF_DOOR.w, 0.5, L, T.cFloor); box(M, at, RF_DOOR.h, c, RF_DOOR.w + 2 * RF_TH, 0.6, L, T.ceil); for (const s of [-1, 1]) box(M, at + s * hw, 0, c, RF_TH, RF_DOOR.h, L, T.cWall); }
      const led = fl ? T.led.clone() : T.led;
      if (axis === 'x') box(M, c, RF_DOOR.h - 0.08, at, L, 0.06, 0.3, led, false); else box(M, at, RF_DOOR.h - 0.08, c, 0.3, 0.06, L, led, false);
      const v = pool.add({ p: [axis === 'x' ? c : at, RF_DOOR.h - 0.6, axis === 'x' ? at : c], color: 0x3fbcff, I: 1.5, dist: 8 });
      if (fl) { v.live = true; flick.push({ v, mat: led }); }   // (a flickering lamp stays a live light: not baked)
      for (const s of [-1, 1]) detail(axis, at + s * hw, a0 + RF_TH / 2, a1 - RF_TH / 2, RF_DOOR.h, [], -s, 0, 0);
    };
    const hole = c => ({ c, w: RF_DOOR.w, h: RF_DOOR.h });
    // a barrier: a window in the wall on line (x, z) whose inside is along n; its Subspace yard (6 x 5, walled and
    // roofed) out behind it, where Primids come out of the Shadow Bugs
    const barrier = (zone, x, z, nx, nz) => {
      const cx = x - nx * RF_TH / 2, cz = z - nz * RF_TH / 2, ox = cx - nx * 2.9, oz = cz - nz * 2.9;   // (the wall's outer face; the yard's middle)
      const wx = nx ? 5 : 6, wz = nz ? 5 : 6;
      box(M, ox, -0.5, oz, wx, 0.5, wz, T.yard); box(M, ox, RF_YH, oz, wx + 1, 0.6, wz + 1, T.yardWall);
      box(M, cx - nx * 0.2, -0.5, cz - nz * 0.2, nx ? 0.4 : RF_WIN.w + 0.4, 0.5, nz ? 0.4 : RF_WIN.w + 0.4, T.yard);   // (the sill: just the gap between the room's floor and the yard's)
      if (nx) { box(M, cx - nx * 5.7, 0, cz, RF_TH, RF_YH, 6.6, T.yardWall); for (const s of [-1, 1]) box(M, ox, 0, cz + s * 3.3, 5, RF_YH, RF_TH, T.yardWall); }
      else { box(M, cx, 0, cz - nz * 5.7, 6.6, RF_YH, RF_TH, T.yardWall); for (const s of [-1, 1]) box(M, cx + s * 3.3, 0, oz, RF_TH, RF_YH, 5, T.yardWall); }
      aoZones.push({ x0: ox - wx / 2, x1: ox + wx / 2, y0: 0, y1: RF_YH, z0: oz - wz / 2, z1: oz + wz / 2 });   // (the yard's surfaces get the bake)
      spawnPad(ox, oz);
      pool.add({ p: [ox, 2.6, oz], color: 0xa040ff, I: 5, dist: 11 });   // (Subspace's purple, out through the window: where they come in)
      H.barriers.push({ zone, c: V(M, cx, 0, cz), n: [nx, nz], w: RF_WIN.w, h: RF_WIN.h, spawn: V(M, ox - nx * 0.8, 0, oz - nz * 0.8), out: V(M, cx - nx * 0.55, 0, cz - nz * 0.55), in: V(M, cx + nx * 1.1, 0, cz + nz * 1.1) });
      return { c: nx ? z : x, ...RF_WIN };
    };
    // the Shadow Bug pad in a yard: a raised steel plinth with a glowing purple ring set in it, and a soft purple glow
    // rising off it (Subspace's colour, seen through the window)
    const spawnPad = (x, z) => {
      box(M, x, 0, z, 2.4, 0.1, 2.4, T.base, false); box(M, x, 0.1, z, 1.9, 0.06, 1.9, T.rib, false);
      floorRing(M.group, x, z, 0.45, 0.95, 0x9a40ff, 0.17); floorRing(M.group, x, z, 0.0, 0.5, 0x4a1890, 0.165);
      for (const r of [0, Math.PI / 2]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.2), padGlow()); c.position.set(x, 1.75, z); c.rotation.y = r; c.renderOrder = 1; M.group.add(c); }
    };
    const door = (id, zones, cost, x, z, axis) => H.doors.push({ id, zones, cost, c: V(M, x, 0, z), axis, w: RF_DOOR.w, h: RF_DOOR.h });
    // a perk station (horde.js PERKS) or the Upgrade Station ('pap', wider): a round glass case on a pedestal, just off the
    // wall on line (x, z), facing n. Here only its collider (a hidden cylinder); horde.js builds the look and puts the
    // Brawl item turning inside. c: its middle on the floor; at: where a player stands to use it
    const machine = (id, x, z, nx, nz) => {
      const pap = id === 'pap', r = pap ? 0.9 : 0.6, h = pap ? 2.1 : 2.25, fx = x + nx * RF_TH / 2, fz = z + nz * RF_TH / 2, cx = fx + nx * (r + 0.25), cz = fz + nz * (r + 0.25);
      cyl(M, cx, 0, cz, r, h, 16, T.base).visible = false; occs.push([cx, 0, cz, 2 * r, h, 2 * r]);
      H.machines.push({ id, c: V(M, cx, 0, cz), face: V(M, cx, 0, cz), at: V(M, cx + nx * (r + 0.7), 0, cz + nz * (r + 0.7)), n: [nx, nz], r, h });
    };
    const spawner = (zone, x, y, z) => {   // (Primids come up out of the floor here: a purple ring and light mark it)
      H.spawners.push({ zone, at: V(M, x, y, z) });
      floorRing(M.group, x, z, 0.7, 1.5, 0x9a40ff, y); pool.add({ p: [x, y + 0.8, z], color: 0xa040ff, I: 2.5, dist: 7 });
    };
    // a lamp: a spotlight down (a hard pool of light; o.at: aimed there instead) and, unless o.panel is false, its LED
    // panel; o.shadow: it casts shadows (a few only: each is another render of the map)
    const lamp = (x, y, z, color, I, dist, o = {}) => {
      pool.add({ p: [x, y, z], at: o.at || [x, 0, z], color, I, dist, angle: o.angle ?? 0.95, shadow: !!o.shadow });
      if (o.panel !== false) box(M, x, y + 0.12, z, 1.6, 0.06, 0.4, T.led, false);
    };
    // a floor light: a glowing bar on the floor along the wall (at the wall's face x, z; n: into the room), lighting
    // the wall up from below and the floor round it
    const floorLight = (x, z, nx, nz, c = 0x52c8ff, mat = T.strip) => {   // (the ceiling strips' own glow and light colour)
      D.box(x + nx * 0.25, 0, z + nz * 0.25, nx ? 0.18 : 2.6, 0.07, nx ? 2.6 : 0.18, mat);
      pool.add({ p: [x + nx * 0.7, 0.45, z + nz * 0.7], color: c, I: 3, dist: 7 });
    };
    // the light strips: cool white, each a light (one every ~14 m of strip, half a metre out from the wall)
    const strip = (axis, at, a0, a1, y, c = 0) => {   // (c: the room's middle across the wall, to know which way is in)
      if (axis === 'x') box(M, (a0 + a1) / 2, y, at, a1 - a0, 0.25, 0.08, T.strip, false); else box(M, at, y, (a0 + a1) / 2, 0.08, 0.25, a1 - a0, T.strip, false);
      const n = Math.max(1, Math.round((a1 - a0) / 14)), out = -Math.sign(at - c) * 0.5;
      for (let i = 0; i < n; i++) {
        const a = a0 + (a1 - a0) * (i + 0.5) / n;
        pool.add({ p: axis === 'x' ? [a, y - 0.3, at + out] : [at + out, y - 0.3, a], color: 0x52c8ff, I: 1.6, dist: 16 });
      }
    };

    // Containment Lobby (start): 20 x 20, 7 m; three windows; the lab north, the bay east; the Blaster
    room(-10, 10, -10, 10, 7, T.floor, T.ceil);
    wallR('x', -10, -10.3, 10.3, 7, [barrier('hub', -5, -10, 0, 1), barrier('hub', 5, -10, 0, 1)], T.wall);
    wallR('z', -10, -10, 10, 7, [barrier('hub', -10, 3, 1, 0)], T.wall);
    wallR('x', 10, -10.3, 10.3, 7, [hole(0)], T.wall);
    wallR('z', 10, -10, 10, 7, [hole(0)], T.wall);
    for (const s of [-1, 1]) { strip('x', s * 9.65, -9, 9, 5.6); strip('z', s * 9.65, -9, 9, 5.6); }
    solid(-4, 0, 4, 2.4, 1.2, 2.4, T.crate); solid(4.5, 0, -2.5, 1.2, 1.2, 4, T.crate);   // a little cover
    H.boxSpots.push({ at: V(M, 6.5, 0, -6.5), ry: 0 });
    H.wallbuys.push({ id: 'sfaBlaster', cost: 500, at: V(M, 5, 1.6, 9.65), n: [0, -1] });
    for (const [x, z] of [[-3, -3], [3, -3], [-3, 0.5], [2, 3]]) H.start.push(V(M, x, 0, z));
    machine('healer', -10, -6, 1, 0);
    spawner('hub', -6.5, 0, 7);
    corridor('z', 0, 10, 14); door('lobbyLab', ['hub', 'hall'], 750, 0, 12, 'x');
    corridor('x', 0, 10, 14, true); door('lobbyBay', ['hub', 'cargo'], 750, 12, 0, 'z');

    // Main Lab: 44 x 30, 16 m; a 6 m catwalk round the north, west and east walls (ramps up from the floor); four tanks
    room(-22, 22, 14, 44, 16, T.labFloor, T.labCeil);
    wallR('x', 14, -22.3, 22.3, 16, [hole(0)], T.labWall);
    wallR('x', 44, -22.3, 22.3, 16, [barrier('hall', -10, 44, 0, -1), barrier('hall', 10, 44, 0, -1)], T.labWall);
    wallR('z', -22, 14, 44, 16, [barrier('hall', -22, 18, 1, 0), hole(29)], T.labWall);
    wallR('z', 22, 14, 44, 16, [hole(32)], T.labWall);
    solid(0, 5.6, 41.5, 44, 0.4, 5, T.labDeck); solid(-19.5, 5.6, 28, 5, 0.4, 23, T.labDeck); solid(19.5, 5.6, 28, 5, 0.4, 23, T.labDeck);   // (top at 6)
    for (const x of [-12, 12]) ramp(M, x, 23.9, x, 39.05, 0, 6, 3, T.labDeck);
    box(M, 0, 6, 38.95, 20, 1.05, 0.12, T.handrail, false); for (const s of [-1, 1]) box(M, s * 16.95, 6, 28, 0.12, 1.05, 21, T.handrail, false);
    for (const [x, z] of [[-6, 24], [6, 24], [-6, 32], [6, 32]]) { cyl(M, x, 0, z, 1.6, 9, 16, [T.tank, T.tankTop]); occs.push([x, 0, z, 2.9, 9, 2.9]); box(M, x, 9, z, 0.5, 7, 0.5, T.labWall); }
    for (const s of [-1, 1]) strip('z', s * 21.65, 16, 42, 12);
    strip('x', 43.65, -20, 20, 12);
    H.boxSpots.push({ at: V(M, 15.5, 0, 40.5), ry: Math.PI });
    machine('mushroom', -12, 14, 0, 1); machine('reload', 22, 20, -1, 0);
    spawner('hall', 14, 0, 20); spawner('hall', -14, 0, 22); spawner('hall', 0, 6, 41.5);
    corridor('x', 29, -26, -22, true); door('labSuit', ['hall', 'suit'], 3000, -24, 29, 'z'); H.doors[H.doors.length - 1].exit = true;   // (the Exit: horde.js)
    corridor('x', 32, 22, 28); door('labReactor', ['hall', 'reactor'], 1250, 25, 32, 'z');

    // the Exit (was the Suit Chamber): 14 x 14, 6 m: tight and red-lit; the pedestal; the Machine Gun
    room(-40, -26, 22, 36, 6, T.suitFloor, T.suitCeil);
    wallR('z', -40, 22, 36, 6, [barrier('suit', -40, 29, 1, 0)], T.suitWall);
    wallR('x', 36, -40.3, -25.7, 6, [barrier('suit', -33, 36, 0, -1)], T.suitWall);
    wallR('x', 22, -40.3, -25.7, 6, [], T.suitWall);
    wallR('z', -26, 22, 36, 6, [hole(29)], T.suitWall);
    cyl(M, -33, 0, 29, 1.3, 0.9, 12, T.suitObj); occs.push([-33, 0, 29, 2.4, 0.9, 2.4]);   // (an empty pedestal: the suit itself is in the Main Lab's tank)
    for (const [x, z] of [[-39.6, 25], [-39.6, 33], [-26.4, 25], [-26.4, 33]]) box(M, x, 4.2, z, 0.1, 0.8, 1.2, T.red, false);
    H.wallbuys.push({ id: 'sfaMachineGun', cost: 1000, at: V(M, -33, 1.6, 22.35), n: [0, 1] });
    H.boxSpots.push({ at: V(M, -37, 0, 25.2), ry: 0 });
    spawner('suit', -36.5, 0, 33);

    // Cargo Bay: 36 x 26, 12 m; crate stacks (cover and footholds) and a loading dock
    room(14, 50, -13, 13, 12, T.bayFloor, T.bayCeil);
    wallR('z', 14, -13, 13, 12, [hole(0)], T.bayWall);
    wallR('x', -13, 13.7, 50.3, 12, [barrier('cargo', 24, -13, 0, 1), barrier('cargo', 40, -13, 0, 1)], T.bayWall);
    wallR('z', 50, -13, 13, 12, [barrier('cargo', 50, 0, -1, 0)], T.bayWall);
    wallR('x', 13, 13.7, 50.3, 12, [hole(40)], T.bayWall);
    for (const [x, z, y] of [[22, 5, 0], [24.4, 5, 0], [23.2, 5, 2.4], [32, -4, 0], [32, -6.4, 0], [34.4, -4, 0], [32, -4, 2.4], [44, 6.5, 0], [21, -7, 0]]) solid(x, y, z, 2.4, 2.4, 2.4, T.crate);
    solid(47, 0, -8.5, 6, 1.6, 9, T.dock); ramp(M, 41.9, -10, 44.05, -10, 0, 1.6, 3, T.dock);   // (the dock, a ramp up its west end)
    for (const s of [-1, 1]) strip('z', 14.35 + (s > 0 ? 35.3 : 0), -12, 12, 9, 32);
    H.boxSpots.push({ at: V(M, 30, 0, 10.5), ry: Math.PI });
    machine('bunny', 24, 13, 0, -1); machine('badge', 14, -8, 1, 0);
    spawner('cargo', 19, 0, 9.5); spawner('cargo', 40, 0, -8);
    corridor('z', 40, 13, 20, true); door('bayReactor', ['cargo', 'reactor'], 1250, 40, 16.5, 'x');

    // Reactor: 24 x 24, 22 m; the core; stepped decks in two corners (2 m, then 4 m)
    room(28, 52, 20, 44, 22, T.reFloor, T.reCeil);
    wallR('z', 28, 20, 44, 22, [hole(32)], T.reWall);
    wallR('x', 20, 27.7, 52.3, 22, [hole(40)], T.reWall);
    wallR('x', 44, 27.7, 52.3, 22, [barrier('reactor', 44, 44, 0, -1)], T.reWall);
    wallR('z', 52, 20, 44, 22, [barrier('reactor', 52, 32, -1, 0)], T.reWall);
    // the centre: Brawl's own containment pod (Part II's suit room, 280101.pac 281vAdvFactory01MS: the tower, its glass
    // and glow; Samus' Power Suit, gr_Samus00, inside it; tools/brawl-rip/stage2glb.py), 0.105 m a unit: 22 m, floor to
    // ceiling. A hidden cylinder is its collider; a green ring glows on the floor round it
    cyl(M, 40, 0, 32, 1.8, 22, 16, T.reDeck).visible = false; occs.push([40, 0, 32, 3.4, 22, 3.4]);
    floorRing(M.group, 40, 32, 2.0, 4.4, 0x30ffd0); M.podMats = [];
    for (const f of ['brawl-research-pod.glb', 'brawl-research-suit.glb']) loadGlb('models/arena/' + f, g => {
      const p = g.scene; p.scale.setScalar(0.105); p.rotation.y = Math.PI; p.position.set(40, 0, 32 - 65 * 0.105);   // (it stands at z -65 in Brawl's room, facing +z: turned to face the south door)
      p.traverse(o => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true;
        for (const m of [].concat(o.material)) {
          if (m.isMeshStandardMaterial) { m.metalness = 0.3; m.roughness = 0.45; m.envMap = M.envs ? M.envs[4] : metalEnv(); m.envMapIntensity = 1; M.podMats.push(m); }
          if (/kasan|light/i.test(m.name)) { m.blending = THREE.AdditiveBlending; m.transparent = true; m.depthWrite = false; o.castShadow = false; }   // (the glow billboard)
          if (/window/i.test(o.name)) { m.transparent = true; m.opacity = 1; m.depthWrite = false; o.castShadow = false;   // (the glass: its texture is ~12% alpha; full opacity, both
            m.side = THREE.DoubleSide; m.color.set(0xc0fff0); m.emissive.set(0x2a9a80); o.renderOrder = 1; }              //  sides and a faint green-cyan self-tint, so it reads as a pane all round)
        } });
      // the glass's glow (billboard_Plane01) only wraps the front half: in Brawl a billboard, turned to the camera. Here it
      // turns about the pod's axis (x 0, z -65 in the model) to face the camera, so the glass reads from every side
      const bills = []; p.traverse(o => { if (o.isMesh && /^billboard/i.test(o.name)) bills.push(o); });
      for (const o of bills) {
        const piv = new THREE.Group(); piv.position.set(0, 0, -65); o.parent.add(piv); piv.add(o); o.position.z += 65;
        o.onBeforeRender = (r, sc, cam) => {   // (r128 sets the model-view matrix after this: the turn lands this frame)
          _bv.setFromMatrixPosition(cam.matrixWorld); p.worldToLocal(_bv);
          piv.rotation.y = Math.atan2(_bv.x, _bv.z + 65); piv.updateMatrixWorld(true);
        };
      }
      M.group.add(p);
    });
    solid(32, 0, 40, 8, 2, 8, T.reDeck); solid(30, 2, 42, 4, 2, 4, T.reDeck);
    solid(49, 0, 24, 6, 2, 8, T.reDeck); solid(50, 2, 22, 4, 2, 4, T.reDeck);
    for (const y of [6, 12, 18]) { strip('z', 28.35, 21, 43, y, 40); strip('z', 51.65, 21, 43, y, 40); }
    H.boxSpots.push({ at: V(M, 46, 0, 40.5), ry: Math.PI });
    machine('pap', 36, 20, 0, 1);
    spawner('reactor', 34, 0, 29); spawner('reactor', 46, 0, 36); spawner('reactor', 30, 4, 42);

    // the lamps: cyan in the lobby, lab and bay; red in the suit chamber; the reactor lit green-cyan by its core
    lamp(0, 6.6, 0, 0x5cc8ff, 4, 16, { shadow: true });
    lamp(0, 14.5, 22, 0x4fc0ff, 5, 26, { shadow: true, angle: 0.7 }); lamp(0, 14.5, 35, 0x4fc0ff, 4, 26, { angle: 0.7 });
    lamp(0, 5.2, 41.5, 0x3fa8ff, 2, 9, { panel: false, angle: 1.1 });   // (under the catwalk's ceiling: its own light)
    lamp(-33, 5.6, 29, 0xff3a2a, 3.5, 12, { shadow: true, angle: 1.1 });
    lamp(24, 11.5, 0, 0x58c6ff, 4.5, 20, { shadow: true, angle: 0.8 }); lamp(41, 11.5, 0, 0x58c6ff, 4, 20, { angle: 0.8 });
    lamp(34, 21, 26, 0x5ee0ff, 4, 34, { shadow: true, angle: 0.6, at: [40, 2, 32] });   // (the reactor: one hard light on the pod)
    for (const [z, I] of [[32, 3.2], [29, 2.2]]) pool.add({ p: [40, 3.8, z], color: 0x30ffd0, I, dist: 14 });   // (its glass glows green, inside and out front)
    // blue floor lights along the walls (where nothing stands in front); red ones in the suit chamber
    for (const s of [-1, 1]) { floorLight(s * 6, 9.7, 0, -1); floorLight(9.7, s * 6, -1, 0); }
    for (const x of [-16, -8, 8, 16]) floorLight(x, 14.3, 0, 1);
    for (const x of [20, 28, 34]) floorLight(x, 12.7, 0, -1); for (const x of [18, 32]) floorLight(x, -12.7, 0, 1);
    floorLight(28.3, 24, 1, 0); floorLight(51.7, 40, -1, 0); floorLight(32, 20.3, 0, 1); floorLight(40, 43.7, 0, -1);
    floorLight(-39.7, 24.5, 1, 0, 0xff2a1a, T.redLed); floorLight(-39.7, 33.5, 1, 0, 0xff2a1a, T.redLed);

    // ---------- the detail: wall ribs, baseboards, etched seams, red LEDs, door frames; ceiling beams; floor seams ----------
    // (each room its own copies of the detail materials, so each takes its own room's captured light; the lobby and
    // the corridors share the originals. Nothing lies flush on another surface: the frames stand 4 cm into their
    // openings and 13 cm off the wall, past the baseboards)
    const nearBuy = (x, z, r) => H.wallbuys.some(w => Math.hypot(w.at.x - M.o.x - x, w.at.z - M.o.z - z) < r) || H.machines.some(w => Math.hypot(w.face.x - M.o.x - x, w.face.z - M.o.z - z) < r);
    const dms = [], dm = ri => dms[ri] || (dms[ri] = ri <= 0 ? { base: T.base, rib: T.rib, frame: T.frame, groove: T.groove } : { base: T.base.clone(), rib: T.rib.clone(), frame: T.frame.clone(), groove: T.groove.clone() });
    for (const w of walls) {
      const { axis, at, a0, a1, h, holes, f, ri } = w, hs = [...holes].sort((p, q) => p.c - q.c), spans = []; let a = a0;
      const { base, rib, frame, groove } = dm(ri);
      for (const o of hs) { spans.push([a, o.c - o.w / 2]); a = o.c + o.w / 2; } spans.push([a, a1]);
      const put = (c, off, y0, L, hh, dd, mat) => axis === 'x' ? D.box(c, y0, off, L, hh, dd, mat) : D.box(off, y0, c, dd, hh, L, mat);
      for (const o of hs) {   // a frame round each opening: posts and a lintel, through the wall
        for (const sd of [-1, 1]) put(o.c + sd * (o.w / 2 + 0.1), at, 0, 0.28, o.h + 0.26, RF_TH + 0.26, frame);
        put(o.c, at, o.h - 0.04, o.w + 0.48, 0.3, RF_TH + 0.26, frame);
      }
      for (const [s0, s1] of spans) {
        const L = s1 - s0; if (L < 0.4) continue;
        const face = at + f * RF_TH / 2, c = (s0 + s1) / 2;
        put(c, face + f * 0.05, 0, L, 0.35, 0.1, base);   // baseboard
        put(c, face + f * 0.012, 2.7, L, 0.05, 0.024, groove);   // an etched seam
        if (h > 5) { put(c, face + f * 0.06, h - 0.55, L, 0.3, 0.12, base); put(c, face + f * 0.012, h * 0.55, L, 0.05, 0.024, groove); }
        const n = Math.floor(L / 3.2);
        for (let k = 0; k < n; k++) {   // ribs, every other one with red LEDs
          const rc = s0 + (k + 0.5) * L / n;
          if (nearBuy(axis === 'x' ? rc : face, axis === 'x' ? face : rc, 1.3)) continue;
          put(rc, face + f * 0.07, 0, 0.34, h, 0.14, rib);
          if (k % 2 === 0) for (const y of h > 5 ? [1.1, 1.3, h - 1.2] : [1.1, 1.3]) put(rc, face + f * 0.145, y, 0.07, 0.07, 0.02, T.redLed);
        }
      }
    }
    rooms.forEach((r, ri) => {
      const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, { rib, groove } = dm(ri);
      if (r.x1 - r.x0 >= r.z1 - r.z0) for (let x = r.x0 + 4; x < r.x1 - 1; x += 4) D.box(x, r.h - 0.6, cz, 0.45, 0.6, r.z1 - r.z0, rib);   // ceiling beams the short way
      else for (let z = r.z0 + 4; z < r.z1 - 1; z += 4) D.box(cx, r.h - 0.6, z, r.x1 - r.x0, 0.6, 0.45, rib);
      for (let x = r.x0 + 4; x < r.x1 - 0.5; x += 4) D.box(x, 0, cz, 0.06, 0.012, r.z1 - r.z0, groove);   // floor seams
      for (let z = r.z0 + 4; z < r.z1 - 0.5; z += 4) D.box(cx, 0, z, r.x1 - r.x0, 0.012, 0.06, groove);
    });
    D.done();
    // each room's environment light (research-look.js captureEnv), once its textures are in (or after 20 s regardless)
    const envList = [
      { p: [0, 3.5, 0], mats: [T.floor, T.wall, T.ceil, T.cFloor, T.cWall, T.yard, T.yardWall, ...Object.values(dm(0))] },
      { p: [0, 8, 30], mats: [T.labFloor, T.labWall, T.labDeck, T.labCeil, T.tank, T.tankTop, T.handrail, ...Object.values(dm(1))] },
      { p: [-33, 3, 26], mats: [T.suitFloor, T.suitWall, T.suitCeil, T.suitObj, ...Object.values(dm(2))] },
      { p: [32, 5, 2], mats: [T.bayFloor, T.bayWall, T.bayCeil, T.crate, T.dock, ...Object.values(dm(3))] },
      { p: [34, 8, 38], mats: [T.reFloor, T.reWall, T.reCeil, T.reDeck, ...Object.values(dm(4))] },
    ];
    H.lamps = pool.lamps.map(v => V(M, v.p[0], v.p[1], v.p[2]));   // (world places of the lamps: horde.js casts the Mystery Crate's shadow from the nearest)
    M.lightmap = bakeLight(M.group, [...new Set(envList.flatMap(r => r.mats))], aoZones, occs, M.o, pool);   // (the lamps, prop shadows and AO, baked)
    const fl = flicker(flick); let waited = 0;
    M.tick = t => {
      fl(t);
      if (!M.envs && (++waited > 1200 || envList.every(r => r.mats.every(m => !m.userData.tex || m.normalMap)))) {
        envList[4].mats.push(...M.podMats);
        M.envs = captureEnv(M.group, pool, envList, RF_ENV);
      }
      pool.update(camera.position);
    };
    for (const p of H.start) M.spawns.push(p);
    M.boss = bossStage(M);   // (the final boss's floating stage, far off: horde-boss.js; not in the light bake)
  },
});

// ---------- the Research Facility's final boss stage (horde-boss.js: Master Hand) ----------
// A floating platform far from the facility (local BOSS_AT), blocked out as the Melee maps were and dressed in Brawl's
// Final Destination: its textures (models/arena/brawl-fd-materials.glb: base06's circuit panels on the floors, scaled up
// so they repeat little; base04 bands on the platform's sides, base10 / base09 panels and base03 caps on the structures,
// a glass01 circle,
// the pink line04 and blue line02 glow trims), the real stage's underside hung beneath (brawl-final-destination.glb,
// its top layers left out: the panels, props, sankaku and crystal) and its space backdrop, animated as Brawl's
// (brawl-fd-bg.glb, tools/brawl-rip/anim2glb.py; played by brawl-bg.js; it replaced the static brawl-fd-space.glb).
// No walls or ceiling: one platform, 84 x 64 m, chamfered. For phase 1 it carries structures: a dais in the middle, a
// tall plateau at each end with a long slope up, a ridge each side with slopes at both ends, cover blocks with a ramp.
// For Master Hand they sink away (horde-boss.js: their colliders taken out with hideTris) and the stage is flat.
const BOSS_AT = [0, 0, -300], BOSS_HX = 42, BOSS_HZ = 32;
// a prism: the outline (local [x, z] corners, in order round) from y0 up h; mat [top / bottom, sides]
function prism(M, pts, y0, h, mat, col = true) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
  return add(M, new THREE.Mesh(g, mat), col, [].concat(mat)[0].userData.tile || 4);   // (the top's tile size: the sides are bands)
}
const chamfer = (hx, hz, c) => [[-hx + c, -hz], [hx - c, -hz], [hx, -hz + c], [hx, hz - c], [hx - c, hz], [-hx + c, hz], [-hx, hz - c], [-hx, -hz + c]];
function bossStage(M) {
  const G = new THREE.Group(); G.position.set(...BOSS_AT); M.group.add(G); M.group.updateMatrixWorld(true);
  const o = M.o.clone().add(new THREE.Vector3(...BOSS_AT)), B = Object.create(M); B.group = G; B.o = o;   // (the helpers, building into G)
  const T = { floor: lam(0x9aa4c0, 'base06', 16), floor2: lam(0x7a84a6, 'base06', 8),   // (base06 large: a 16 m / 8 m grid, few repeats)
    side: band('base04', 1.5, 0, 2, 0xc8d0ff), wall: lam(0xa8b0d0, 'base10', 3), wall2: lam(0x9aa0c8, 'base09', 4),
    cap: lam(0xb0b8d8, 'base03', 2), glass: glow(0xb890ff, 'glass01', 6), pink: glow(0xff4fd8, 'line04', 2), blue: glow(0x6fd0ff, 'line02', 2) };
  // the platform: 1.5 m thick, its top y 0, pink-rimmed, a glass circle in the middle and blue lines quartering it
  prism(B, chamfer(BOSS_HX, BOSS_HZ, 9), -1.5, 1.5, [T.floor, T.side]);
  prism(B, chamfer(BOSS_HX + 0.08, BOSS_HZ + 0.08, 9.03), -0.3, 0.2, T.pink, false);
  cyl(B, 0, 0, 0, 10.5, 0.02, 32, T.glass, false);
  for (const [w, d] of [[80, 0.16], [0.16, 60]]) box(B, 0, 0, 0, w, 0.03, d, T.blue, false);
  // the structures (phase 1), and their triangles, so horde-boss.js can take them out
  const S = new THREE.Group(); G.add(S); const SB = Object.create(B); SB.group = S; const t0 = triTotal();
  const rim = (x, y, z, w, d) => trim(SB, x, y, z, w, d, T.pink);
  const HD = 1.4, HP = 3.5, HR = 2, HC = 2.2;   // heights (m): the dais, the plateaus, the ridges, the cover blocks
  box(SB, 0, 0, 0, 14, HD, 14, [T.wall2, T.floor2]); rim(0, HD, 0, 14.1, 14.1);                                     // the dais
  for (const s of [-1, 1]) {
    ramp(SB, s * 13, 0, s * 7, 0, 0, HD, 4, T.floor2);                                                              // up onto it
    box(SB, s * 32, 0, 0, 12, HP, 20, [T.wall, T.floor2]); rim(s * 32, HP, 0, 12.1, 20.1);                           // the plateaus
    ramp(SB, s * 18, 0, s * 26, 0, 0, HP, 5, T.floor2);                                                             // their long slopes
    box(SB, 0, 0, s * 22, 24, HR, 5, [T.wall2, T.floor2]); rim(0, HR, s * 22, 24.1, 5.1);                            // the ridges
    for (const e of [-1, 1]) {
      ramp(SB, e * 19, s * 22, e * 12, s * 22, 0, HR, 5, T.floor2);                                                 // slopes at both ends
      box(SB, e * 20, 0, s * 10, 4, HC, 4, [T.wall, T.cap]); rim(e * 20, HC, s * 10, 4.1, 4.1);                     // cover blocks
      ramp(SB, e * 20, s * 15.5, e * 20, s * 12, 0, HC, 3.4, T.floor2);                                              // ...a ramp up the outer side
    }
  }
  M.group.updateMatrixWorld(true);
  const tris = [t0, triTotal()];
  // decoration: the real Final Destination's underside, scaled to the platform (Brawl's baked vertex colours, unlit)
  const UNDER = /^StgFinal00stage\|(base5|base6|base9|base10|base62|base11|komono\d|sankaku1|line2)\||^crystal1\|/;
  loadGlb('models/arena/brawl-final-destination.glb', g => {
    const u = new THREE.Group(); u.scale.setScalar(0.477); u.position.y = -0.5;
    g.scene.traverse(c => { if (!c.isMesh || !UNDER.test(c.name)) return; const m = c.clone(); m.material = unlitOf(c.material); u.add(m); });
    G.add(u);
  }, () => console.info('brawl-final-destination.glb not loaded'));
  // and its space backdrop, animated (brawl-bg.js): on the camera while it's on the stage; cut at Brawl's camera plane, a
  // copy mirrored front to back fills the half behind (as the Melee backdrops are)
  const sky = [];
  for (const back of [false, true]) loadGlb('models/arena/brawl-fd-bg.glb', async g => {
    const P = await brawlBg(g, back, back ? -20000 : -10000), h = new THREE.Group(); h.add(P.root); if (back) h.scale.z = -1; h.visible = false;
    scene.add(h); sky.push({ P, h });
  }, () => console.info('brawl-fd-bg.glb not loaded'));
  let skyF = 0, skyAcc = 0, skyLast = 0;
  M.sky = { list: sky, get f() { return skyF; }, set f(v) { skyF = v; } };   // (the console: M.sky.f = a frame of its 9600-frame loop)
  const prev = M.bgFrame;
  M.bgFrame = t => {
    if (prev) prev(t);
    let on = Math.hypot(camera.position.x - o.x, camera.position.z - o.z) < 260; for (let q = G; q && on; q = q.parent) on = q.visible;
    if (!skyLast) skyLast = t; skyAcc = Math.min(skyAcc + t - skyLast, 0.25); skyLast = t;
    let n = 0; while (skyAcc >= 1 / 60) { skyAcc -= 1 / 60; skyF++; n++; }
    for (const { P, h } of sky) { h.visible = on; if (!on) continue; h.position.copy(camera.position); h.updateMatrixWorld(); P.uZ.value.setFromMatrixColumn(h.matrixWorld, 2).normalize(); if (n) P.step(skyF); }
  };
  const P = (x, y, z) => new THREE.Vector3(o.x + x, o.y + y, o.z + z);
  return {
    group: G, structs: S, tris, o, hx: BOSS_HX, hz: BOSS_HZ,
    spawns: [[0, 15], [0, -15], [9, 10], [-9, 10], [9, -10], [-9, -10], [16, 16], [-16, -16]].map(([x, z]) => P(x, 0, z)),
    pspawns: [[36, 24], [-36, 24], [36, -24], [-36, -24], [14, 29], [-14, 29], [14, -29], [-14, -29], [15, 7], [-15, -7]].map(([x, z]) => P(x, 0, z)),
    portal: V(M, -33, 0.9, 29),   // (the Exit's pedestal)
    look: { bg: 0x000000, fog: 0x06040e, near: 200, far: 1400, camFar: 7000, sun: 0xeae6ff, sunI: 1.05, hemiSky: 0xbab4ff, hemiGround: 0x2a1c44, hemiI: 0.78,
      bloom: { strength: 0.55, radius: 0.4, threshold: 0.8 } },
  };
}
// a ripped stage part's material as Brawl draws it: unlit (its own baked vertex colours); for the backdrop, no fog
function unlitOf(m, bg) {
  const u = new THREE.MeshBasicMaterial({ map: m.map, color: 0xffffff, vertexColors: m.vertexColors, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side, depthWrite: bg ? false : m.depthWrite, blending: m.blending });
  if (bg) u.fog = false; return u;
}

export const MELEE_MAPS = { battlefield: BATTLEFIELD, fd: FINAL_DESTINATION, yoshi: YOSHIS_STORY, dreamland: DREAMLAND, stadium: POKEMON_STADIUM, fortress: SUBSPACE_FORTRESS, research: RESEARCH_FACILITY };
