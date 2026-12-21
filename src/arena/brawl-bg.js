// A Brawl backdrop played as Brawl plays it: a rip by tools/brawl-rip/anim2glb.py (the skeleton, skinned meshes, each
// material's GX setup in its extras.gx, and the model's own CHR0 / VIS0 / CLR0 / SRT0 keyframes and the stage's scene
// file in the scene's extras.anim). Made for Final Destination's space (models/arena/brawl-fd-bg.glb: StgFinal00space,
// one 9600-frame loop that runs its scenes in turn: the tunnel, the meteors, the nebula, the galaxy and planets, the
// spheres, the sunset sky over the sea).
// Each material is drawn by a shader built from its GX setup, as the Wii's pixel pipeline does it:
//   - light channels (per vertex): the material colour (its register or the vertex colour); lit ones add the scene's
//     light set (its ambient and directional / point lights, their colours animated) to the ambient
//   - the TEV stages in order: each stage's texture (its texcoord through its texture SRT, the swap tables), the
//     channel colour, konst values, registers; d + (sub ? -1 : 1) * lerp(a, b, c) + bias, scaled, clamped, into its
//     register; the last stage's result is the pixel
//   - the alpha compare, the fog (its GX type on Brawl's eye depth), and the blend mode as GL blend factors
//     (src * alpha + dst * 1 for most of these: additive, so their black backgrounds add nothing)
// Each frame (60 a second): bones from CHR0 (Hermite keys; degrees, Rz Ry Rx: three.js 'ZYX'), draws shown by VIS0 (else
// the bone's own flag), the colours CLR0 animates (material, ambient, TEV and konst registers, through their masks),
// texture SRTs (SRT0; Maya mode, taken as offset -tu, tv; repeat su, sv; rotation r), and the scene's light colours.
// Placement: Brawl draws it from its scene camera (StgFinal00's camera0), so here that point rides on the camera (a
// skybox) and a vertex shader step moves each vertex along its line of sight to a distance between NEAR and FAR (log
// scale, the order kept): each pixel's direction is Brawl's, it all sits behind the stage and inside the far plane.
// Brawl's camera only looks one way (-z), so its back half is near empty: as the Melee backdrops are, it's cut at the
// camera's plane (z 0: each copy keeps only its z < 0 half, per pixel) and a second copy, mirrored front to back
// (scale z -1: back = true), fills the half behind. uZ: the holder's z axis in the world (set by the caller each frame).
// Billboards (MDL0 bone +0x18, NW4R's types: 1 std, 2 persp std, 3 rot, 4 persp rot (the four planets), 5 y, 6 persp y):
// after the bones are posed, each turns to face Brawl's camera (the rider's point): z towards it (persp: its position;
// else the view's axis, -z), y from its own (rot: its own y kept as near as it can; std: the view's up; y types: its
// y kept, only turning about it), its scale kept.
// Left out: the TEV compare modes (bias 3:
// none in this file), indirect textures, specular lights, and an exact Maya texture matrix.
import * as THREE from 'three';

const NEAR = 400, FAR = 6000, A = 60, B = 600000;   // (m; Brawl units: the range mapped onto them)
// a track's value at frame f: a number, {h: [f, v, tangent, ...]} (Hermite) or {l: [f, v, ...]} (linear)
function ev(c, f) {
  if (typeof c === 'number') return c;
  const h = !!c.h, k = c.h || c.l, st = h ? 3 : 2, n = k.length / st;
  if (f <= k[0]) return k[1];
  if (f >= k[(n - 1) * st]) return k[(n - 1) * st + 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k[m * st] <= f) lo = m; else hi = m; }
  const i = lo * st, j = hi * st, s = k[j] - k[i];
  if (s <= 0) return k[j + 1];
  const t = (f - k[i]) / s;
  if (!h) return k[i + 1] + (k[j + 1] - k[i + 1]) * t;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * k[i + 1] + (-2 * t3 + 3 * t2) * k[j + 1] + ((t3 - 2 * t2 + t) * k[i + 2] + (t3 - t2) * k[j + 2]) * s;
}
const ev4 = (c, f, v) => v.set(ev(c[0], f), ev(c[1], f), ev(c[2], f), ev(c[3], f));
function visAt(L, f) { let on = L[1]; for (let i = 0; i < L.length; i += 2) { if (L[i] > f) break; on = L[i + 1]; } return !!on; }
const fx = x => (+x).toFixed(5);

// ---------- the GX shader ----------
const SRC = [THREE.ZeroFactor, THREE.OneFactor, THREE.DstColorFactor, THREE.OneMinusDstColorFactor, THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor, THREE.DstAlphaFactor, THREE.OneMinusDstAlphaFactor];
const DST = [THREE.ZeroFactor, THREE.OneFactor, THREE.SrcColorFactor, THREE.OneMinusSrcColorFactor, THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor, THREE.DstAlphaFactor, THREE.OneMinusDstAlphaFactor];
const KC = ['1.0', '0.875', '0.75', '0.625', '0.5', '0.375', '0.25', '0.125'];
const CIN = ['R0.rgb', 'R0.aaa', 'R1.rgb', 'R1.aaa', 'R2.rgb', 'R2.aaa', 'R3.rgb', 'R3.aaa', 'tx.rgb', 'tx.aaa', 'ras.rgb', 'ras.aaa', 'vec3(1.0)', 'vec3(0.5)', 'kc', 'vec3(0.0)'];
const AIN = ['R0.a', 'R1.a', 'R2.a', 'R3.a', 'tx.a', 'ras.a', 'ka', '0.0'];
const BIAS = ['0.0', '0.5', '-0.5', '0.0'], SCALE = ['1.0', '2.0', '4.0', '0.5'];
const SW = 'rgba';
const kcOf = k => k < 8 ? `vec3(${KC[k]})` : k < 12 ? 'vec3(0.0)' : k < 16 ? `uK[${k - 12}].rgb` : `vec3(uK[${(k - 16) % 4}].${'rgba'[(k - 16) >> 2]})`;
const kaOf = k => k < 8 ? KC[k] : k < 16 ? '0.0' : `uK[${(k - 16) % 4}].${'rgba'[(k - 16) >> 2]}`;
const CMP = ['false', '(A < R)', '(A == R)', '(A <= R)', '(A > R)', '(A != R)', '(A >= R)', 'true'];
function chanCode(i, ch, lit) {   // one light channel's colour and alpha (vertex shader)
  if (!ch) return `vC${i} = vec4(0.0);`;
  const part = (ctrl, sw) => {
    const mat = ctrl & 1 ? `gxColor.${sw}` : `uMat[${i}].${sw}`;
    if (!(ctrl >> 1 & 1)) return mat;
    const amb = ctrl >> 6 & 1 ? `gxColor.${sw}` : lit ? `uLAmb.${sw}` : `uAmb[${i}].${sw}`, df = ctrl >> 7 & 3;
    let L = amb;
    if (lit) for (let l = 0; l < lit; l++) L += ` + ${df === 0 ? '1.0' : df === 1 ? `dot(N, uLDir[${l}])` : `max(dot(N, uLDir[${l}]), 0.0)`} * uLCol[${l}].${sw}`;
    return `${mat} * clamp(${L}, 0.0, 1.0)`;
  };
  return `vC${i} = vec4(${part(ch.cc, 'rgb')}, ${part(ch.ac, 'a')});`;
}
function gxMaterial(gx, maps, nLit, fog, cull) {
  const st = gx.stages, ns = st.length, gens = gx.gens || [];
  const uvOf = c => { const g = gens[c]; const src = g ? g.src : 5; return src >= 5 ? (src === 6 ? 'vUv1' : 'vUv0') : 'vUv0'; };   // (rows 5 / 6: TEX0 / TEX1; others (normals, positions) aren't kept)
  let fs = '';
  st.forEach((s, i) => {
    const [ca, cb, cc, cd, cbias, csub, cclamp, cscale, cdest] = s.c, [aa, ab, ac, ad, abias, asub, aclamp, ascale, adest, rsw, tsw] = s.a;
    const ts = gx.swap[tsw] || [0, 1, 2, 3], rs = gx.swap[rsw] || [0, 1, 2, 3];
    fs += `  // stage ${i}\n`;
    if (s.tex && maps[s.map]) fs += `  tx = texture2D(uTex${s.map}, (uTm[${s.coord}] * vec3(${uvOf(s.coord)}, 1.0)).xy).${ts.map(k => SW[k]).join('')};\n`; else fs += '  tx = vec4(0.0);\n';
    fs += `  ras = ${s.chan === 0 ? 'vC0' : s.chan === 1 ? 'vC1' : 'vec4(0.0)'}.${rs.map(k => SW[k]).join('')};\n`;
    fs += `  kc = ${kcOf(s.kc)}; ka = ${kaOf(s.ka)};\n`;
    const cl = (x, on) => on ? `clamp(${x}, 0.0, 1.0)` : `clamp(${x}, -4.0, 4.0)`;
    fs += `  c3 = ${cl(`(${CIN[cd]} ${csub ? '-' : '+'} mix(clamp(${CIN[ca]}, 0.0, 1.0), clamp(${CIN[cb]}, 0.0, 1.0), clamp(${CIN[cc]}, 0.0, 1.0)) + ${BIAS[cbias]}) * ${SCALE[cscale]}`, cclamp)};\n`;
    fs += `  a1 = ${cl(`(${AIN[ad]} ${asub ? '-' : '+'} mix(clamp(${AIN[aa]}, 0.0, 1.0), clamp(${AIN[ab]}, 0.0, 1.0), clamp(${AIN[ac]}, 0.0, 1.0)) + ${BIAS[abias]}) * ${SCALE[ascale]}`, aclamp)};\n`;
    fs += `  R${cdest}.rgb = c3; R${adest}.a = a1;\n`;
    if (i === ns - 1) fs += `  outc = vec4(R${cdest}.rgb, R${adest}.a);\n`;
  });
  const [c0, r0, c1, r1, lg] = gx.acmp || [7, 0, 7, 0, 0];
  const cmp = (c, r) => CMP[c].replace(/A/g, 'aa').replace(/R/g, fx(r / 255));
  const test = `(${cmp(c0, r0)}) ${['&&', '||', '!=', '=='][lg]} (${cmp(c1, r1)})`;
  let fogc = '';
  if (fog) {
    const t = fog.type, f = `clamp((vEyeZ - ${fx(fog.start)}) / ${fx(Math.max(1e-3, fog.end - fog.start))}, 0.0, 1.0)`;
    const k = t === 2 || t === 3 ? f : t === 4 ? `1.0 - exp2(-8.0 * ${f})` : t === 5 ? `1.0 - exp2(-8.0 * ${f} * ${f})` : t === 6 ? `exp2(-8.0 * (1.0 - ${f}))` : t === 7 ? `exp2(-8.0 * (1.0 - ${f}) * (1.0 - ${f}))` : '0.0';
    if (t >= 2) fogc = `  outc.rgb = mix(outc.rgb, vec3(${fog.color.slice(0, 3).map(fx).join(', ')}), ${k});\n`;
  }
  const lit = nLit;
  const vs = `#include <common>
#include <skinning_pars_vertex>
attribute vec4 gxColor; attribute vec2 gxUv1;
uniform vec4 uMat[2]; uniform vec4 uAmb[2]; uniform vec4 uLAmb; uniform vec3 uLDir[${Math.max(1, lit)}]; uniform vec4 uLCol[${Math.max(1, lit)}];
uniform vec3 uZ;
varying vec4 vC0; varying vec4 vC1; varying vec2 vUv0; varying vec2 vUv1; varying float vEyeZ; varying float vHz;
void main() {
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec3 N = normalize(objectNormal);
  ${chanCode(0, gx.chans[0], lit)}
  ${chanCode(1, gx.chans[1], lit)}
  vUv0 = uv; vUv1 = gxUv1;
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vEyeZ = -mvPosition.z;
  float bgL = max(length(mvPosition.xyz), 1e-3);
  float bgK = clamp(log(bgL / ${A.toFixed(1)}) / log(${(B / A).toFixed(1)}), 0.0, 1.0);
  mvPosition.xyz *= ${NEAR.toFixed(1)} * pow(${(FAR / NEAR).toFixed(3)}, bgK) / bgL;
  vHz = dot(uZ, mvPosition.xyz * mat3(viewMatrix));   // (the side of Brawl's camera plane: kept below 0)
  gl_Position = projectionMatrix * mvPosition;
}`;
  const used = [...new Set(st.filter(s => s.tex && maps[s.map]).map(s => s.map))];
  const frag = `${used.map(m => `uniform sampler2D uTex${m};`).join(' ')}
uniform mat3 uTm[8]; uniform vec4 uReg[4]; uniform vec4 uK[4];
varying vec4 vC0; varying vec4 vC1; varying vec2 vUv0; varying vec2 vUv1; varying float vEyeZ; varying float vHz;
void main() {
  if (vHz > 0.0) discard;
  vec4 R0 = uReg[0], R1 = uReg[1], R2 = uReg[2], R3 = uReg[3], tx, ras, outc = vec4(0.0); vec3 kc, c3; float ka, a1;
${fs}  float aa = outc.a;
  if (!(${test})) discard;
${fogc}  gl_FragColor = outc;
}`;
  const U = {
    uMat: { value: [0, 1].map(i => new THREE.Vector4(...(gx.chans[i] ? gx.chans[i].mat : [0, 0, 0, 0]))) },
    uAmb: { value: [0, 1].map(i => new THREE.Vector4(...(gx.chans[i] ? gx.chans[i].amb : [0, 0, 0, 0]))) },
    uReg: { value: gx.regs.map(r => new THREE.Vector4(...r)) }, uK: { value: gx.kon.map(k => new THREE.Vector4(...k)) },
    uTm: { value: Array.from({ length: 8 }, () => new THREE.Matrix3()) },
  };
  for (const m of used) U['uTex' + m] = { value: maps[m] };
  const bl = gx.blend || {};
  const M = new THREE.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: frag, skinning: true, transparent: true, depthWrite: false, fog: false,
    side: cull === 0 ? THREE.DoubleSide : cull === 1 ? THREE.BackSide : THREE.FrontSide });
  if (!bl.on) M.blending = THREE.NoBlending;
  else { M.blending = THREE.CustomBlending; M.blendSrc = SRC[bl.src]; M.blendDst = DST[bl.dst]; M.blendEquation = bl.sub ? THREE.ReverseSubtractEquation : THREE.AddEquation; }
  return M;
}

const _v4 = new THREE.Vector4();
// the player for one loaded rip: { root, step(frame), uZ }. back: the mirrored copy (its holder's scale z -1)
export async function brawlBg(gltf, back = false, order = -10000) {
  const root = gltf.scene, an = root.userData.anim || {}, N = an.frames || 1, scn = an.scn || {};
  const bones = {}; root.traverse(o => { if (o.isBone || o.userData && o.userData.vis !== undefined) bones[o.name] = o; });
  const rest = {}; for (const n in bones) { const o = bones[n]; rest[n] = { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }; }
  // the scene's lights: shared uniforms, one set per light set
  const sets = (scn.lightSets || []).map(S => ({ amb: S.amb && scn.amb[S.amb], lights: S.lights.map(n => scn.lights[n]).filter(Boolean),
    U: { amb: { value: new THREE.Vector4(0, 0, 0, 1) }, dir: { value: [] }, col: { value: [] } } }));
  for (const S of sets) for (const L of S.lights) {
    const d = L.type === 1 ? new THREE.Vector3(L.start[0] - L.end[0], L.start[1] - L.end[1], L.start[2] - L.end[2]).normalize() : new THREE.Vector3(...L.start).normalize();   // (towards the light; a point light taken as from the origin)
    S.U.dir.value.push(d); S.U.col.value.push(new THREE.Vector4(1, 1, 1, 1));
  }
  const fogs = scn.fogs || [];
  if (scn.camera) root.position.set(-scn.camera.pos[0], -scn.camera.pos[1], -scn.camera.pos[2]);   // (Brawl's camera at the rider's point)
  const texOf = i => gltf.parser.getDependency('texture', i);
  const mats = new Map(), draws = [], meshes = [], uZ = { value: new THREE.Vector3(0, 0, back ? -1 : 1) };
  root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  for (const o of meshes) {
    o.frustumCulled = false;
    const geo = o.geometry;
    if (!geo.attributes.gxColor) { geo.setAttribute('gxColor', geo.attributes.color || new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 4).fill(1), 4)); geo.setAttribute('gxUv1', geo.attributes.uv2 || geo.attributes.uv); }
    const g = o.material, X = g.userData || {};
    let M = mats.get(g);
    if (!M && X.gx) {
      const maps = await Promise.all((X.layers || []).map(l => texOf(l.index)));
      const S = X.gx.lset >= 0 ? sets[X.gx.lset] : null, lit = S ? S.lights.length : 0;
      const m = gxMaterial(X.gx, maps, lit, X.gx.fog >= 0 ? fogs[X.gx.fog] : null, X.cull);
      m.uniforms.uZ = uZ;
      if (S) { m.uniforms.uLAmb = S.U.amb; m.uniforms.uLDir = S.U.dir; m.uniforms.uLCol = S.U.col; }
      else { m.uniforms.uLAmb = { value: new THREE.Vector4() }; m.uniforms.uLDir = { value: [new THREE.Vector3()] }; m.uniforms.uLCol = { value: [new THREE.Vector4()] }; }
      M = { name: g.name, m, gx: X.gx, srt: (X.layers || []).map(l => l.srt) };
      mats.set(g, M);
    }
    if (!M) continue;
    o.material = M.m; o.renderOrder = order + (o.userData.order || 0);
    draws.push({ o, bone: o.userData.bone, dv: bones[o.userData.bone] ? bones[o.userData.bone].userData.vis !== false : true });
  }
  const chr = an.chr || {}, vis = an.vis || {}, clr = an.clr || {}, srt = an.srt || {};
  const anim = Object.keys(chr).filter(n => bones[n]);
  const bbs = Object.values(bones).filter(o => o.userData.bb >= 1 && o.userData.bb <= 6);
  const cam0 = new THREE.Vector3(...(scn.camera ? scn.camera.pos : [0, 0, 0]));   // (Brawl's camera, in the rip's space)
  const _ri = new THREE.Matrix4(), _w = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(),
    _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _pi = new THREE.Matrix4();
  function billboard() {   // (in the rip's root space: its camera at cam0 there)
    if (!bbs.length) return;
    root.updateMatrixWorld(true); _ri.copy(root.matrixWorld).invert();
    for (const o of bbs) {
      const t = o.userData.bb, persp = t === 2 || t === 4 || t === 6;
      _w.multiplyMatrices(_ri, o.matrixWorld); _w.decompose(_p, _q, _s);
      if (persp) _z.subVectors(cam0, _p).normalize(); else _z.set(0, 0, 1);   // (Brawl's camera looks down -z)
      if (_z.lengthSq() < 1e-8) continue;
      if (t === 5 || t === 6) {   // y: its own y kept, z turned about it
        _y.set(0, 1, 0).applyQuaternion(_q).normalize(); _x.crossVectors(_y, _z).normalize(); _z.crossVectors(_x, _y);
      } else {
        if (t === 1 || t === 2) _y.set(0, 1, 0); else _y.set(0, 1, 0).applyQuaternion(_q);   // (rot: its own up)
        _x.crossVectors(_y, _z); if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0); _x.normalize(); _y.crossVectors(_z, _x);
      }
      _m.makeBasis(_x, _y, _z); _q.setFromRotationMatrix(_m); _w.compose(_p, _q, _s);
      // back to the bone's own transform: under its parent (in root space)
      _pi.multiplyMatrices(_ri, o.parent.matrixWorld).invert(); _w.premultiply(_pi);
      _w.decompose(o.position, o.quaternion, o.scale); o.updateMatrixWorld(true);
    }
  }
  const M_ = [...mats.values()];
  const _e = new THREE.Euler(0, 0, 0, 'ZYX'), D = Math.PI / 180;
  const target = (M, t) => { const U = M.m.uniforms; return t < 2 ? U.uMat.value[t] : t < 4 ? U.uAmb.value[t - 2] : t < 7 ? U.uReg.value[t - 3] : U.uK.value[t - 7]; };
  const base = (M, t) => { const g = M.gx, ch = g.chans; return t < 2 ? (ch[t] ? ch[t].mat : [0, 0, 0, 0]) : t < 4 ? (ch[t - 2] ? ch[t - 2].amb : [0, 0, 0, 0]) : t < 7 ? g.regs[t - 3] : g.kon[t - 7]; };
  function step(frame) {
    const f = an.loop ? frame % N : Math.min(frame, N - 1);
    for (const n of anim) {
      const o = bones[n], c = chr[n], r = rest[n];
      if (c.T) o.position.set(ev(c.T[0], f), ev(c.T[1], f), ev(c.T[2], f)); else o.position.copy(r.p);
      if (c.R) o.quaternion.setFromEuler(_e.set(ev(c.R[0], f) * D, ev(c.R[1], f) * D, ev(c.R[2], f) * D, 'ZYX')); else o.quaternion.copy(r.q);
      if (c.S) o.scale.set(ev(c.S[0], f), ev(c.S[1], f), ev(c.S[2], f)); else o.scale.copy(r.s);
    }
    for (const o of bbs) if (!chr[o.name]) { const r = rest[o.name]; o.position.copy(r.p); o.quaternion.copy(r.q); o.scale.copy(r.s); }   // (from its rest each frame)
    billboard();
    for (const S of sets) {
      if (S.amb) ev4(S.amb, f, S.U.amb.value);
      S.lights.forEach((L, i) => ev4(L.c, f, S.U.col.value[i]));
    }
    for (const M of M_) {
      for (const C of clr[M.name] || []) {   // the animated colours, through their masks (a kept byte: the material's own)
        const v = target(M, C.t), b0 = base(M, C.t); ev4(C.c, f, _v4);
        v.set(...[0, 1, 2, 3].map(k => (C.mask >>> (24 - 8 * k) & 0xFF) === 0xFF ? b0[k] : _v4.getComponent(k)));
      }
      const T = M.m.uniforms.uTm.value;
      for (let li = 0; li < M.srt.length && li < 8; li++) {
        const S = (srt[M.name] || []).find(e => e.layer === li), s0 = M.srt[li] || [1, 1, 0, 0, 0];
        const su = S ? ev(S.su, f) : s0[0], sv = S ? ev(S.sv, f) : s0[1], rr = S ? ev(S.r, f) : s0[2], tu = S ? ev(S.tu, f) : s0[3], tv = S ? ev(S.tv, f) : s0[4];
        T[li].setUvTransform(-tu, tv, su, sv, rr * D, 0, 0);
      }
    }
    for (const d of draws) d.o.visible = vis[d.bone] ? visAt(vis[d.bone], f) : d.dv;
  }
  return { root, step, frames: N, uZ };
}
