// The Research Facility's look (melee-maps.js RESEARCH_FACILITY): dark, high-contrast metal.
// - metal(): PBR materials (metalness + roughness) whose normal and roughness maps are made from Brawl's own textures
//   when they load (pbrMaps: the texture's shading read as height, so its panel seams and grooves catch the light;
//   dark grime is rough, bright plating smoother), reflecting a small dark room with a few lit panels (metalEnv).
// - flicker(): some corridor lamps drop out now and then (a light and its LED strip together).
// - lightPool(): every light in the map shares a fixed set of real lights (the nearest win); captureEnv(): each room's
//   ambient light and reflections captured from the room itself.
import * as THREE from 'three';
import { renderer } from '../core/renderer.js';

let env = null;
export function metalEnv() {
  if (env) return env;
  const s = new THREE.Scene(), basic = c => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
  s.add(new THREE.Mesh(new THREE.BoxGeometry(12, 6, 12), new THREE.MeshBasicMaterial({ color: 0x080b12, side: THREE.BackSide })));
  const panel = (c, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basic(c)); m.position.set(x, y, z); s.add(m); };
  panel(0x66d4ff, 0, 2.95, 0, 7, 0.05, 0.5); panel(0x66d4ff, 0, 2.95, 3, 7, 0.05, 0.3);   // ceiling lamps
  panel(0x3f9cff, -5.95, -0.5, -2, 0.05, 4, 0.4); panel(0x3f9cff, 5.95, -0.5, 2, 0.05, 4, 0.4);   // blue uplights
  panel(0xff2a1a, 0, -1.6, -5.95, 6, 0.06, 0.05); panel(0x30ffd0, 2, -1, 5.95, 1.6, 1.6, 0.05);
  const pm = new THREE.PMREMGenerator(renderer); env = pm.fromScene(s, 0.03).texture; pm.dispose();
  return env;
}
// a metal surface: o { metal, rough, env (reflection strength), bump (normal map strength) }
export function metal(color, tex, tile = 4, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color, metalness: o.metal ?? 0.6, roughness: o.rough ?? 0.75, envMap: metalEnv(), envMapIntensity: o.env ?? 0.55 });
  m.userData.tex = tex; m.userData.tile = tile; m.userData.pbr = o.bump ?? 1.4;
  return m;
}
const cache = new Map();
const canvasTex = (w, h, data) => {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;   // (as glTF's: not flipped)
};
// m (a metal() material) has its colour texture t: give it the normal and roughness maps made from that texture
export function pbrMaps(m, t) {
  const img = t.image; if (!img || !img.width) return;
  let c = cache.get(img);
  if (!c) {
    const w = img.width, h = img.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0); const src = g.getImageData(0, 0, w, h).data;
    const L = new Float32Array(w * h); for (let i = 0; i < w * h; i++) L[i] = (0.3 * src[i * 4] + 0.59 * src[i * 4 + 1] + 0.11 * src[i * 4 + 2]) / 255;
    const nd = g.createImageData(w, h), rd = g.createImageData(w, h), l = (x, y) => L[((y + h) % h) * w + (x + w) % w];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = l(x + 1, y - 1) + 2 * l(x + 1, y) + l(x + 1, y + 1) - l(x - 1, y - 1) - 2 * l(x - 1, y) - l(x - 1, y + 1);
      const sy = l(x - 1, y + 1) + 2 * l(x, y + 1) + l(x + 1, y + 1) - l(x - 1, y - 1) - 2 * l(x, y - 1) - l(x + 1, y - 1);
      let nx = -sx * 2.2, ny = -sy * 2.2, nz = 1; const k = 1 / Math.hypot(nx, ny, nz); nx *= k; ny *= k; nz *= k;
      const i = (y * w + x) * 4;
      nd.data[i] = (nx * 0.5 + 0.5) * 255; nd.data[i + 1] = (ny * 0.5 + 0.5) * 255; nd.data[i + 2] = (nz * 0.5 + 0.5) * 255; nd.data[i + 3] = 255;
      const r = Math.max(0.22, Math.min(1, 0.62 + (0.45 - L[y * w + x]) * 0.7 + Math.min(0.3, Math.hypot(sx, sy) * 0.4)));   // (roughness: three reads green)
      rd.data[i] = rd.data[i + 1] = rd.data[i + 2] = r * 255; rd.data[i + 3] = 255;
    }
    c = { n: canvasTex(w, h, nd), r: canvasTex(w, h, rd) }; cache.set(img, c);
  }
  m.normalMap = c.n; m.normalScale.set(m.userData.pbr, m.userData.pbr); m.roughnessMap = c.r; m.roughness = 1; m.needsUpdate = true;
}

// ---------- glows ----------
const gradTex = (draw) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; draw(cv.getContext('2d')); const t = new THREE.CanvasTexture(cv); return t; };
// a glowing ring on the floor (under the pod)
export function floorRing(group, x, z, r0, r1, color, y = 0) {
  const t = gradTex(g => { const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48, 1), new THREE.MeshBasicMaterial({ color, map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.03, z); group.add(m);
  return m;
}

// ---------- flicker ----------
// L: [{ v (a pooled light: lightPool's add), mat (its LED strip's own material) }]: each drops out now and then (a burst
// of quick flickers, then steady for 3-12 s). Looks only (not in the simulation).
export function flicker(L) {
  for (const f of L) { f.c = f.mat.color.clone(); f.next = 2 + Math.random() * 8; f.end = 0; f.k = Math.random() * 9; }
  return t => {
    for (const f of L) {
      if (t > f.next && t > f.end) { f.end = t + 0.25 + Math.random() * 0.7; f.next = f.end + 3 + Math.random() * 9; }
      const on = t > f.end || Math.sin(t * 61 + f.k) > 0.25 && Math.random() > 0.3;
      f.v.f = on ? 1 : 0.06; f.mat.color.copy(f.c).multiplyScalar(on ? 1 : 0.12);
    }
  };
}

// ---------- the light budget ----------
// Every lamp, strip, floor light and spawn light is a virtual light (add: { p, color, I, dist; spot: at, angle, pen,
// shadow }, local metres). A fixed pool of real lights (10 point lights, 4 spotlights, the first 2 casting shadows)
// takes the ones that matter most from where the camera is, each frame: its own room's first, then the nearest; the
// last few fade out as others outrank them (no popping). The number of lights never changes (no shader recompiles),
// so the cost is the same anywhere in the map. zones: the rooms' and corridors' floor rectangles ({ x0, x1, z0, z1 }).
export function lightPool(group, zones, n = { points: 10, spots: 4, shadows: 2 }) {
  // The map's own surfaces take their lamps from the bake (bakeLight), so the pool lights only what moves (fighters,
  // Primids, the doors, the crate) and what is left live. Live lamps (v.live: the flickering ones) each get a light of
  // their own, made first so they are the first point lights (the map's shader evaluates just those). The rest share
  // n.points lights: every lamp in the camera's room first, then the nearest elsewhere. Spotlights: the shadow-casting
  // ones only carry shadow lamps (the map reads their light live, for the fighters' shadows); the others the rest.
  // A lamp newly given a light fades in over ~1/4 s.
  const P = [], LV = [], S = [], V = [], _c = new THREE.Vector3();
  const makeP = list => { const l = new THREE.PointLight(0xffffff, 0, 10, 2); group.add(l); list.push(l); };
  const makeS = i => {
    const l = new THREE.SpotLight(0xffffff, 0, 10, 0.9, 0.5, 2);
    if (i < n.shadows) { l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.0008; l.shadow.camera.near = 0.5; l.shadow.camera.layers.enable(1); }   // (layer 1: rig.js LAYER_SHADOW)
    group.add(l, l.target); S.push(l);
  };
  const zoneOf = (x, z) => { let best = -1, bd = 1e9; zones.forEach((b, i) => { const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)); if (d < bd) { bd = d; best = i; } }); return best; };
  const rank = (list, c, cz) => list.map(v => { const d = Math.hypot(v.p[0] - c.x, v.p[1] - c.y, v.p[2] - c.z); return { v, s: v.zone === cz ? d * 1e-3 : 100 + d }; }).sort((a, b) => a.s - b.s);
  const put = (l, v, k) => {
    l.color.setHex(v.color); l.intensity = v.I * v.f * k; l.distance = v.dist; l.position.set(v.p[0], v.p[1], v.p[2]);
    if (l.isSpotLight) { l.angle = v.angle; l.penumbra = v.pen ?? 0.5; l.target.position.set(v.at[0], v.at[1], v.at[2]); l.target.updateMatrixWorld(); }
  };
  function assign(list, pool, c, cz, now) {
    const r = rank(list, c, cz), K = pool.length, cut = r.length > K ? r[K].s : Infinity, top = r.slice(0, K);
    for (const e of r.slice(K)) e.v.k = 0;
    pool.forEach((l, i) => {
      const e = top[i]; if (!e) { l.intensity = 0; return; }
      const v = e.v; v.k = now ? 1 : Math.min(1, (v.k || 0) + 0.07);
      put(l, v, v.k * (e.s < 100 ? 1 : Math.max(0, Math.min(1, (cut - e.s) / 4))));   // (the farthest lamps elsewhere fade out at the cut)
    });
  }
  let pts = null, live = null, shd = null, sps = null;
  return {
    lamps: V,
    add(o) { const v = { f: 1, ...o }; V.push(v); pts = null; return v; },
    update(camW, now = false) {   // (camW: world position; now: no fade-in, as for the environment capture)
      if (!pts) {   // (zones: known once the map is built)
        for (const v of V) v.zone = zoneOf(v.p[0], v.p[2]);
        live = V.filter(v => v.live && !v.at); pts = V.filter(v => !v.live && !v.at);
        shd = V.filter(v => v.at && v.shadow); sps = V.filter(v => v.at && !v.shadow);
        if (!LV.length) { for (const v of live) makeP(LV); while (P.length < n.points) makeP(P); for (let i = 0; i < n.spots; i++) makeS(i); }
        lightPool.live = LV.length;
      }
      _c.copy(camW).sub(group.position); const cz = zoneOf(_c.x, _c.z);
      live.forEach((v, i) => put(LV[i], v, 1));
      assign(pts, P, _c, cz, now); assign(shd, S.slice(0, n.shadows), _c, cz, now); assign(sps, S.slice(n.shadows), _c, cz, now);
    },
  };
}

// ---------- the environment light ----------
// Each room's own surroundings, captured once its textures are in: a cube map from its middle (lit by its own lamps
// through the pool, with nothing but the map in view), prefiltered (PMREM) and given to its materials. Their ambient
// light and reflections then come from what is really round them (the strips, floor lights, the dark walls and floor),
// not from a stock room. list: [{ p: [x, y, z] local, mats }]
export function captureEnv(group, pool, list, intensity = 1) {
  const scene = group.parent, rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.CubeCamera(0.1, 120, rt), pm = new THREE.PMREMGenerator(renderer), w = new THREE.Vector3(), envs = [];
  group.add(cam);
  const hidden = scene.children.filter(o => o !== group && o.visible && !o.isLight); for (const o of hidden) o.visible = false;
  for (const r of list) {
    cam.position.set(r.p[0], r.p[1], r.p[2]); cam.updateMatrixWorld(true);
    pool.update(w.set(r.p[0], r.p[1], r.p[2]).add(group.position), true);
    cam.update(renderer, scene);
    const env = pm.fromCubemap(rt.texture).texture; envs.push(env);
    for (const m of r.mats) { m.envMap = env; m.envMapIntensity = intensity; m.needsUpdate = true; }
  }
  for (const o of hidden) o.visible = true;
  group.remove(cam); rt.dispose(); pm.dispose();
  return envs;
}


// ---------- the baked light ----------
// The map never moves and neither do its lamps, so their light is worked out once, into a lightmap, when the map is
// built: no lamp is evaluated on the map's surfaces while playing, only read from a texture. What stays live: the
// flickering lamps (v.live: a point light each, the first point lights) and the two shadow-casting spotlights (so
// fighters and Primids still shadow the map), plus the environment light (captureEnv) and the hemisphere fill.
// - The atlas: every map surface (the meshes using mats) is cut into charts, a flat quad (two triangles) or one
//   triangle each, laid flat and packed in rows into one square texture, given as a second set of UVs (rfUv). Faces
//   no one sees (a wall's outside: not facing into a room or corridor) get one texel. Every chart has a 2-texel gutter,
//   filled after the bake from its edge (so the texture's filtering never reads the empty space round it).
// - The bake (one draw of the map into the atlas): per texel, every baked lamp's light (as three.js lights it: falloff
//   to its distance, the spotlight's cone), each lamp's line tested against the room's solids for its shadow (rfShadow),
//   and the ambient occlusion from the room's walls and solids (bakedAO; zones: rooms' and corridors' insides,
//   boxes: the solid things in them, [x, y0, z, w, h, d] local). A prop's shadow is a dark silhouette: blocking the
//   strongest lamp here (or one close to it) darkens the fill light too, by up to RF_SH. RGB: the lamps' light (as
//   three's irradiance, PI included); A: how much of the fill light (environment, hemisphere) gets here.
// - The map's materials then add the lightmap as light and darken their fill by its A.
const AO_R = 0.55, AO_K = 0.6, RF_SH = 0.95, RF_POW = 6.0, RF_GUT = 2;
const glf = v => (+v).toFixed(4);
function chartAtlas(meshes, zw, S) {
  const charts = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), q = new THREE.Vector3();
  const inside = p => zw.some(z => p.x > z.a.x - 0.06 && p.y > z.a.y - 0.06 && p.z > z.a.z - 0.06 && p.x < z.b.x + 0.06 && p.y < z.b.y + 0.06 && p.z < z.b.z + 0.06);
  for (const m of meshes) {
    const pos = m.geometry.attributes.position, W = i => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld), T = pos.count / 3;
    const tri = t => [W(t * 3), W(t * 3 + 1), W(t * 3 + 2)];
    for (let t = 0; t < T; t++) {
      const a = tri(t); n.subVectors(a[1], a[0]).cross(e1.subVectors(a[2], a[0]));
      const area = n.length() / 2; n.normalize();
      let idx = [t * 3, t * 3 + 1, t * 3 + 2], pts = a;
      if (t + 1 < T) {   // a quad: the next triangle shares two corners and lies in the same plane
        const b = tri(t + 1), nb = new THREE.Vector3().subVectors(b[1], b[0]).cross(e2.subVectors(b[2], b[0])).normalize();
        const shared = b.filter(p => a.some(r => r.distanceToSquared(p) < 1e-8)).length;
        if (shared === 2 && nb.dot(n) > 0.999) { idx = idx.concat([t * 3 + 3, t * 3 + 4, t * 3 + 5]); pts = a.concat(b); t++; }
      }
      e1.subVectors(a[1], a[0]); if (e1.lengthSq() < 1e-12) e1.subVectors(a[2], a[0]); e1.normalize(); e2.crossVectors(n, e1).normalize();
      let s0 = 1e9, s1 = -1e9, t0 = 1e9, t1 = -1e9; const st = pts.map(p => { const s = p.dot(e1), u = p.dot(e2); s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, u); t1 = Math.max(t1, u); return [s, u]; });
      const c = pts.reduce((v, p) => v.add(p), new THREE.Vector3()).divideScalar(pts.length);
      charts.push({ m, idx, st, s0, t0, w: s1 - s0, h: t1 - t0, seen: area > 0 && inside(q.copy(c).addScaledVector(n, 0.05)) });
    }
  }
  const seenArea = charts.reduce((v, c) => v + (c.seen ? c.w * c.h : 0), 0);
  let D = Math.min(12, Math.sqrt(0.6 * S * S / Math.max(1, seenArea)));
  for (let tries = 0; tries < 30; tries++, D *= 0.92) {   // pack in rows (tallest first); too full: fewer texels a metre
    for (const c of charts) { c.pw = c.seen ? Math.max(1, Math.ceil(c.w * D)) : 1; c.ph = c.seen ? Math.max(1, Math.ceil(c.h * D)) : 1; }
    const order = [...charts].sort((a, b) => b.ph - a.ph); let x = 0, y = 0, rowH = 0, ok = true;
    for (const c of order) {
      const cw = c.pw + 2 * RF_GUT, ch = c.ph + 2 * RF_GUT;
      if (x + cw > S) { x = 0; y += rowH; rowH = 0; }
      if (y + ch > S) { ok = false; break; }
      c.x = x + RF_GUT; c.y = y + RF_GUT; x += cw; rowH = Math.max(rowH, ch);
    }
    if (ok) break;
  }
  const uvs = new Map(meshes.map(m => [m, new Float32Array(m.geometry.attributes.position.count * 2)]));
  for (const c of charts) {
    const a = uvs.get(c.m);
    c.idx.forEach((v, k) => { const [s, t] = c.st[k]; a[v * 2] = (c.x + (c.w > 1e-6 ? (s - c.s0) / c.w * c.pw : c.pw / 2)) / S; a[v * 2 + 1] = (c.y + (c.h > 1e-6 ? (t - c.t0) / c.h * c.ph : c.ph / 2)) / S; });
  }
  for (const m of meshes) m.geometry.setAttribute('rfUv', new THREE.BufferAttribute(uvs.get(m), 2));
  return { D, charts: charts.length };
}
export function bakeLight(group, mats, zones, boxes, o, pool, S = 2048) {
  group.position.copy(o); group.updateMatrixWorld(true);   // (where the map stands: o, the same as its zones and solids)
  // the map's surfaces: their own geometry each (not shared), unindexed (a chart's corners are its own)
  const set = new Set(mats), meshes = [], seen = new Set();
  group.traverse(m => { if (m.isMesh && set.has(m.material)) meshes.push(m); });
  for (const m of meshes) { let g = m.geometry; if (g.index) g = g.toNonIndexed(); else if (seen.has(g)) g = g.clone(); seen.add(g); m.geometry = g; }
  const zw = zones.map(z => ({ a: new THREE.Vector3(z.x0, z.y0, z.z0).add(o), b: new THREE.Vector3(z.x1, z.y1, z.z1).add(o) }));
  const info = chartAtlas(meshes, zw, S);
  // the solids, by room (each zone's run of boxes)
  const inZone = (b, z) => b[0] >= z.x0 && b[0] <= z.x1 && b[2] >= z.z0 && b[2] <= z.z1, za = [], zb = [], zr = [], ba = [], bb = [];
  for (const z of zones) {
    const mine = boxes.filter(b => inZone(b, z)); zr.push(new THREE.Vector2(ba.length, mine.length));
    za.push(new THREE.Vector3(z.x0, z.y0, z.z0).add(o)); zb.push(new THREE.Vector3(z.x1, z.y1, z.z1).add(o));
    for (const [x, y0, zz, w, h, d] of mine) { ba.push(new THREE.Vector3(x - w / 2, y0, zz - d / 2).add(o)); bb.push(new THREE.Vector3(x + w / 2, y0 + h, zz + d / 2).add(o)); }
  }
  if (!ba.length) { ba.push(new THREE.Vector3()); bb.push(new THREE.Vector3()); }
  // the lamps (world): baked ones add their light; the live and shadow-mapped ones only cast the props' silhouettes
  const L = pool.lamps.filter(v => v.I > 0), lp = [], lc = [], lk = [], ld = [];
  for (const v of L) {
    const p = new THREE.Vector3(...v.p).add(o); lp.push(p); lc.push(new THREE.Color(v.color).multiplyScalar(v.I));
    const spot = !!v.at, sum = !v.live && !(spot && v.shadow);
    lk.push(new THREE.Vector4(v.dist || 0, spot ? Math.cos(v.angle) : 0, spot ? Math.cos(v.angle * (1 - (v.pen ?? 0.5))) : 0, (spot ? 1 : 0) + (sum ? 2 : 0)));
    ld.push(spot ? p.clone().sub(new THREE.Vector3(...v.at).add(o)).normalize() : new THREE.Vector3(0, 1, 0));
  }
  const NZ = za.length, NB = ba.length, NL = lp.length;
  const bakeMat = new THREE.ShaderMaterial({
    uniforms: { aoZa: { value: za }, aoZb: { value: zb }, aoZr: { value: zr }, aoBa: { value: ba }, aoBb: { value: bb }, lp: { value: lp }, lc: { value: lc }, lk: { value: lk }, ld: { value: ld } },
    vertexShader: `attribute vec2 rfUv; varying vec3 vP; varying vec3 vN;
void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = vec4(rfUv * 2.0 - 1.0, 0.0, 1.0); }`,
    fragmentShader: `varying vec3 vP; varying vec3 vN;
uniform vec3 aoZa[${NZ}]; uniform vec3 aoZb[${NZ}]; uniform vec2 aoZr[${NZ}]; uniform vec3 aoBa[${NB}]; uniform vec3 aoBb[${NB}];
uniform vec3 lp[${NL}]; uniform vec3 lc[${NL}]; uniform vec4 lk[${NL}]; uniform vec3 ld[${NL}];
int rfZ = -1;
float bakedAO(vec3 p, vec3 n) {
  if (rfZ < 0) return 1.0;
  vec3 a = aoZa[rfZ], b = aoZb[rfZ];
  vec3 e = exp(-max(p - a, 0.0) / ${glf(AO_R)}) + exp(-max(b - p, 0.0) / ${glf(AO_R)});
  float occ = dot(e * (1.0 - abs(n)), vec3(1.0, 0.8, 1.0));
  int s = int(aoZr[rfZ].x), c = int(aoZr[rfZ].y);
  for (int j = 0; j < ${NB}; j++) {
    if (j >= c) break;
    vec3 q = clamp(p, aoBa[s + j], aoBb[s + j]) - p; float d = length(q);
    if (d < 0.03) continue;
    occ += exp(-d / ${glf(AO_R)}) * (0.35 + 0.65 * max(dot(n, q / d), 0.0));
  }
  return 1.0 - ${glf(AO_K)} * min(occ, 1.3);
}
float rfShadow(vec3 L, vec3 p) {   // the line from p to the light against the room's solids (a soft edge where it grazes one)
  if (rfZ < 0) return 1.0;
  vec3 d = L - p; d = sign(d) * max(abs(d), vec3(1e-4)) + vec3(equal(d, vec3(0.0))) * 1e-4;
  vec3 inv = 1.0 / d; float len = length(d), sh = 1.0;
  int s = int(aoZr[rfZ].x), c = int(aoZr[rfZ].y);
  for (int j = 0; j < ${NB}; j++) {
    if (j >= c) break;
    vec3 a = aoBa[s + j], b = aoBb[s + j];
    if (all(greaterThan(L, a)) && all(lessThan(L, b))) continue;   // (a light inside it: the pod's own)
    vec3 t0 = (a - p) * inv, t1 = (b - p) * inv, tn = min(t0, t1), tf = max(t0, t1);
    float n0 = max(max(tn.x, tn.y), max(tn.z, 0.0)), f0 = min(min(tf.x, tf.y), min(tf.z, 1.0));
    if (f0 > n0) sh *= 1.0 - smoothstep(0.0, 0.12, (f0 - n0) * len);
  }
  return sh;
}
void main() {
  vec3 p = vP, n = normalize(vN);
  for (int i = 0; i < ${NZ}; i++) if (all(greaterThan(p, aoZa[i] - 0.06)) && all(lessThan(p, aoZb[i] + 0.06))) { rfZ = i; break; }
  float ao = bakedAO(p, n), mx = 0.0, blk = 0.0, ws = 0.0; vec3 sum = vec3(0.0), ds = vec3(0.0), p0 = p + n * 0.04;
  for (int i = 0; i < ${NL}; i++) {
    vec3 lv = lp[i] - p; float d = length(lv); vec3 l = lv / max(d, 1e-4); vec4 k = lk[i];
    float att = k.x > 0.0 ? pow(clamp(1.0 - d / k.x, 0.0, 1.0), 2.0) : 1.0;
    if (mod(k.w, 2.0) >= 1.0) att *= smoothstep(k.y, k.z, dot(l, ld[i]));
    vec3 irr = lc[i] * att * max(dot(n, l), 0.0);
    if (dot(irr, vec3(1.0)) <= 1e-5) continue;
    float sh = rfShadow(lp[i], p0), w = dot(irr, vec3(0.3, 0.59, 0.11));
    mx = max(mx, w); blk = max(blk, w * (1.0 - sh));
    if (k.w >= 2.0) { sum += irr * sh; float wl = w * sh; ds += l * wl; ws += wl; }
  }
#ifdef RF_DIR
  gl_FragColor = ws > 1e-5 ? vec4(normalize(ds) * 0.5 + 0.5, max(length(ds) / ws, 0.004)) : vec4(n * 0.5 + 0.5, 0.004); return;
#endif
  float rs = mx > 1e-4 ? 1.0 - ${glf(RF_SH)} * clamp(blk / mx * ${glf(RF_POW)}, 0.0, 1.0) : 1.0;
  gl_FragColor = vec4(sum * 3.14159265 * mix(1.0, ao, 0.7) * mix(1.0, rs, 0.85), max(ao * rs, 0.004));
}`,
    side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const opts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false };
  const scn = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  for (const m of meshes) { const b = new THREE.Mesh(m.geometry, bakeMat); b.matrixAutoUpdate = false; b.matrixWorld.copy(m.matrixWorld); b.frustumCulled = false; scn.add(b); }
  scn.autoUpdate = false;
  const prevT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha(), t0 = performance.now();
  // the gutters: each empty texel takes the mean of its filled neighbours (a few times over: the gutter fills outward)
  const dil = new THREE.ShaderMaterial({ uniforms: { src: { value: null }, px: { value: new THREE.Vector2(1 / S, 1 / S) } }, toneMapped: false, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D src; uniform vec2 px; varying vec2 vUv;
void main() { vec4 c = texture2D(src, vUv); if (c.a > 0.0) { gl_FragColor = c; return; }
  vec4 s = vec4(0.0); float k = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 q = texture2D(src, vUv + vec2(float(x), float(y)) * px); if (q.a > 0.0) { s += q; k += 1.0; } }
  gl_FragColor = k > 0.0 ? s / k : vec4(0.0); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dil), qs = new THREE.Scene(); quad.frustumCulled = false; qs.add(quad);
  const run = dir => {   // one bake into the atlas (dir: the light's main direction, else the light), its gutters filled
    bakeMat.defines = dir ? { RF_DIR: 1 } : {}; bakeMat.needsUpdate = true;
    let src = new THREE.WebGLRenderTarget(S, S, opts), dst = new THREE.WebGLRenderTarget(S, S, opts);
    renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(src); renderer.clear(); renderer.render(scn, cam);
    for (let i = 0; i < 4; i++) { dil.uniforms.src.value = src.texture; renderer.setRenderTarget(dst); renderer.render(qs, cam); [src, dst] = [dst, src]; }
    dst.dispose(); return src;
  };
  const src = run(false), srcD = run(true);
  renderer.setRenderTarget(prevT); renderer.setClearColor(prevC, prevA);
  bakeMat.dispose(); dil.dispose(); quad.geometry.dispose();
  const lm = src.texture, lmDir = srcD.texture; bakeLight.rt = src; bakeLight.rtDir = srcD;   // (bakeLight.rt: for checking it from the console)
  bakeLight.info = { ...info, lamps: NL, solids: NB, ms: Math.round(performance.now() - t0), size: S };
  // the map's materials: the lightmap as light; the point-light loop cut to the live lamps, the spotlight loop to the
  // shadow-casting ones (the rest are in the bake)
  const NF = pool.lamps.filter(v => v.live && !v.at).length;   // (the pool makes their lights first: point lights 0 to NF - 1)
  const lights = THREE.ShaderChunk.lights_fragment_begin, pi = lights.indexOf('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'), si = lights.indexOf('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )');
  const pointPart = lights.slice(pi, si).replace('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', `#if ( NUM_POINT_LIGHTS >= ${NF} ) && ( ${NF} > 0 ) && defined( RE_Direct )`).replace('i < NUM_POINT_LIGHTS;', `i < ${NF};`);
  const spotPart = lights.slice(si).replace('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', '#if ( NUM_SPOT_LIGHT_SHADOWS > 0 ) && defined( RE_Direct )').replace('i < NUM_SPOT_LIGHTS;', 'i < NUM_SPOT_LIGHT_SHADOWS;');
  const myLights = lights.slice(0, pi) + pointPart + spotPart;
  const hook = sh => {
    sh.uniforms.rfLM = { value: lm }; sh.uniforms.rfLD = { value: lmDir };
    sh.vertexShader = 'attribute vec2 rfUv;\nvarying vec2 vRfUv;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n  vRfUv = rfUv;');
    sh.fragmentShader = 'uniform sampler2D rfLM;\nuniform sampler2D rfLD;\nvarying vec2 vRfUv;\n' + sh.fragmentShader.replace('#include <lights_fragment_begin>', myLights)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  vec4 rfL = texture2D(rfLM, vRfUv);
  reflectedLight.indirectDiffuse *= rfL.a; reflectedLight.indirectSpecular *= rfL.a;
  reflectedLight.directDiffuse *= mix(1.0, rfL.a, 0.6); reflectedLight.directSpecular *= mix(1.0, rfL.a, 0.6);
  // the baked lamps, lit as a light from their main direction (rfLD: the direction, and how much of the light comes
  // from it): the normal map shades it (panel grooves catch it) and the metal reflects it (a highlight that moves
  // with the view); what comes from all round is spread evenly
  vec4 rfD = texture2D(rfLD, vRfUv);
  IncidentLight rfI; rfI.direction = normalize((viewMatrix * vec4(rfD.rgb * 2.0 - 1.0, 0.0)).xyz); rfI.color = vec3(1.0); rfI.visible = true;
  float rfDir = clamp(rfD.a, 0.0, 1.0), rfNg = saturate(dot(geometryNormal, rfI.direction));
  float rfNm = clamp(saturate(dot(normal, rfI.direction)) / max(rfNg, 0.08), 0.0, 2.0);   // (the normal map's facing, against the flat face's the bake used)
  vec3 rfE = rfL.rgb * mix(1.0, rfNm, rfDir);
  reflectedLight.indirectDiffuse += rfE * BRDF_Diffuse_Lambert(material.diffuseColor);
  // (the highlight: only where the bumped surface faces the light, capped so a groove's edge never sparkles)
  vec3 rfG = min(BRDF_Specular_GGX(rfI, geometry.viewDir, geometry.normal, material.specularColor, material.specularRoughness), vec3(1.5));
  reflectedLight.directSpecular += rfL.rgb * mix(material.specularColor * RECIPROCAL_PI, rfG * rfNm, rfDir);`);
  };
  for (const m of mats) { m.onBeforeCompile = hook; m.customProgramCacheKey = () => 'rflm' + NF; m.needsUpdate = true; }
  return lm;
}
