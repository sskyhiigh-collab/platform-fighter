// Fighter rig: GLB loading and retargeting onto the logic rig, foot/hand IK, cape and tail
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { S } from '../state.js';
import { rnd, v1, v2, wrap } from '../core/util.js';
import { emit, matDust } from '../core/particles.js';
import { SOUNDS_COMMON, sfx } from '../core/audio.js';
import { CUR, FT, hsp } from './state.js';
import { J, M_DARK, M_SKIN, SWORD_MESHES, fRoot, fieldMesh, shieldMesh } from './body.js';
import { applyPose } from './poses.js';
import { CHARS } from './registry.js';
import { ACTIVE, withFighter } from './context.js';
import { animPose, buildClips } from './clips.js';
// Fighter materials: the renderer outputs linear colour, so sRGB-tagged textures came out much too dark; show them
// as authored. With no environment map, metal reflects nothing and goes black, so keep it mostly matte.
export function brighten(m) {
  if (m.userData.lit) return; m.userData.lit = true;
  for (const k of ['map', 'emissiveMap']) if (m[k]) { m[k].encoding = THREE.LinearEncoding; m[k].needsUpdate = true; }
  if (m.metalness != null) m.metalness = Math.min(m.metalness, 0.2);
  m.needsUpdate = true;
}

// --- Custom look: each fighter's model (CHARS[id].model) replaces Feebling's body. Feebling's skeleton stays as the
// invisible logic rig (hitboxes, poses); the same pose angles are retargeted onto the model's bones.
// Expects a T-posed humanoid facing +Z with a 22-joint rig (hips, spine, chest, head, 2 arms, 2 legs).
// The model is models/fighter.glb in the game folder. It needs the page to be served (http://), not opened from disk;
// if it can't load, Feebling's own body is used.
export let GLBS = {};   // the bound fighter's loaded models, by character id (each fighter loads its own copy)
export function bindGlbs(g) { GLBS = g; }
// Which model bone stands for each logic-rig joint, so hitboxes sit on the limbs you see
// Which model bone stands for each rig joint, per fighter. spine: bones that share the torso lean; tail: an optional chain that sways behind
export const RIGS = {
};
const RIG_JOINTS = ['hips', 'torso', 'head', 'shL', 'elL', 'fistL', 'shR', 'elR', 'fistR', 'hipL', 'knL', 'footL', 'toeL', 'hipR', 'knR', 'footR', 'toeR'];
   // the active fighter's model
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), DOWN = new THREE.Vector3(0, -1, 0);
const _cv1 = new THREE.Vector3(), _cv2 = new THREE.Vector3(), _hq = new THREE.Quaternion(), _hq2 = new THREE.Quaternion();
export function loadGlb(path, onLoad, onFail) {
  const packed = window.PACKED_MODELS && window.PACKED_MODELS[path];
  if (packed) {
    const b = atob(packed), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    new GLTFLoader().parse(u.buffer, '', onLoad, onFail);
  } else if (!window.PACKED_MODELS) new GLTFLoader().load(path, onLoad, undefined, onFail);
  else onFail();
}
// skin: the index into CHARS[id].skins this model is for. A skin's `parts` ({ usual prop file: its replacement }) swap
// held props and the sword for its own models, authored the same way (same bone, same scale)
export function loadFighterModel(id, path, skin = 0) {
  const SK = (CHARS[id].skins || [])[skin], part = m => SK && SK.parts && SK.parts[m] || m;
  const mine = () => glbs[id] && glbs[id].path === path && glbs[id].skin === skin;
  const RG = RIGS[id] || RIGS.falcon;
  if (!GLTFLoader) return;
  const glbs = GLBS, root = fRoot, owner = ACTIVE;   // the model belongs to whichever fighter asked for it
  glbs[id] = { ready: false, rig: [], mats: [], path, skin };   // path, skin: which skin's model (registry.js swaps skins)
  // Skins can have different meshes (a hat, a coat), so every skin is sized and grounded like the character's usual
  // model (CHARS[id].box: its mesh's lowest and highest point): same scale, same bones, same hitboxes. A skin loaded
  // before the usual model has ever been measured measures it first.
  const base = CHARS[id].sizeBy || CHARS[id].skins && CHARS[id].skins[0] && CHARS[id].skins[0].model;   // sizeBy: a model other than the default sets the size
  if (base && path !== base && !CHARS[id].box) {
    const again = () => { if (mine() && !glbs[id].ready) withFighter(owner, () => { delete GLBS[id]; loadFighterModel(id, path, skin); }); };
    loadGlb(base, g => {
      g.scene.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g.scene);
      CHARS[id].box = [b.min.y, b.max.y]; again();
    }, () => { CHARS[id].box = 'own'; again(); });
    return;
  }
  const onModel = g => {
    if (!mine()) return;      // another skin was picked while this one loaded
    const G = { ready: false, rig: [], mats: [], hipBone: null, hipY: 0, hipScale: 1, fist: 1, plantW: 0, handW: 0 };
    const model = g.scene, bone = n => model.getObjectByName(n);
    if (RIG_JOINTS.some(k => !bone(RG[k]))) { console.warn(path + ': unexpected rig, keeping the stand-in body'); return; }
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    if (!base || path === base) CHARS[id].box = [box.min.y, box.max.y];          // the usual model: the size every skin uses
    const [y0, y1] = Array.isArray(CHARS[id].box) ? CHARS[id].box : [box.min.y, box.max.y], s = (CHARS[id].height || 1.72) / (y1 - y0);
    const worldQ = o => o.getWorldQuaternion(new THREE.Quaternion());
    const restDir = (b, c) => c.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize();
    // kind: how the pose angles drive this bone; hd = rotation taking the bone's rest direction to straight down
    const add = (name, kind, child) => {
      const b = bone(name);
      const r = { b, kind, rest: b.quaternion.clone(), rp: worldQ(b.parent), rpi: worldQ(b.parent).invert(), hd: new THREE.Quaternion() };
      if (child) r.hd.setFromUnitVectors(restDir(b, bone(child)), DOWN);
      r.hdi = r.hd.clone().invert();
      G.rig.push(r); return r;
    };
    add(RG.hips, 'hips'); for (const n of RG.spine) add(n, 'spine'); add(RG.head, 'head');
    const aL = add(RG.shL, 'armL', RG.elL), aR = add(RG.shR, 'armR', RG.elR);
    add(RG.elL, 'elbowL').hd.copy(aL.hd); add(RG.elR, 'elbowR').hd.copy(aR.hd);
    const lL = add(RG.hipL, 'legL', RG.knL), lR = add(RG.hipR, 'legR', RG.knR);
    add(RG.knL, 'kneeL').hd.copy(lL.hd); add(RG.knR, 'kneeR').hd.copy(lR.hd);
    (RG.tail || []).forEach((n, i) => { if (bone(n)) add(n, 'tail').seg = i; });
    (RG.cape || []).forEach((n, i) => { if (bone(n) && bone(n).children[0]) { const r = add(n, 'cape'); r.seg = i; r.kid = bone(n).children[0]; r.last = 0; } });
    // Curl axes, in the T-pose (palms down): fingers fold down toward the palm, the thumb tucks under it
    const wp = b => bone(b).getWorldPosition(new THREE.Vector3());
    for (const [hi, h] of (RG.hands || []).entries()) {
      if (!bone(h.fingers) || !bone(h.thumb)) continue;
      const grip = hi === 1 && RG.gripR;
      const w = wp(h.wrist), dir = wp(h.fingers).sub(w).normalize(), tv = wp(h.thumb).sub(w);
      tv.addScaledVector(dir, -tv.dot(dir));
      const fr = add(h.fingers, 'finger'); fr.axis = new THREE.Vector3().crossVectors(dir, DOWN).normalize(); fr.grip = grip;
      const tr = add(h.thumb, 'thumb'); tr.axis = new THREE.Vector3().crossVectors(tv.normalize(), DOWN).normalize(); tr.grip = grip;
    }
    for (const r of G.rig) r.hdi.copy(r.hd).invert();
    G.hipBone = bone(RG.hips); G.hipY = G.hipBone.position.y;
    G.bones = {}; for (const k of RIG_JOINTS) G.bones[k] = bone(RG[k]);
    if (RG.sword && CHARS[id].swordModel && bone(RG.sword)) loadGlb(part(CHARS[id].swordModel), sg => {
      const sw = sg.scene;
      sw.traverse(o => { o.userData.glb = true; if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; [].concat(o.material).forEach(brighten); } });
      sw.position.fromArray(RG.swordAt || [1.0, 0, 0]);   // the grip sits in the palm (swordAt: where on the sword bone), the blade runs out along its x
      const tip = new THREE.Object3D(); tip.position.set(9.6, 0, 0); sw.add(tip);
      bone(RG.sword).add(sw); G.bones.tipR = tip;
    }, () => console.info(CHARS[id].swordModel + ' not loaded'));
    // held props (CHARS[id].props: [{ model, bone, show(FT) }]): each model is authored in its bone's own space;
    // fighter.js shows or hides them every frame
    G.props = [];
    for (const p of CHARS[id].props || []) if (bone(p.bone)) loadGlb(part(p.model), pg => {
      const o = pg.scene;
      o.traverse(m => { m.userData.glb = true; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; [].concat(m.material).forEach(brighten); } });
      o.visible = false; bone(p.bone).add(o); G.props.push({ o, show: p.show });
    }, () => console.info(p.model + ' not loaded'));
    G.hipScale = G.hipBone.getWorldPosition(new THREE.Vector3()).y / 0.62;   // Feebling's hip height is 0.62 m
    model.scale.setScalar(s); model.position.y = -y0 * s;
    model.updateMatrixWorld(true);
    // ah: ankle height above the sole at rest; slope: how far the foot points down from ankle to toe
    G.legs = ['L', 'R'].map(sd => {
      const l = { h: bone(RG['hip' + sd]), k: bone(RG['kn' + sd]), a: bone(RG['foot' + sd]), t: bone(RG['toe' + sd]) };
      const ap = l.a.getWorldPosition(new THREE.Vector3()), tp = l.t.getWorldPosition(new THREE.Vector3());
      l.aRest = l.a.quaternion.clone(); l.ah = ap.y; l.th = tp.y; l.slope = Math.atan2(ap.y - tp.y, Math.hypot(tp.x - ap.x, tp.z - ap.z));
      return l;
    });
    // arms as two-bone chains ending at the wrist; hh: how high the wrist sits above the knuckles of a closed fist
    G.arms = ['L', 'R'].map((sd, i) => {
      const h = RG.hands && RG.hands[i], a = { h: bone(RG['sh' + sd]), k: bone(RG['el' + sd]), a: bone(h ? h.wrist : RG['fist' + sd]) };
      const wp = a.a.getWorldPosition(new THREE.Vector3()), fp = bone(h ? h.fingers : RG['fist' + sd]).getWorldPosition(new THREE.Vector3());
      a.hh = Math.max(0.05, wp.distanceTo(fp) * 0.55); a.prevLift = 0;
      return a;
    });
    model.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.frustumCulled = false;
      // a part Melee maps only by reflection (mrip extras.matcap: Samus's visor): a skinned matcap of that texture
      const x = o.material; if (!Array.isArray(x) && x.userData && x.userData.matcap && x.map) o.material = new THREE.MeshMatcapMaterial({ name: x.name, matcap: x.map, skinning: true, transparent: x.transparent, opacity: x.opacity });
      for (const m of [].concat(o.material)) { brighten(m); if (m.emissive && !G.mats.includes(m)) G.mats.push(m); }
    });
    model.traverse(o => { o.userData.glb = true; });
    addOutline(G, model, s);
    G.byIdx = []; model.traverse(o => { const mm = /^joint_(\d+)$/.exec(o.name); if (mm && o.isBone) G.byIdx[+mm[1]] = o; });   // hitboxes name bones by index
    const done = () => {
      if (!mine()) return;
      root.add(model);
      G.model = model; G.ready = true; G.path = path; G.skin = skin; glbs[id] = G;
      if (owner) withFighter(owner, () => showModel(S.charId)); else showModel(S.charId);
    };
    // an animation set: the model only counts as loaded once its clips are in, since the hitboxes ride on them
    if (CHARS[id].anims) loadGlb(CHARS[id].anims, ag => {
      G.clips = buildClips(G, ag.animations, model, CHARS[id].rootV);
      // placeholder clips: a clip the set doesn't have yet plays a stand-in (CHARS[id].clipAlias: { missing: stand-in })
      for (const [k, v] of Object.entries(CHARS[id].clipAlias || {})) if (!G.clips[k] && G.clips[v]) G.clips[k] = G.clips[v];
      done();
    }, () => { console.info(CHARS[id].anims + ' not loaded'); done(); });
    else done();
  };
  // Served pages load models/fighter.glb; browsers block this for pages opened straight from disk, so Feebling's body is used then
  loadGlb(path, onModel, () => console.info(path + ' not loaded; using the stand-in body'));
}
// ---------- Player outline: a coloured halo drawn over all scenery, hidden wherever the fighter's own body shows ----------
// Each skinned mesh gets a copy pushed out along its normals (OUTLINE metres) in the player's colour (fighter.js sets it
// each frame from the slot). The body marks the pixels where it's visible in the stencil buffer; the copy is drawn
// after the scenery, ignoring depth, everywhere but those pixels: a thin rim while the fighter is in view, the whole
// silhouette when a platform is in the way.
const OUTLINE = 0.035;
function addOutline(G, model, s) {
  const meshes = []; model.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false, skinning: true,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp });
  const k = { value: OUTLINE / s };   // in model units (the model is scaled by s)
  mat.onBeforeCompile = sh => {
    sh.uniforms.uOut = k;
    // pushed out in the rest pose, before skinning (this material doesn't skin normals): the bones carry it along
    sh.vertexShader = 'uniform float uOut;\n' + sh.vertexShader.replace('#include <skinning_vertex>', '\ttransformed += normalize(normal) * uOut;\n#include <skinning_vertex>');
  };
  for (const m of meshes) {
    for (const bm of [].concat(m.material)) { bm.stencilWrite = true; bm.stencilRef = 1; bm.stencilFunc = THREE.AlwaysStencilFunc; bm.stencilZPass = THREE.ReplaceStencilOp; }
    const h = new THREE.SkinnedMesh(m.geometry, mat);
    h.bindMode = m.bindMode; h.bind(m.skeleton, m.bindMatrix);
    h.position.copy(m.position); h.quaternion.copy(m.quaternion); h.scale.copy(m.scale);
    h.renderOrder = 10; h.frustumCulled = false; h.castShadow = h.receiveShadow = false; h.userData.glb = true; h.userData.src = m;
    m.parent.add(h);
  }
  G.outline = mat;
}
// Melee's model part states (ftParts, subaction "Change Model State" on group 0): states { k: [DObj numbers] } lists the
// DObjs each state k > 0 shows on its own; state 0 is the body: everything not in a state. A mesh's DObj is its
// material's name (mrip: dobj_N), read once (the metal rune swaps materials). Outline copies follow their mesh.
export function setPartState(G, st, states) {
  if (!G || !G.model || G.partSt === st) return; G.partSt = st;
  const extra = new Set(Object.values(states).flat()), show = st ? new Set(states[st]) : null;
  G.model.traverse(o => {
    if (!o.isSkinnedMesh || o.userData.src) return;
    if (o.userData.dobj === undefined) o.userData.dobj = +(([].concat(o.material)[0].name || '').split('_')[1]);
    o.visible = show ? show.has(o.userData.dobj) : !extra.has(o.userData.dobj);
  });
  G.model.traverse(o => { if (o.userData.src) o.visible = o.userData.src.visible; });
}
// Drop a fighter's loaded model (switching to another skin of the same character)
export function unloadModel(id) {
  const G = GLBS[id]; if (!G) return;
  if (G.model && G.model.parent) G.model.parent.remove(G.model);
  delete GLBS[id];
}
// Show the active fighter's model, or Feebling's body in the fighter's colours until one loads
export function showModel(id) {
  for (const k in GLBS) if (GLBS[k].model) GLBS[k].model.visible = k === id;
  S.GLB = GLBS[id] && GLBS[id].ready ? GLBS[id] : { ready: false, rig: [], mats: [] };
  const stand = !S.GLB.ready;
  fRoot.traverse(o => { if (o.isMesh && !o.userData.glb && o !== shieldMesh && o !== fieldMesh) o.visible = stand; });
  M_SKIN.color.setHex(CHARS[id].tint[0]); M_DARK.color.setHex(CHARS[id].tint[1]);
  fRoot.scale.setScalar(S.GLB.ready ? 1 : CHARS[id].scale || 1);
  for (const sm of SWORD_MESHES) sm.visible = stand && !!CHARS[id].sword;
  applyPose(CUR); animPose();
}
// World position of a rig joint: the model's bone when a model is shown, else the stand-in body's joint
export function jointWorld(n, out) {
  const b = S.GLB.ready && S.GLB.bones && S.GLB.bones[n];
  if (b) return b.getWorldPosition(out);
  if (n.startsWith('toe')) return J['foot' + n[3]].localToWorld(out.set(0, -0.02, 0.16));
  return J[n].getWorldPosition(out);
}
// --- Feet on the ground: the poses were made for the stand-in body, whose legs differ from each model's, so after posing,
// each leg is bent or straightened (two-bone IK) to put the foot on the floor. In the standing states both feet are
// planted flat; in every other grounded state a foot is only pushed up if it would sink into the floor.
const PLANT_STATES = new Set(['idle', 'turn', 'crouch', 'shield', 'land', 'jumpsquat', 'hold']);
const _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _p3 = new THREE.Vector3(), _p4 = new THREE.Vector3(), _n = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), QID = new THREE.Quaternion();
function rotateWorld(b, q) {   // turn bone b by world rotation q
  b.parent.getWorldQuaternion(_qa).invert(); b.getWorldQuaternion(_qb);
  b.quaternion.copy(_qa.multiply(q).multiply(_qb)); b.updateMatrixWorld(true);
}
function legIK(l, tgt) {   // ankles keep their posed rotation; only the hip and knee bends change
  const h = l.h.getWorldPosition(_p1), k = l.k.getWorldPosition(_p2), a = l.a.getWorldPosition(_p3);
  const l1 = h.distanceTo(k), l2 = k.distanceTo(a);
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, h.distanceTo(tgt)));
  // knee: set the bend so hip-to-ankle spans d
  const u = _p4.subVectors(k, h).normalize(), v = a.clone().sub(k).normalize();
  _n.crossVectors(u, v);
  if (_n.lengthSq() < 1e-6) _n.set(Math.cos(FT.yaw), 0, -Math.sin(FT.yaw));   // straight leg: bend so the shin swings back
  _n.normalize();
  const phi = Math.acos(Math.max(-1, Math.min(1, u.dot(v))));
  const phiT = Math.PI - Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2))));
  rotateWorld(l.k, _qc.setFromAxisAngle(_n, phiT - phi));
  // hip: swing the leg so the ankle lands on the target
  l.a.getWorldPosition(_p3);
  rotateWorld(l.h, _qc.setFromUnitVectors(_p4.subVectors(_p3, h).normalize(), v.subVectors(tgt, h).normalize()));
}
// Arm IK (arena weapons held in both hands): shoulder and elbow turn so the wrist reaches tgt, the elbow bending
// toward `pole` (a world direction: out and down for a natural hold). arm: one of S.GLB.arms ({ h, k, a }).
const _ae = new THREE.Vector3(), _ad = new THREE.Vector3(), _ap = new THREE.Vector3();
// A fighter's fixed face (RIGS[id].face: joint -> local q / p / s), over whatever its clip does
export function applyFace() {
  const R = RIGS[S.charId], G = S.GLB; if (!R || !R.face || !G.ready || !G.model) return;
  const L = G._face || (G._face = Object.entries(R.face).map(([n, v]) => [G.model.getObjectByName(n), v]).filter(e => e[0]));
  for (const [b, v] of L) { b.quaternion.fromArray(v.q); b.position.fromArray(v.p); b.scale.fromArray(v.s); }
}
export function armIK(arm, tgt, pole) {
  const s = arm.h.getWorldPosition(_p1), e = arm.k.getWorldPosition(_p2), w = arm.a.getWorldPosition(_p3);
  const l1 = s.distanceTo(e), l2 = e.distanceTo(w), d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, s.distanceTo(tgt)));
  _ad.subVectors(tgt, s).normalize();
  _ap.copy(pole).addScaledVector(_ad, -pole.dot(_ad)); if (_ap.lengthSq() < 1e-6) _ap.set(0, -1, 0); _ap.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _ae.copy(s).addScaledVector(_ad, a).addScaledVector(_ap, hgt);                  // where the elbow should be
  rotateWorld(arm.h, _qc.setFromUnitVectors(_p4.subVectors(e, s).normalize(), _n.subVectors(_ae, s).normalize()));
  arm.k.getWorldPosition(_p2); arm.a.getWorldPosition(_p3);
  rotateWorld(arm.k, _qc.setFromUnitVectors(_p4.subVectors(_p3, _p2).normalize(), _n.subVectors(tgt, _p2).normalize()));
}
export function plantFeet() {
  if (!S.GLB.ready || !S.GLB.legs || S.GLB.clips) return;   // authored clips already place the feet
  for (const l of S.GLB.legs) { l.a.quaternion.copy(l.aRest); l.a.updateMatrixWorld(true); }   // the ankle isn't re-posed each tick, so reset it
  const full = FT.grounded && PLANT_STATES.has(FT.state);
  S.GLB.plantW += ((full ? 1 : 0) - S.GLB.plantW) * 0.35;
  if (!FT.grounded) return;
  const w = S.GLB.plantW, gy = FT.pos.y, sc = S.GLB.model.scale.y;
  // where the ankle must be for the foot's lowest point (toe or heel, at the foot's posed angle) to touch the floor
  const targets = () => S.GLB.legs.map(l => {
    const ap = l.a.getWorldPosition(new THREE.Vector3()), tp = l.t.getWorldPosition(_p4);
    const floor = gy + Math.max(l.ah, l.th + ap.y - tp.y);
    if (ap.y >= floor && w < 0.01) return null;                   // foot in the air and nothing to plant
    return new THREE.Vector3(ap.x, ap.y < floor ? floor : ap.y + (floor - ap.y) * w, ap.z);
  });
  let tg = targets();
  // a foot the leg can't reach (it was floating): lower the hips until it can
  if (w > 0.01) {
    let drop = 0;
    S.GLB.legs.forEach((l, i) => {
      if (!tg[i]) return;
      const h = l.h.getWorldPosition(_p1), reach = h.distanceTo(l.k.getWorldPosition(_p2)) + _p2.distanceTo(l.a.getWorldPosition(_p3)) - 0.004;
      const r = _p4.subVectors(h, tg[i]), disc = r.y * r.y - r.lengthSq() + reach * reach;   // lowering the hips by x: |r - x up| = reach
      if (r.lengthSq() > reach * reach) drop = Math.max(drop, disc > 0 ? r.y - Math.sqrt(disc) : r.y);
    });
    if (drop > 0) { S.GLB.hipBone.position.y -= Math.min(0.2, drop) * w / sc; S.GLB.hipBone.updateMatrixWorld(true); }
  }
  S.GLB.legs.forEach((l, i) => { if (tg[i]) legIK(l, tg[i]); });
  tg = targets(); S.GLB.legs.forEach((l, i) => { if (tg[i]) legIK(l, tg[i]); });   // the foot's angle follows the shin, so settle once more
}
// Knuckle-walking: in the grounded states the wrists are pulled onto the floor a little ahead of the shoulders; while moving
// the two fists alternate, lifting and swinging forward, then slamming down (with dust and a thud).
const HAND_STATES = new Set(['idle', 'turn', 'walk', 'dash', 'run', 'crouch', 'land', 'shield', 'jumpsquat', 'skid']);
export function plantHands() {
  if (!S.GLB.ready || !S.GLB.arms || !S.LOOK.quad || S.GLB.clips) return;
  const on = FT.grounded && HAND_STATES.has(FT.state);
  S.GLB.handW += ((on ? 1 : 0) - S.GLB.handW) * 0.3;
  if (S.GLB.handW < 0.01) return;
  const w = S.GLB.handW, gy = FT.pos.y, fx = Math.sin(FT.yaw), fz = Math.cos(FT.yaw), k = (CHARS[S.charId].height || 1.72) / 2;
  const moving = FT.state === 'walk' || FT.state === 'run' || FT.state === 'dash', amp = FT.state === 'walk' ? 0.5 : 1;
  S.GLB.arms.forEach((a, i) => {
    const S = a.h.getWorldPosition(new THREE.Vector3()), W = a.a.getWorldPosition(new THREE.Vector3());
    let tx = S.x + fx * 0.3 * k, tz = S.z + fz * 0.3 * k, lift = 0;
    if (moving) {
      const ph = FT.phase + (i ? Math.PI : 0), sw = Math.sin(ph) * 0.45 * k * amp;
      tx += fx * sw; tz += fz * sw; lift = Math.max(0, Math.cos(ph)) * 0.35 * k * amp;
    }
    if (moving && a.prevLift > 0 && lift === 0 && w > 0.5) {   // a fist just came down
      v1.set(tx, gy + 0.05, tz);
      for (let n = 0; n < 5; n++) emit(v1, v2.set((rnd() - 0.5) * 3, 0.5 + rnd(), (rnd() - 0.5) * 3), matDust, 0.4, 0.5, 0.5);
      sfx(SOUNDS_COMMON['step medium'], 0.35, 0.8);
    }
    a.prevLift = lift;
    const ty = gy + a.hh + lift;
    legIK(a, new THREE.Vector3(W.x + (tx - W.x) * w, W.y + (ty - W.y) * w, W.z + (tz - W.z) * w));
  });
}
// only: a Set of rig kinds to pose (the rest, and the hips' height, are left as they are)
export function applyGlbPose(p, only) {
  for (const r of S.GLB.rig) {
    if (only && !only.has(r.kind)) continue;
    switch (r.kind) {
      case 'hips': _q1.setFromEuler(_e.set(p.flip, p.twist + p.spin, p.roll, 'YXZ')); break;
      case 'spine': _q1.setFromEuler(_e.set(p.lean * 0.5, p.tY * 0.5, 0, 'YXZ')); break;
      case 'head':
        _q1.setFromEuler(_e.set(p.hP, 0, 0));
        if (p.hL > 0.001) {   // hL: keep the head level, eyes straight ahead, however the body under it leans and twists
          const mp = S.GLB.model.parent;
          _q2.copy(mp ? mp.getWorldQuaternion(_hq).invert() : _hq.identity()).multiply(r.b.parent.getWorldQuaternion(_hq2));
          _q1.slerp(_hq.copy(r.rp).multiply(_q2.invert()), Math.min(1, p.hL));
        }
        break;
      case 'armL': _q1.setFromEuler(_e.set(-p.aLf, 0, p.aLo, 'ZXY')).multiply(r.hd); break;
      case 'armR': _q1.setFromEuler(_e.set(-p.aRf, 0, -p.aRo, 'ZXY')).multiply(r.hd); break;
      case 'elbowL': _q1.copy(r.hdi).multiply(_q2.setFromEuler(_e.set(-p.aLe, 0, 0))).multiply(r.hd); break;
      case 'elbowR': _q1.copy(r.hdi).multiply(_q2.setFromEuler(_e.set(-p.aRe, 0, 0))).multiply(r.hd); break;
      case 'legL': _q1.setFromEuler(_e.set(-p.lLf, 0, p.lLo, 'ZXY')).multiply(r.hd); break;
      case 'legR': _q1.setFromEuler(_e.set(-p.lRf, 0, -p.lRo, 'ZXY')).multiply(r.hd); break;
      case 'kneeL': _q1.copy(r.hdi).multiply(_q2.setFromEuler(_e.set(p.lLk, 0, 0))).multiply(r.hd); break;
      case 'kneeR': _q1.copy(r.hdi).multiply(_q2.setFromEuler(_e.set(p.lRk, 0, 0))).multiply(r.hd); break;
      case 'finger': _q1.setFromAxisAngle(r.axis, 1.5 * (r.grip ? 1 : S.GLB.fist)); break;
      case 'thumb': _q1.setFromAxisAngle(r.axis, 0.9 * (r.grip ? 1 : S.GLB.fist)); break;
      case 'cape': {   // streams out behind with speed and when falling, with a slow flutter
        // Each strip is aimed in world terms (angle back from hanging straight down): 55 degrees at rest, as the model
        // drapes it, out to about horizontal at full speed. Its measured direction steers it there, so however far
        // forward he pitches, the cape trails behind him instead of flipping up over his back.
        const k = r.seg, sp = Math.min(1, Math.min(1, hsp() * 5) + Math.min(0.5, Math.max(0, -FT.vel.y) * 2));
        const fx = Math.sin(FT.yaw), fz = Math.cos(FT.yaw);
        // the line of his back (neck down to hips): the cape must always stand off it, or a deep lean lays it flat into his body
        const hb = S.GLB.bones.hips.getWorldPosition(_cv1), bk = S.GLB.bones.head.getWorldPosition(_cv2).sub(hb).negate();
        const back = Math.atan2(-(bk.x * fx + bk.z * fz), -bk.y);
        const want = Math.max(0.96 + 0.62 * sp, back + 0.9) + 0.07 * Math.sin(performance.now() / 1000 * 5 + k * 1.3) * (0.3 + sp);
        const a = r.b.getWorldPosition(_cv1), dv = r.kid.getWorldPosition(_cv2).sub(a);
        const now = Math.atan2(-(dv.x * fx + dv.z * fz), -dv.y);
        r.last = Math.max(-2.6, Math.min(2.6, r.last + 0.5 * wrap(want - now)));
        _q1.setFromEuler(_e.set(r.last, 0, 0)); break; }
      case 'tail': { const w = performance.now() / 1000, k = r.seg;
        _q1.setFromEuler(_e.set(-0.12 - p.lean * 0.25 + 0.06 * Math.sin(w * 2.2 - k), 0.22 * Math.sin(w * 3.1 - k * 0.8) - p.tY * 0.3, 0, 'YXZ')); break; }
    }
    // the delta is expressed in model axes (X left, Y up, Z forward) and applied in the bone's parent frame
    r.b.quaternion.copy(r.rpi).multiply(_q1).multiply(r.rp).multiply(r.rest);
  }
  if (!only) S.GLB.hipBone.position.y = S.GLB.hipY + p.y * S.GLB.hipScale;
}
