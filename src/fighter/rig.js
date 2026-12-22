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
import { OUTLINED, outlineMaterials } from '../core/outline.js';
import { camera } from '../core/renderer.js';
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
    G.legTail = (RG.legTail || []).map(n => bone(n)).filter(Boolean);   // chains that follow the legs' clip in the arena's split pose (Fox's tail)
    if (RG.sword && CHARS[id].swordModel && bone(RG.sword)) loadGlb(part(CHARS[id].swordModel), sg => {
      const sw = sg.scene;
      sw.traverse(o => { o.userData.glb = true; if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; [].concat(o.material).forEach(brighten); } });
      sw.position.fromArray(RG.swordAt || [1.0, 0, 0]);   // the grip sits in the palm (swordAt: where on the sword bone), the blade runs out along its x
      const tip = new THREE.Object3D(); tip.position.set(9.6, 0, 0); sw.add(tip);
      bone(RG.sword).add(sw); G.bones.tipR = tip;
    }, () => console.info(CHARS[id].swordModel + ' not loaded'));
    // held props (CHARS[id].props: [{ model, bone, show(FT), look(o, FT) (each frame it shows: Peach's turnip faces) }]): each model is authored in its bone's own space;
    // fighter.js shows or hides them every frame. article: a Melee article held as Melee holds it (it_80274F48 pins its
    // bone_attach_id joint, `attach`, default 1, to the bone: every joint from the root down to it loses its own offset
    // and turn; article = the root's scale relative to the bone)
    G.props = [];
    for (const p of CHARS[id].props || []) if (bone(p.bone)) loadGlb(part(p.model), pg => {
      const o = pg.scene;
      if (p.article) {
        for (let k = 0; k <= (p.attach ?? 1); k++) { const j = o.getObjectByName('joint_' + String(k).padStart(2, '0')); if (j) { j.position.set(0, 0, 0); j.quaternion.identity(); } }
        const r = o.getObjectByName('joint_00'); if (r) r.scale.setScalar(p.article);
      }
      o.traverse(m => { m.userData.glb = true; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; [].concat(m.material).forEach(brighten); } });
      o.visible = false; bone(p.bone).add(o); G.props.push({ o, show: p.show, anim: p.anim, look: p.look, joints: {} });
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
    model.traverse(o => { if (o.isMesh) { o.castShadow = true; prepMesh(G, o); } });
    model.traverse(o => { o.userData.glb = true; });
    shareSkeleton(model);
    cullSphere(model, s);
    addOutline(G);
    if (!CHARS[id].noLod) addLod(G, model, path);   // (noLod: no -lo.glb, the full model at any distance: Giga Bowser)
    G.byIdx = []; model.traverse(o => { const mm = /^joint_(\d+)$/.exec(o.name); if (mm && o.isBone) G.byIdx[+mm[1]] = o; });   // hitboxes name bones by index
    if (!G.byIdx.length) { let sk = null; model.traverse(o => { if (!sk && o.isSkinnedMesh) sk = o.skeleton; }); if (sk) G.byIdx = sk.bones.slice(); }   // named bones (Ultimate rips): the skin's joint order, which is the game's skeleton order
    const done = () => {
      if (!mine()) return;
      root.add(model);
      G.model = model; G.ready = true; G.path = path; G.skin = skin; glbs[id] = G;
      if (CHARS[id].partGroups) setPartGroups(G, CHARS[id].partGroups, SK && SK.code, () => undefined);   // Melee's model sets at spawn (menus too)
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
// a fighter mesh's materials: a part Melee maps only by reflection (mrip extras.matcap: Samus's visor) becomes a skinned
// matcap of that texture; all are brightened, and the ones that glow join G.mats (hit flashes)
function prepMesh(G, o) {
  const x = o.material; if (!Array.isArray(x) && x.userData && x.userData.matcap && x.map) o.material = new THREE.MeshMatcapMaterial({ name: x.name, matcap: x.map, skinning: true, transparent: x.transparent, opacity: x.opacity });
  // Melee's specular render mode (mrip MSPEC=1: extras.spec, the material's shininess; Giga Bowser's glossy hide): Phong,
  // white highlights, its bump (normal map) kept
  if (!Array.isArray(x) && x.userData && x.userData.spec && !x.userData.matcap) o.material = new THREE.MeshPhongMaterial({ name: x.name, map: x.map, normalMap: x.normalMap, color: x.color, skinning: true,
    shininess: x.userData.spec, specular: new THREE.Color(0x333333), transparent: x.transparent, opacity: x.opacity, alphaTest: x.alphaTest, side: x.side });
  if (!Array.isArray(x) && x.userData && x.userData.bumpUv && o.material.normalMap && o.geometry.attributes.uv2) o.material.onBeforeCompile = bumpUv2;
  for (const m of [].concat(o.material)) { brighten(m); if (m.emissive && !G.mats.includes(m)) G.mats.push(m); }
}
// a bump layer on its own UV set (mrip extras.bumpUv: Giga Bowser's hide, TEXCOORD_1, read by three.js as 'uv2'): r128's
// normal map only reads the colour map's UVs, so its two chunks are rewritten to read uv2
function bumpUv2(s) {
  s.vertexShader = 'attribute vec2 uv2;\nvarying vec2 vUvB;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vUvB = uv2;');
  s.fragmentShader = 'varying vec2 vUvB;\n' + s.fragmentShader
    .replace('#include <normalmap_pars_fragment>', THREE.ShaderChunk.normalmap_pars_fragment.replace(/vUv\b/g, 'vUvB'))
    .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(/vUv\b/g, 'vUvB'));
}
// ---------- Melee's low-poly model (LOD): <model>-lo.glb (mrip MLOD=1), on the same bones ----------
// Melee draws distant fighters with a low-poly model kept in each costume file. Its meshes are bound to the fighter's own
// bones (the same skeleton, shared) and sorted by three.js layers, so part states (.visible) still work as they did:
//   - the shadow pass always draws the low-poly set (LAYER_SHADOW: the sun's shadow camera sees it; the hi set casts none)
//   - the view draws the hi set up close and the low-poly one past LOD_FAR metres from the camera (back under LOD_NEAR)
// A fighter in a part state (Samus's morph ball) stays hi: the low-poly set has no copies of those parts.
export const LAYER_SHADOW = 1;
const LAYER_OFF = 2, LOD_FAR = 24, LOD_NEAR = 21;
function addLod(G, model, path) {
  // the body's own meshes, taken now: held props (Link's bow) join the model before the low-poly set loads, and the set
  // must not hang off one of them (it hid with the bow, so far-away Link vanished)
  const hi = []; model.traverse(o => { if (o.isSkinnedMesh) hi.push(o); });
  if (!hi.length) return;
  loadGlb(path.replace(/\.glb$/, '-lo.glb'), lg => {
    const lo = [], by = n => model.getObjectByName(n);
    lg.scene.updateMatrixWorld(true);
    lg.scene.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const bones = o.skeleton.bones.map(b => by(b.name)); if (bones.some(b => !b)) return;
      prepMesh(G, o);
      const m = new THREE.SkinnedMesh(o.geometry, o.material);
      m.name = o.name; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
      m.bind(new THREE.Skeleton(bones, o.skeleton.boneInverses), o.bindMatrix);
      m.castShadow = true; m.userData.glb = true; m.userData.lod = true; m.layers.set(LAYER_SHADOW);
      hi[0].parent.add(m); lo.push(m);
      // the fighter's culling sphere, into this mesh's own frame (as cullSphere does)
      const sph = model.userData.cull; m.frustumCulled = !!sph;
      if (sph) { model.updateMatrixWorld(true); m.geometry.boundingSphere = sph.clone().applyMatrix4(new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(m.matrixWorld).invert()); }
    });
    if (!lo.length) return;
    for (const o of hi) o.castShadow = false;
    shareSkeleton(model);
    G.lod = { hi, lo, far: false };
  }, () => {});   // (no low-poly model: the hi one does everything)
}
const _lv = new THREE.Vector3();
export function lodFrame(G) {
  const L = G.lod; if (!L || !G.model) return;
  const d = G.model.getWorldPosition(_lv).distanceTo(camera.position);
  const far = !G.partSt && (L.far ? d > LOD_NEAR : d > LOD_FAR);
  if (far === L.far) return; L.far = far;
  for (const o of L.hi) o.layers.set(far ? LAYER_OFF : 0);
  for (const o of L.lo) if (far) o.layers.enable(0); else o.layers.disable(0);
}
// Culling: a skinned mesh's own bounds are its bind pose, which its bones carry far from, so every mesh of the fighter
// gets one sphere round the whole body instead (the bind-pose bounds, half as large again, plus CULL_M for big swings),
// and three.js skips the fighter wherever that misses the view: the main camera, the shadow camera and the outline
// mask each test it. (Before, culling was off: every fighter was drawn three times a frame wherever it was.)
const CULL_M = 1.5;
// GLTFLoader gives every skinned mesh its own Skeleton, even when they all bind the same joints; three.js recomputes and
// uploads each one's bone matrices on every render call (the view, the outline mask). Meshes binding the same bones
// with the same inverse binds share one, so a fighter's bones are worked out once a pass, not once per mesh.
export function shareSkeleton(model) {
  const pool = [];
  model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const k = o.skeleton, hit = pool.find(p => p.bones.length === k.bones.length && p.bones.every((b, i) => b === k.bones[i]) && p.boneInverses.every((m, i) => m.equals(k.boneInverses[i])));
    if (hit) o.skeleton = hit; else pool.push(k);
  });
}
function cullSphere(model, s) {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert(), box = new THREE.Box3(), b = new THREE.Box3(), rel = new THREE.Matrix4(), meshes = [];
  model.traverse(o => { if (!o.isMesh) return; meshes.push(o); if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.union(b.copy(o.geometry.boundingBox).applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld))); });
  if (box.isEmpty()) return;
  const sph = box.getBoundingSphere(new THREE.Sphere()); sph.radius = sph.radius * 1.5 + CULL_M / s;   // (model units)
  model.userData.cull = sph;   // (the outline pass bounds its work by it too)
  for (const o of meshes) {
    o.geometry.boundingSphere = sph.clone().applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld).invert());   // into the mesh's own frame
    o.frustumCulled = true;
  }
}
// ---------- Player outline: a line around the fighter's silhouette, through walls (core/outline.js draws it) ----------
// G.outline: the skinned mask material (fighter.js sets its colour and visibility each frame); G.outlineR: the rigid one
function addOutline(G) {
  const m = outlineMaterials(); G.outline = m.skin; G.outlineR = m.rigid; OUTLINED.add(G);
}
// Melee's model part states (ftParts, subaction "Change Model State" on group 0): states { k: [DObj numbers] } lists the
// DObjs each state k > 0 shows on its own; state 0 is the body: everything not in a state. A mesh's DObj is its
// material's name (mrip: dobj_N), read once (the metal rune swaps materials).
// a held article's own animation (prop.anim(FT) -> [state, frame] or null for its rest pose): sets the joints the
// item's state AnimJoints track, each track replacing that part of the joint's rest TRS, as HSD's AObj does
const _eu = new THREE.Euler(0, 0, 0, 'ZYX');
export function poseArticle(p, at) {
  const A = p.anim.data, st = at && A.states[at[0]];
  for (const k in A.bind) {
    const j = p.joints[k] || (p.joints[k] = p.o.getObjectByName('joint_' + String(k).padStart(2, '0'))); if (!j) continue;
    const [t, r, s] = A.bind[k], tr = st && st.joints[k];
    const v = (ty, b) => { const x = tr && tr[ty]; return x == null ? b : typeof x === 'number' ? x : x[Math.min(at[1], x.length - 1)]; };
    j.position.set(v(5, t[0]), v(6, t[1]), v(7, t[2]));
    j.quaternion.setFromEuler(_eu.set(v(1, r[0]), v(2, r[1]), v(3, r[2])));
    j.scale.set(v(8, s[0]), v(9, s[1]), v(10, s[2]));
  }
}
export function setPartState(G, st, states) {
  if (!G || !G.model || G.partSt === st) return; G.partSt = st;
  const extra = new Set(Object.values(states).flat()), show = st ? new Set(states[st]) : null;
  G.model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    if (o.userData.dobj === undefined) o.userData.dobj = +(([].concat(o.material)[0].name || '').split('_')[1]);
    o.visible = show ? show.has(o.userData.dobj) : !extra.has(o.userData.dobj);
  });
}
// Melee's model sets (FtPartsDesc, decomp ftparts.c ftParts_80074B6C): each group lists its states' DObjs; the state
// shown is visible and the group's other states hidden (-1 hides them all). P = CHARS[id].partGroups:
// { def: { group: state }, rows: { _: { group: [[dobj...] per state] }, <skin code>: {...} } } (rows by costume).
// sel(g): the state the scripts set (FT.evM<g> - 2), or undefined for the default.
export function setPartGroups(G, P, code, sel) {
  if (!G || !G.model) return;
  const R = P.rows[code] || P.rows._, st = {};
  for (const g in R) { const v = sel(g); st[g] = v === undefined ? P.def[g] : v; }
  const key = JSON.stringify(st); if (G.partGr === key) return; G.partGr = key;
  const vis = new Map();
  for (const g in R) R[g].forEach((L, j) => L.forEach(d => vis.set(d, vis.get(d) || j === st[g])));
  G.model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    if (o.userData.dobj === undefined) o.userData.dobj = +(([].concat(o.material)[0].name || '').split('_')[1]);
    if (vis.has(o.userData.dobj)) o.visible = vis.get(o.userData.dobj);
  });
}
// Drop a fighter's loaded model (switching to another skin of the same character)
export function unloadModel(id) {
  const G = GLBS[id]; if (!G) return;
  OUTLINED.delete(G);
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
  const R = RIGS[S.charId], G = S.GLB; if (!R || (!R.face && !R.trim) || !G.ready || !G.model) return;
  const L = G._face || (G._face = Object.entries(R.face || {}).map(([n, v]) => [G.model.getObjectByName(n), v]).filter(e => e[0]));
  for (const [b, v] of L) { b.quaternion.fromArray(v.q); b.position.fromArray(v.p); b.scale.fromArray(v.s); }
  // RIGS[id].trim ({ clips, bones: joint -> local quaternion }): a turn after the clip, while one of `clips` plays
  // (weighted through the clips' cross-fade, as animPose blends them). A clip that doesn't key the joint leaves last
  // tick's result in place, so that is put back to the clip's rotation first (it would stack up otherwise)
  const T = R.trim && (G._trim || (G._trim = Object.entries(R.trim.bones).map(([n, q]) => [G.model.getObjectByName(n), new THREE.Quaternion().fromArray(q), new THREE.Quaternion(), null]).filter(e => e[0])));
  if (!T) return;
  const w = FT.ab > 0 && FT.ap && G.clips && G.clips[FT.ap] ? 1 - FT.ab / FT.abN : 1, C = R.trim.clips;
  const k = FT.wpn === 1 ? 0 : (C.includes(FT.ac) ? w : 0) + (w < 1 && C.includes(FT.ap) ? 1 - w : 0);   // (not with the secondary out: its hold poses the tie)
  for (const e of T) {
    const [b, d, base] = e;
    if (e[3] && b.quaternion.equals(e[3])) b.quaternion.copy(base);
    base.copy(b.quaternion); if (k > 0) b.quaternion.multiply(_trq.identity().slerp(d, k)); (e[3] || (e[3] = new THREE.Quaternion())).copy(b.quaternion);
  }
}
const _trq = new THREE.Quaternion();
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
