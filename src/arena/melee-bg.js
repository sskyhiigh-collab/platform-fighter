// The animated backgrounds of the Melee-themed arena maps: the GLBs from tools/melee-rip/mstagebg.py played as Melee's
// stage code plays them (decomp gr/grbattle.c, gr/grlast.c, gr/granime.c).
//   A map GObj's animation set n is played on a "part": joint p (Ground_801C3FA4 counts joints in the tree's order) with
//   its subtree (grAnime_801C7FF8, looping if the stage's anim_loops table says so) or on that joint alone
//   (grAnime_801C8098 + 801C7980: once). Joints come from the glTF clip; materials (alpha, colour, UV scroll) from the
//   clip's extras, sampled here each frame. Everything runs at Melee's 60 frames a second.
// Left out: particles (track 40), KONST / TEV colour tracks, and the stages' colour overlays (Battlefield's swap fade,
// Final Destination's fades), which are approximated with a 60-frame opacity fade.
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { brighten, loadGlb } from '../fighter/rig.js';

const isJoint = n => /^g\d+_j\d+$/.test(n);
// A texture's own TEV stage (mstagebg.py tevdesc): its colour / alpha become d +- lerp(a, b, c) over GX's inputs and the
// TObj's konst / tev0 / tev1 registers (uniforms, so the colour tracks can animate them), then modulate the material.
const TC = { 0x80: 'uK.rgb', 0x81: 'vec3(uK.r)', 0x82: 'vec3(uK.g)', 0x83: 'vec3(uK.b)', 0x84: 'vec3(uK.a)', 0x85: 'uT0.rgb', 0x86: 'vec3(uT0.a)', 0x87: 'uT1.rgb', 0x88: 'vec3(uT1.a)',
  0: 'diffuseColor.rgb', 1: 'vec3(diffuseColor.a)', 8: 'tx.rgb', 9: 'vec3(tx.a)', 10: 'diffuseColor.rgb', 11: 'vec3(diffuseColor.a)', 12: 'vec3(1.0)', 13: 'vec3(0.5)', 15: 'vec3(0.0)' };
const TA = { 0x40: 'uK.r', 0x41: 'uK.g', 0x42: 'uK.b', 0x43: 'uK.a', 0x44: 'uT0.a', 0x45: 'uT1.a', 0: 'diffuseColor.a', 4: 'tx.a', 5: 'diffuseColor.a', 7: '0.0' };
function tevShader(m, tev) {
  const u = m.userData.tevU = { uK: { value: new THREE.Vector4(...tev.konst) }, uT0: { value: new THREE.Vector4(...tev.tev0) }, uT1: { value: new THREE.Vector4(...tev.tev1) } };
  const sum = (S, d, op, z) => { const [a, b, c, e] = S.map(x => d[x] || z); return 'clamp(' + e + (op === 1 ? ' - ' : ' + ') + 'mix(' + a + ', ' + b + ', ' + c + '), 0.0, 1.0)'; };
  const col = tev.on[0] ? sum(tev.c, TC, tev.cop, 'vec3(0.0)') : 'tx.rgb', al = tev.on[1] ? sum(tev.a, TA, tev.aop, '0.0') : 'tx.a';
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform vec4 uK; uniform vec4 uT0; uniform vec4 uT1;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      'vec4 tx = mapTexelToLinear(texture2D(map, vUv));\ndiffuseColor *= vec4(' + col + ', ' + al + ');');
  };
  m.customProgramCacheKey = () => 'tev' + col + al;
}
function unlit(x, fog = false) {   // the background's own colours, no lights (Melee draws them unlit too); fog only where asked (the menu)
  brighten(x);
  const map = x.map ? x.map.clone() : null;   // each material its own texture copy, for its UV transform
  if (map) { map.needsUpdate = true; const u = x.userData.uv; if (u) { map.offset.set(u[0], u[1]); map.repeat.set(u[2], u[3]); } }
  const o = { color: x.color, vertexColors: x.vertexColors, transparent: x.transparent, opacity: x.opacity, alphaTest: x.alphaTest, side: THREE.DoubleSide, depthWrite: !x.transparent, fog };
  const m = x.userData.matcap ? new THREE.MeshMatcapMaterial({ ...o, matcap: map }) : new THREE.MeshBasicMaterial({ ...o, map });   // reflection-mapped: a matcap
  m.userData.a0 = x.opacity; m.userData.fade = 1;
  if (map && x.userData.tev) tevShader(m, x.userData.tev);
  return m;
}
const at = (keys, f) => {   // keys [[frame, ...values]], linear between them
  if (f <= keys[0][0]) return keys[0];
  let lo = 0, hi = keys.length - 1;
  if (f >= keys[hi][0]) return keys[hi];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (keys[m][0] <= f) lo = m; else hi = m; }
  const a = keys[lo], b = keys[hi], u = (f - a[0]) / (b[0] - a[0]);
  return a.map((v, i) => v + (b[i] - v) * u);
};

const stepAt = (keys, f) => { let v = null; for (const k of keys) { if (k[0] > f) break; v = k[1]; } return v; };   // [[frame, value]]: held until the next; null before the first (a delayed track changes nothing yet)

// A background: copies of the scene (s.copies: [[x, y, z, ry], ...], or one at s.at), each with its own mixer
export class Bg {
  constructor(M, gltf, s) {
    this.ext = {}; (gltf.parser.json.animations || []).forEach(a => { this.ext[a.name] = a.extras || {}; });
    this.clips = {}; for (const c of gltf.animations) this.clips[c.name] = c;
    // texture image swaps (extras.mat timg: [[frame, glTF texture]]): their images, loaded up front
    this.tex = {}; for (const x of Object.values(this.ext)) for (const e of x.mat || []) for (const [, i] of e.timg || [])
      if (!(i in this.tex)) { this.tex[i] = null; gltf.parser.getDependency('texture', i).then(t => { this.tex[i] = t; }); }
    gltf.scene.traverse(o => { if (o.isMesh) { o.material = unlit(o.material, !!s.fog); if (o.isSkinnedMesh) o.material.skinning = true; o.castShadow = o.receiveShadow = false; o.frustumCulled = false; } });   // (skinned: Whispy's trunk)
    this.roots = []; this.mixers = []; this.parts = []; this.fades = [];
    for (const [x, y, z, ry] of s.copies || [[...s.at, s.ry || 0]]) {
      const r = this.roots.length ? gltf.scene.clone() : gltf.scene, outer = new THREE.Group();
      outer.add(r); outer.scale.setScalar(s.k); outer.position.set(x, y, z); outer.rotation.y = ry; M.group.add(outer);
      this.roots.push(r); this.mixers.push(new THREE.AnimationMixer(r));
    }
    // JOBJ_HIDDEN per joint (hiding only its own meshes), from rest; the joints under each (for BRANCH's FlagsAll)
    this.hidden = {}; this.under = {}; this.meshes = this.roots.map(() => []);
    this.roots[0].traverse(o => { if (isJoint(o.name)) { this.hidden[o.name] = !!o.userData.hidden; const u = []; o.traverse(c => { if (isJoint(c.name)) u.push(c.name); }); this.under[o.name] = u; } });
    this.roots.forEach((r, i) => r.traverse(o => { if (o.isMesh) this.meshes[i].push([o, o.name.replace(/_d\d+$/, '')]); }));
    this.showMeshes();
  }
  showMeshes() { for (const l of this.meshes) for (const [o, j] of l) o.visible = !this.hidden[j]; }
  obj(n) { return this.roots[0].getObjectByName(n); }
  // show / hide a whole GObj
  show(gi, on) { for (const r of this.roots) { const o = r.getObjectByName('g' + gi + '_j0'); if (o) o.visible = on; } }
  shown(gi) { const o = this.obj('g' + gi + '_j0'); return !!o && o.visible; }
  // play set n of GObj gi on part p: with its subtree (all) or alone; loop (default: the set's own flag)
  play(gi, n, p = 0, all = true, loop) {
    const name = 'g' + gi + '_a' + n, clip = this.clips[name], ext = this.ext[name] || {};
    const top = this.obj('g' + gi + '_j' + p); if (!top) return null;
    const js = new Set(); if (all) top.traverse(o => { if (isJoint(o.name)) js.add(o.name); }); else js.add(top.name);
    loop = loop == null ? !!ext.loop : loop;
    for (const q of this.parts.filter(q => q.gi === gi && [...q.js].some(j => js.has(j)))) this.stop(q);
    const key = name + '_p' + p + (all ? 'a' : 's');
    const sub = clip ? new THREE.AnimationClip(key, clip.duration, clip.tracks.filter(t => js.has(t.name.split('.')[0]))) : null;
    const acts = sub && sub.tracks.length ? this.mixers.map(m => { const a = m.clipAction(sub); a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce); a.clampWhenFinished = true; a.play(); return a; }) : [];
    const mats = (ext.mat || []).filter(e => js.has(e.node.replace(/_d\d+$/, ''))).map(e => ({ e, mesh: this.obj(e.node) })).filter(m => m.mesh);
    const vis = (ext.vis || []).filter(([j]) => js.has(j));
    const q = { gi, js, acts, mats, vis, end: ext.end || 0, loop, t: 0 };
    this.parts.push(q); this.apply(q); return q;
  }
  stop(q) { for (const a of q.acts) a.stop(); this.parts.splice(this.parts.indexOf(q), 1); }
  frame(q) { return q.loop && q.end ? q.t % q.end : Math.min(q.t, q.end); }   // the part's frame
  done(q) { return !q || q.t >= q.end; }                                     // played through once
  apply(q) {
    const f = this.frame(q);
    for (const { e, mesh } of q.mats) {
      const m = mesh.material;
      if (e.alpha) { m.userData.a0 = at(e.alpha, f)[1]; m.transparent = true; }
      if (e.color) { const c = at(e.color, f); m.color.setRGB(c[1], c[2], c[3]); }
      if (e.uv && m.map) { const u = at(e.uv, f); m.map.offset.set(u[1], u[2]); m.map.repeat.set(u[3], u[4]); }
      if (e.timg && m.map) { const t = this.tex[stepAt(e.timg, f)]; if (t && m.map.image !== t.image) { m.map.image = t.image; m.map.needsUpdate = true; } }
      if (m.userData.tevU) for (const [k, n] of [['konst', 'uK'], ['tev0', 'uT0'], ['tev1', 'uT1']]) if (e[k]) { const c = at(e[k], f); m.userData.tevU[n].value.set(c[1], c[2], c[3], c[4]); }
    }
  }
  // fade a GObj's opacity from a to b over n frames (the stages' colour overlays, approximated)
  fade(gi, a, b, n) {
    const ms = []; for (const r of this.roots) r.getObjectByName('g' + gi + '_j0')?.traverse(o => { if (o.isMesh) ms.push(o.material); });
    for (const m of ms) m.transparent = true;
    const f = { gi, ms, a, b, n, t: 0 }; this.fades = this.fades.filter(x => x.gi !== gi); this.fades.push(f); return f;
  }
  faded(gi) { return !this.fades.some(f => f.gi === gi); }
  // one Melee frame
  tick() {
    for (const m of this.mixers) m.update(1 / 60);
    for (const q of this.parts) { q.t++; this.apply(q); }
    // BRANCH tracks, in the joints' tree order (a parent's FlagsAll first, then its children's own)
    const vs = []; for (const q of this.parts) { const f = this.frame(q); for (const [j, keys] of q.vis) { const v = stepAt(keys, f); if (v != null) vs.push([q.gi * 1000 + +j.split('_j')[1], j, v]); } }
    vs.sort((x, y) => x[0] - y[0]);
    for (const [, j, v] of vs) for (const c of this.under[j]) this.hidden[c] = v < 0.5;
    if (vs.length) this.showMeshes();
    for (const f of this.fades) { f.t++; const v = f.a + (f.b - f.a) * Math.min(1, f.t / f.n); for (const m of f.ms) m.userData.fade = v; }
    this.fades = this.fades.filter(f => f.t < f.n);
    for (const r of this.roots) r.traverse(o => { if (o.isMesh) o.material.opacity = o.material.userData.a0 * o.material.userData.fade; });
  }
}

// ---------- Battlefield (grbattle.c): backgrounds 1, 2, 4, each looping its set 0; every 2400-3600 frames GObj 3 (the
// warp) plays through, then a different one at random takes over and the old one fades out ----------
export function battlefieldBg(bg) {
  const BGS = [1, 2, 4], wait = () => 2400 + Math.floor(Math.random() * 1200);
  let cur = 1, prev = -1, state = 0, timer = wait(), warp = null;
  for (const i of [...BGS, 3]) bg.show(i, i === cur);
  bg.play(cur, 0);
  return () => {
    if (state === 0 && timer-- < 0) { state = 1; bg.show(3, true); warp = bg.play(3, 0); }
    else if (state === 1 && bg.done(warp)) {
      prev = cur; do cur = BGS[Math.floor(Math.random() * BGS.length)]; while (cur === prev);
      bg.show(cur, true); bg.play(cur, 0); bg.fade(cur, 0, 1, 60); bg.fade(prev, 1, 0, 60); state = 2;
    } else if (state === 2 && bg.faded(prev)) { bg.show(prev, false); bg.show(3, false); state = 0; timer = wait(); }
    bg.tick();
  };
}

// ---------- Final Destination (grlast.c): GObjs 4-8 go through phases 1-12 together. Part 2 of each loops one set the
// whole time (4: 0, 5: 4, 6: 6, 7: 8, 8: 10); part 1 plays the phase's set once. A phase moves on when its anims are
// through (where Melee waits for them) and either it asks to at once or 1800 frames have passed. Then they fade out
// for GObj 9's scene (13-16) and come back (17 -> 1). The background colour follows grLast_8021C40C. ----------
export function finalDestinationBg(bg, bg0) {
  const LV = [4, 5, 6, 7, 8], LOOPSET = [0, 4, 6, 8, 10], SET = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8, 11: 9, 12: 10 };
  const NOW = { 2: 1, 3: 1, 4: 1, 6: 1, 8: 1, 10: 1, 11: 1, 13: 1, 14: 1, 16: 1, 17: 1 };   // phases that move on as soon as they can
  let phase = 0, t = 0, ready = false, lv = [], col = null;
  const sky = new THREE.Color(bg0), from = new THREE.Color();
  const tint = (hex, n) => { from.copy(sky); col = { to: new THREE.Color(hex), n, t: 0 }; };
  const startLv = () => { for (let i = 0; i < 5; i++) { bg.show(LV[i], true); bg.play(LV[i], LOOPSET[i], 2, true); } };
  const anim = n => { lv = LV.map(g => bg.play(g, n, 1, false, false)); };
  const allDone = () => lv.every(q => bg.done(q));
  const set = p => {
    phase = p; t = 0; ready = !!NOW[p];
    if (SET[p] != null) anim(SET[p]);
    if (p === 1) bg.show(9, false);
    if (p === 10) tint(0xaacaff, 120);
    if (p === 13) { tint(0xc8c8c8, 120); for (const g of LV) bg.fade(g, 1, 0, 60); }
    if (p === 14) { tint(0x000000, 60); for (const g of LV) bg.show(g, false); bg.show(9, true); bg.play(9, 0, 0, true); bg.fade(9, 0, 1, 60); }
    if (p === 16) { tint(0x000000, 60); bg.fade(9, 1, 0, 60); }
    if (p === 17) { startLv(); anim(0); for (const g of LV) bg.fade(g, 0, 1, 60); }
  };
  const g7 = () => bg.parts.find(q => q.gi === 7 && q.js.has('g7_j2'));
  const next = () => {
    switch (phase) {
      case 2: case 4: case 6: case 8: case 11: return allDone() ? phase + 1 : 0;
      case 9: { const q = g7(); return q && bg.frame(q) >= 100 ? 10 : 0; }
      case 10: { const q = g7(); return !q || bg.frame(q) >= q.end - 1 ? 11 : 0; }
      case 13: return !col && bg.faded(8) ? 14 : 0;
      case 14: return bg.faded(9) ? 15 : 0;
      case 16: return !col && bg.faded(9) ? 17 : 0;
      case 17: return bg.faded(4) ? 1 : 0;
      default: return phase + 1;
    }
  };
  // GObj 7's wobble (grLast_8021AC30 / 8021ADD0): its root turns about X and Y by a random walk (speeds bounce between
  // +-1/20 degree a frame, angles within +-15 / +-10 degrees), scaled by w: w rises over 180 frames in phase 9 (the
  // vortex) and falls over 58 in phase 10. Not in the animation data, so the vortex looked frozen.
  const D = Math.PI / 180, rs = () => (Math.random() * D / 250 + D / 1000) * (Math.random() < 0.5 ? 1 : -1);
  const wob = { x: 0, y: 0, vx: 0, vy: 0, ax: rs(), ay: rs(), w: 0 };
  const wobble = () => {
    const o = wob; if (phase === 9) o.w = Math.min(1, o.w + 1 / 180); else if (phase === 10) o.w = Math.max(0, o.w - 1 / 58);
    o.vx = Math.max(-D / 20, Math.min(D / 20, (o.vx + o.ax) * 0.99)); o.vy = Math.max(-D / 20, Math.min(D / 20, (o.vy + o.ay) * 0.99));
    o.x += o.vx; if (o.x > 15 * D) { o.x = 15 * D; o.vx = -Math.abs(o.vx); o.ax = -(Math.random() * D / 250 + D / 1000); } else if (o.x < -15 * D) { o.x = -15 * D; o.vx = Math.abs(o.vx); o.ax = Math.random() * D / 250 + D / 1000; }
    o.y += o.vy; if (o.y > 10 * D) { o.y = 10 * D; o.vy = -Math.abs(o.vy); o.ay = -(Math.random() * D / 250 + D / 1000); } else if (o.y < -10 * D) { o.y = -10 * D; o.vy = Math.abs(o.vy); o.ay = Math.random() * D / 250 + D / 1000; }
    for (const r of bg.roots) { const j = r.getObjectByName('g7_j0'); if (j) { j.rotation.x = o.x * o.w; j.rotation.y = o.y * o.w; } }
  };
  for (const g of [...LV, 9]) bg.show(g, false);
  startLv(); set(1);
  return () => {
    if (t > 1800) ready = true;
    t++;
    if (phase === 17 && t === 1) Object.assign(wob, { x: 0, y: 0, vx: 0, vy: 0, ax: rs(), ay: rs(), w: 0 });
    if (ready) { const n = next(); if (n) set(n > 17 ? 1 : n); }
    if (phase === 15 && !col) {   // random dim colours, 60-119 frames each
      let r, g, b; do { r = (Math.random() < 0.5) * 30; g = (Math.random() < 0.5) * 30; b = (Math.random() < 0.5) * 30; } while (r + g + b === 90);
      tint((r << 16) | (g << 8) | b, 60 + Math.floor(Math.random() * 60));
    }
    if (col) { col.t++; sky.copy(from).lerp(col.to, Math.min(1, col.t / col.n)); if (col.t >= col.n) col = null; }
    if (scene.background && scene.background.isColor) scene.background.copy(sky);
    bg.tick(); wobble();
  };
}

// Load a background (file in models/arena/) into map M; make(bg) returns its frame step. Steps run at 60 a second.
export function loadBg(M, file, s, make) {
  loadGlb('models/arena/' + file, gltf => {
    const bg = new Bg(M, gltf, s), step = make(bg); let acc = 0, last = 0; M.bg = bg;
    M.bgFrame = t => { if (!last) last = t; acc = Math.min(acc + t - last, 0.25); last = t; while (acc >= 1 / 60) { acc -= 1 / 60; step(); } };
  }, () => console.info(file + ' not loaded'));
}
