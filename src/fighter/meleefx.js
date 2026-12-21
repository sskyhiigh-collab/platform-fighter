// Melee's model effects (EF_EffectDesc: a joint tree with one animation set), from tools/melee-rip/mstagebg.py's effect
// mode (e.g. `py mstagebg.py EfSs models/samus-effects.glb 0 1`): effect i is the subtree g<i>_j0 with its clip g<i>_a0.
// spawnFx copies it onto a parent (efLib_Create_Attach: it follows the fighter) or at a point (Attach_Pos), in Melee units
// scaled by the fighter's model scale, plays the clip at 60 frames a second (joints by the mixer; BRANCH show / hide and
// material alpha / colour / UV from the clip's extras) and removes it after its lifetime. Visual only: nothing in the
// rollback state, and none are made during a re-run (isQuiet).
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { isQuiet } from '../core/particles.js';
import { loadGlb } from './rig.js';

const FILES = {}, live = [];
const at = (keys, f) => {   // [[frame, ...values]], linear between keys
  if (f <= keys[0][0] || keys.length === 1) return keys[0];   // (one key: held; Ness's PSI Magnet has such tracks, and it threw every frame)
  let i = 1; while (i < keys.length - 1 && keys[i][0] <= f) i++;
  const a = keys[i - 1], b = keys[i]; if (f >= b[0]) return b;
  const u = (f - a[0]) / (b[0] - a[0]); return a.map((v, k) => v + (b[k] - v) * u);
};
const stepAt = (keys, f) => { let v = keys[0][1]; for (const k of keys) { if (k[0] > f) break; v = k[1]; } return v; };
function prep(gltf) {
  const ext = {}; (gltf.parser.json.animations || []).forEach(a => { ext[a.name] = a.extras || {}; });
  const clips = {}; for (const c of gltf.animations) clips[c.name] = c;
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const x = o.material, u = x.userData || {};
    const map = x.map; if (map && u.uv) { map.offset.set(u.uv[0], u.uv[1]); map.repeat.set(u.uv[2], u.uv[3]); }
    o.material = new THREE.MeshBasicMaterial({ map, color: x.color, vertexColors: x.vertexColors, transparent: true, opacity: x.opacity, side: THREE.DoubleSide,
      depthWrite: false, fog: false, blending: u.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    o.frustumCulled = false;
  });
  return { scene: gltf.scene, ext, clips };
}
// preload a file (call when the fighter is picked, so the first spawn shows)
export function fxLoad(file) {
  if (FILES[file] !== undefined) return;
  FILES[file] = null; loadGlb(file, g => { FILES[file] = prep(g); }, () => console.info(file + ' not loaded'));
}
// effect i of file: on parent (an Object3D, following it) or at pos (world), turned by yaw, scale s; life in frames
// loop: the clip repeats until killFx (an effect Melee keeps alive while the fighter's state lasts)
// melee: placed by efspawn.js instead (outer.matrix set by its step(fx), run at spawn and after each frame; its kill(fx) on
// removal); life defaults to the effect's own lifetime (EF_EffectDesc, the root's extras.life)
export function spawnFx(file, i, { parent = null, pos = null, yaw = 0, s = 0.11, life, loop = false, melee = null } = {}) {
  fxLoad(file); const F = FILES[file]; if (!F || isQuiet()) return null;
  const src = F.scene.getObjectByName('g' + i + '_j0'); if (!src) return null;
  const root = src.clone(true), outer = new THREE.Group();
  root.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
  outer.add(root); outer.scale.setScalar(s); outer.rotation.y = yaw;
  if (melee) { outer.matrixAutoUpdate = false; scene.add(outer); if (life === undefined && src.userData.life > 0) life = Math.trunc(src.userData.life); }
  else if (parent) parent.add(outer); else { outer.position.copy(pos); scene.add(outer); }
  const name = 'g' + i + '_a' + 0, clip = F.clips[name], ext = F.ext[name] || {};
  const mixer = new THREE.AnimationMixer(root);
  if (clip) { const a = mixer.clipAction(clip); if (loop) a.setLoop(THREE.LoopRepeat); else { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } a.play(); }
  const meshes = []; root.traverse(o => { if (o.isMesh) meshes.push(o); });
  const hidden = {}; root.traverse(o => { if (/^g\d+_j\d+$/.test(o.name)) hidden[o.name] = !!o.userData.hidden; });
  const under = {}; root.traverse(o => { if (hidden[o.name] !== undefined) { const l = []; o.traverse(c => { if (hidden[c.name] !== undefined) l.push(c.name); }); under[o.name] = l; } });
  const mats = (ext.mat || []).map(e => ({ e, mesh: root.getObjectByName(e.node) })).filter(m => m.mesh);
  const fx = { outer, root, mixer, meshes, hidden, under, mats, vis: ext.vis || [], ptcl: ext.ptcl || [], t: 0, acc: 0, life: loop ? Infinity : life ?? (ext.end || 30), len: loop ? ext.end || 30 : 0, melee };
  mixer.update(0); apply(fx); live.push(fx); if (melee) melee.step(fx); return fx;
}
function apply(fx) {
  const f = fx.len ? fx.t % fx.len : fx.t;
  for (const [j, keys] of fx.vis) for (const c of fx.under[j]) fx.hidden[c] = stepAt(keys, f) < 0.5;
  for (const o of fx.meshes) o.visible = !fx.hidden[o.name.replace(/_d\d+$/, '')];
  for (const { e, mesh } of fx.mats) {
    const m = mesh.material;
    if (e.alpha) m.opacity = at(e.alpha, f)[1];
    if (e.color) { const c = at(e.color, f); m.color.setRGB(c[1], c[2], c[3]); }
    if (e.uv && m.map) { const u = at(e.uv, f); m.map.offset.set(u[1], u[2]); m.map.repeat.set(u[3], u[4]); }
  }
}
export function killFx(fx) {
  const k = live.indexOf(fx); if (k < 0) return;
  live.splice(k, 1); fx.mixer.stopAllAction(); fx.outer.parent && fx.outer.parent.remove(fx.outer);
  if (fx.melee && fx.melee.kill) fx.melee.kill(fx);
}
// each rendered frame: step every effect at 60 frames a second
export function updateFx(dt) {
  for (const fx of live.slice()) {
    fx.acc += Math.min(dt, 0.1);
    while (fx.acc >= 1 / 60 && fx.t < fx.life) { fx.acc -= 1 / 60; fx.t++; fx.mixer.update(1 / 60); if (fx.melee && fx.t < fx.life) { apply(fx); fx.melee.step(fx); } }
    if (fx.t >= fx.life) killFx(fx); else apply(fx);
  }
}
