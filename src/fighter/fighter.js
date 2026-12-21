// Fighter tick (60 Hz), render interpolation, spawn and respawn
import { computeHurt } from './hurtboxes.js';
import { colStart, colEnd } from './colanim.js';
import { S } from '../state.js';
import { camera } from '../core/renderer.js';
import { rnd, v1 } from '../core/util.js';
import { groundAt } from '../world/collision.js';
import { SPAWN, SPAWNS, blastMesh, outsideBlast } from '../world/stage.js';
import { koBurst, updateRings, updateExplosions } from '../core/particles.js';
import { sfxRespawn } from '../core/audio.js';
import { BUF, IN, NO_AIM, applyInput, captureInput } from '../core/input.js';
import { CUR, FT, fwdX, fwdZ, lockEl, say, setState } from './state.js';
import { M_SKIN, fEyes, fRoot, fieldMesh, shieldMesh } from './body.js';
import { STAND, applyPose, computePose } from './poses.js';
import { dynamicsTick } from './dynamics.js';
import { applyFace, lodFrame, plantFeet, plantHands, poseArticle, setPartState, setPartGroups } from './rig.js';
import { boltsTick, orbsTick, gearTick, renderBolts, renderOrbs, renderGear } from './projectiles.js';
import { grabTick } from './grabs.js';
import { fighterSounds, voice } from './sounds.js';
import { pollPads } from '../core/controllers.js';
import { stateLogic } from './stateMachine.js';
import { fighterPhysics } from './physics.js';
import { DM, M_BAG2, dBody, dRoot, dmgEl, dummyTick, placeDummy } from './dummy.js';
import { HOOK_GUN, HOOK_Y, hookOut, processHitboxes } from './hitboxes.js';
import * as THREE from 'three';
import { jointWorld, RIGS } from './rig.js';
import { NET } from '../net/net.js';
import { COLORS, colorOf, lockTarget } from './targets.js';
import { ACTIVE, FIGHTERS, LOCAL, addFighter, bindFighter, primaryFighter, removeOthers, withFighter } from './context.js';
import { GRIP } from './grabs.js';
import { CHARS, CHAR_IDS } from './registry.js';
import { clearHitboxViews } from './hitboxes.js';
import { reflectorRender } from './reflector.js';
import { moveEvents } from './events.js';
import { flushHits } from './takeHit.js';
import { animTick } from './clips.js';
import { KB_DECAY, applyDI } from './melee.js';
import { recoveryIntangible } from './recovery.js';
import { landmark, landmarkBegin, landmarkEnd } from '../arena/landmark.js';
import { BLOCK, arenaFall, arenaHoldGun, arenaRenderWeapon, arenaTick, botInput } from '../arena/arena.js';
import { ARENA } from '../arena/map.js';
import { SPAWN2, SPAWNS2, Z2, blast2Mesh } from '../world/stage2d.js';
import { floatTick } from '../arena/float.js';

// --- Main fighter tick (60 Hz) ---
// F: this tick's input frame. Live play reads the devices; a rollback replay passes in recorded frames.
export let lastInput = null;
const NEUTRAL = { x: 0, z: 0, held: 0, press: 0, aim: -9999, lock: 0 };   // aim: NO_AIM (a literal: input.js may not be loaded yet here)
// One simulation tick for every fighter, in order. frames[i]: fighter i's input (missing: the local fighter reads the
// devices, the others stand still). Hits on fighters land after everyone has ticked, so same-frame hits trade.
export function simTick(frames) {
  const P = primaryFighter();
  if (!FIGHTERS.some(C => (C === ACTIVE ? S.hitstop : C.hitstop) > 0)) clearHitboxViews();
  try { for (let i = 0; i < FIGHTERS.length; i++) { bindFighter(FIGHTERS[i]); fighterTick(frames && frames[i]); } flushHits(); }
  finally { bindFighter(P); }
}
// fRoot.updateMatrixWorld(true) without the meshes: the simulation only reads bones and joints, and meshes are most of a
// fighter's nodes (32 fighters online made this half the tick). The renderer updates the meshes before drawing.
function simMatrices(o) {
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.parent === null) o.matrixWorld.copy(o.matrix); else o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
  o.matrixWorldNeedsUpdate = false;
  for (const c of o.children) if (!c.isMesh || c.children.length) simMatrices(c);
}
export function fighterTick(F) {
  const main = ACTIVE === LOCAL;
  if (!F) { if (main) { pollPads(); F = captureInput(); } else F = S.arena ? botInput() : NEUTRAL; }
  if (main) lastInput = F;
  if (FT.posed) F = NEUTRAL;   // (posed for a scene: Primid Horde's fake results screen, horde-boss.js; it's fighter state, so online has it too)
  if (FT.dead) return;                       // out of the match
  if (F.quit) { FT.stocks = 0; FT.dead = true; FT.pos.set(0, -50, 0); FT.prev.copy(FT.pos); return; }   // left the room
  FT.prev.copy(FT.pos);
  if (DM.held) DM.prev.copy(DM.pos);
  applyInput(F);
  if (S.hitstop > 0) {
    S.hitstop--; DM.prev.copy(DM.pos);
    if (S.arena && FT.tumble && FT.state === 'hitstun' && BUF.dodge > 0 && !FT.techQ) { BUF.dodge = 0; FT.techQ = true; say('Tech ready'); }   // dodge in a knockdown's hitlag: the tech is queued (recovery.js)
    if (S.hitstop === 0 && FT.diPend) { FT.diPend = false; if (FT.kbN > 0) { applyDI(FT.vel, FT.kbDir, IN.x, IN.z, IN.y || 0); FT.kbN = Math.floor(FT.vel.length() / KB_DECAY); } }
    return;
  }
  FT.diPend = false;
  if (FT.kbN > 0) { FT.kbN--; FT.vel.addScaledVector(FT.kbDir, -KB_DECAY); }   // a Melee-style launch slows by a fixed amount each frame
  FT.t++;
  if (!FT.hold) FT.f++;
  FT.hold = false; FT.quiet = false;
  if (FT.inv > 0 && --FT.inv === 0 && FT.respInv) { FT.respInv = false; colEnd(9); }   // fighter.c: the invincibility timer's end resets colour anim 9
  if (FT.lc > 0) FT.lc--;
  if (FT.slideT > 0) FT.slideT--;
  if (FT.ledgeCD > 0) FT.ledgeCD--;
  if (FT.lcFlash > 0) FT.lcFlash--;
  if (FT.msgT > 0) FT.msgT--;
  FT.airF++;
  if (S.arena) { if (!FT.blocking) FT.shield = Math.min(BLOCK.max, FT.shield + BLOCK.regen); }   // (arena: the right-click guard, arena.js)
  else if (FT.state !== 'shield') FT.shield = Math.min(60, FT.shield + 0.08);
  // shots and hooks read the hands before this tick re-poses the model: put it back where the last tick left it, not
  // where the renderer last drew it (an in-between spot that differs from machine to machine: a desync online)
  fRoot.position.copy(FT.prev); fRoot.rotation.y = FT.yaw; onLedgeTop(); simMatrices(fRoot);
  if (S.arena) arenaTick();
  moveEvents();   // Melee's script events for this frame (flags, body state, model state, invisibility)
  stateLogic();
  if (S.arena) floatTick();   // Ganondorf's float (arena/float.js): after gravity, before the step
  fighterSounds();
  fighterPhysics();
  if (S.d2) onPlane();
  for (const k in BUF) if (BUF[k] > 0) BUF[k]--;
  fRoot.position.copy(FT.pos); fRoot.rotation.y = FT.yaw; onLedgeTop();
  computePose(); applyPose(CUR); animTick();
  { const G = S.GLB, m = (FT.state === 'attack' || FT.state === 'aerial') && FT.move;   // a move's own bone changes on top of its clip (Rollout's spin); G.posed undoes them after
    if (G.posed) { G.posed(); G.posed = null; } if (m && m.pose && G.ready && G.model) m.pose(G); }
  simMatrices(fRoot);
  plantFeet();
  plantHands();
  if (S.arena || S.wpnPreview) arenaHoldGun();   // (wpnPreview: the menu's look at the secondary)
  grabTick();
  applyFace();
  dynamicsTick();   // Melee's capes, ties and hair (dynamics.js): after the pose is final
  if (!NET.on && main && !S.arena) dummyTick();
  boltsTick(); orbsTick(); gearTick();
  const C = CHARS[S.charId]; if (C.partStates) setPartState(S.GLB, FT.evMs || 0, C.partStates);   // model part states from the scripts (Samus's morph ball)
  if (C.partGroups) setPartGroups(S.GLB, C.partGroups, ((C.skins || [])[S.skin] || {}).code, g => FT['evM' + g] ? FT['evM' + g] - 2 : C.partSel ? C.partSel(g) : undefined);   // (partSel: a set the game shows itself: Ganondorf's sword as his arena weapon)   // Melee's other model sets (Peach's fsmash props)
  if (fRoot.userData.ssBall && (FT.moveName !== 'nspecialCharge' || !FT.move)) fRoot.userData.ssBall.visible = false;   // Samus's held Charge Shot: only while charging
  computeHurt();   // this fighter's hurtboxes in this tick's pose (hurtboxes.js)
  processHitboxes();
  if (S.arena) { if (FT.pos.y < ARENA.killY && !FT.dying) arenaFall(); }
  else if (outsideBlast(FT.pos)) { koBurst(FT.pos); voice('die', 0.7); if (NET.on) matchKO(); else if (!main) sparringKO(); else fighterRespawn(); }
}
// 2D: stay on the plane and face left or right (a turnaround swings the body round over its few frames)
function onPlane() {
  FT.pos.z = Z2; FT.vel.z = 0;
  if (FT.state !== 'turn' && FT.state !== 'victory') FT.yaw = Math.sin(FT.yaw) < 0 ? -Math.PI / 2 : Math.PI / 2;
}
// Draw the bound fighter between its last two ticks
// Hanging on its own clip, the model is drawn from the ledge top: the clip hangs below its origin (recovery.js)
function onLedgeTop() { if (FT.state === 'ledge' && S.GLB.clips && S.GLB.clips.ledge_hang) fRoot.position.y = 0; }
// A tether grab's claw and chain (Link's hookshot): from the right hand straight out ahead, at the claw's
// grab height; it's drawn in the fighter's own space (+z ahead). While a caught target is reeled in, it's on them.
const HOOK_LOOK = { chain: 0x9aa0a8, claw: 0x19337f, r: 0.012 };   // Link's hookshot
const ZAX = new THREE.Vector3(0, 0, 1), hookA = new THREE.Vector3(), hookB = new THREE.Vector3();
function renderHook() {
  const m = FT.move, act = FT.state === 'attack' || FT.state === 'aerial';
  const d = act && m && m.hook ? hookOut(m, FT.f) : FT.state === 'hold' && FT.reel > 0 ? FT.reel + 0.75 - HOOK_GUN : 0;
  let c = fRoot.userData.hook;
  if (!(d > 0) || !S.GLB.ready) { if (c) c.visible = false; return; }
  const L = (m && m.hook && m.hook.look) || (FT.state === 'hold' && c && c.userData.look) || HOOK_LOOK;   // hook.look: Samus's Grapple Beam glows
  if (c && c.userData.look !== L) { fRoot.remove(c); c = null; }
  if (!c) {
    c = new THREE.Group(); c.userData.look = L;
    const chainGeo = new THREE.CylinderGeometry(L.r, L.r, 1, 6); chainGeo.rotateX(Math.PI / 2); chainGeo.translate(0, 0, 0.5);
    const clawGeo = new THREE.ConeGeometry(0.07, 0.16, 6); clawGeo.rotateX(Math.PI / 2);
    const mat = col => L.glow ? new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }) : new THREE.MeshLambertMaterial({ color: col });
    c.add(new THREE.Mesh(chainGeo, mat(L.chain)), new THREE.Mesh(clawGeo, mat(L.claw)));
    c.children.forEach(o => { o.castShadow = true; });
    fRoot.add(c); fRoot.userData.hook = c;
  }
  c.visible = true;
  fRoot.updateMatrixWorld(); jointWorld('fistR', hookA); fRoot.worldToLocal(hookA);
  hookB.set(hookA.x * 0.5, HOOK_Y, HOOK_GUN + d);
  const [chain, claw] = c.children;
  chain.position.copy(hookA); hookB.sub(hookA); const len = hookB.length();
  chain.quaternion.setFromUnitVectors(ZAX, hookB.normalize()); chain.scale.set(1, 1, len);
  claw.position.copy(hookA).addScaledVector(hookB, len); claw.quaternion.copy(chain.quaternion);
}
const _shA = new THREE.Vector3(), _shB = new THREE.Vector3();
function renderOne(alpha, dt) {
  if (NET.on) fRoot.visible = !FT.dead;
  { const hd = (FT.state === 'attack' || FT.state === 'aerial') && FT.move && (FT.evHide || FT.move.hide && FT.move.hide(FT.f));   // a move that hides the fighter (Sheik's Vanish)
    if (hd) fRoot.visible = false; else if (fRoot.userData.hid) fRoot.visible = !(NET.on && FT.dead); fRoot.userData.hid = !!hd; }
  fRoot.position.lerpVectors(FT.prev, FT.pos, alpha); fRoot.rotation.y = FT.yaw; onLedgeTop();
  if (ACTIVE.sOff) fRoot.position.add(ACTIVE.sOff);   // online Arena: eased from where a host snapshot moved it (net/authority.js)
  { const r = FT.state === 'wallrun' ? FT.wrRoll || 0 : 0; fRoot.rotation.z += (r - fRoot.rotation.z) * 0.25; }   // wall-running: tipped toward the wall
  { const m = (FT.state === 'attack' || FT.state === 'aerial') && FT.move; fRoot.rotation.order = 'YXZ'; fRoot.rotation.x = m && m.pitch ? m.pitch() : 0; }   // move.pitch: the body turned nose up / down about its own side axis (Melee's ftPartSetRotX of TopN: Ness's PK Thunder 2)
  const glow = FT.posed ? 0 : FT.lcFlash > 0 ? 0x9a9a9a : isIntangible() && (FT.inv <= 0 || FT.t & 4) ? 0x666666 : FT.chFlash && !((FT.t - (FT.chT || 0)) & 4) || FT.hold && !FT.quiet && (FT.t & 4) ? 0x553300 : 0;   // (chFlash: Samus charging her shot, samus.js)
  M_SKIN.emissive.setHex(glow);
  for (const m of S.GLB.mats) m.emissive.setHex(glow);
  lodFrame(S.GLB);   // near: the hi model; far: Melee's low-poly one
  if (S.GLB.outline) { S.GLB.outline.color.set(colorOf(ACTIVE.slot) || '#ffffff'); S.GLB.outline.visible = !document.body.classList.contains('menu') && !S.horde; }   // (none in Primid Horde)   // the see-through outline in the player's colour (none on the main menu)
  if (S.GLB.props) for (const p of S.GLB.props) { p.o.visible = p.show(FT); if (p.anim && p.o.visible) poseArticle(p, p.anim.at(FT)); if (p.look && p.o.visible) p.look(p.o, FT); }   // held props (sword, shield, bow...)
  shieldMesh.visible = FT.state === 'shield' || !!FT.blocking;
  reflectorRender(dt);   // Fox's / Falco's Reflector: Melee's model effects (reflector.js)
  renderBolts(alpha); renderOrbs(alpha); renderGear(alpha); renderHook();
  if (S.arena || S.wpnPreview) arenaRenderWeapon();
  if (shieldMesh.visible) {   // the bubble (body.js shieldMaterial): on the body's middle, sized to the fighter, shrinking as it wears
    const hp = Math.max(0, Math.min(1, FT.shield / (S.arena ? BLOCK.max : 60))), G = S.GLB, R = RIGS[S.charId];
    const h = G && G.ready && G.model ? (CHARS[S.charId].height || 1.72) : 1.72;
    shieldMesh.scale.setScalar((0.45 + 0.55 * hp) * h / 1.72);
    const hip = G && G.ready && G.model && R && R.hips && G.model.getObjectByName(R.hips), tor = hip && R.torso && G.model.getObjectByName(R.torso);
    if (hip) { hip.getWorldPosition(_shA); if (tor) _shA.lerp(tor.getWorldPosition(_shB), 0.5); fRoot.worldToLocal(_shA); shieldMesh.position.set(0, _shA.y, 0); }
    else shieldMesh.position.set(0, 0.85, 0);
    const U = shieldMesh.material.uniforms; U.col.value.set(colorOf(ACTIVE.slot) || '#8fe3ff'); U.t.value = performance.now() / 1000; U.hp.value = hp;
  }
  landmark(S.arena && fRoot.visible && !FT.dead && !S.horde);   // (none in Primid Horde)   // arena: the drop shadow and the landing ring (landmark.js)
  FT.blinkT -= dt;
  const blink = FT.blinkT < 0.12 && FT.blinkT > 0 ? 0.15 : 1;
  if (FT.blinkT <= 0) FT.blinkT = 2 + Math.random() * 3;
  for (const e of fEyes) e.scale.set(1, blink, 1);
  FT.rp.copy(fRoot.position).y += 0.4;
  FT.rv.set(FT.vel.x * 60, FT.vel.y * 60, FT.vel.z * 60);
  const tag = ACTIVE.tag;
  if (tag) {
    v1.copy(fRoot.position).y += (CHARS[S.charId].height || 1.72) + 0.35; v1.project(camera);
    tag.hidden = v1.z > 1 || !fRoot.visible;
    tag.style.transform = `translate(${(v1.x * 0.5 + 0.5) * innerWidth}px, ${(-v1.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    if (S.arena) {   // a green-to-red health bar over the name
      if (!tag.hpBar) { tag.textContent = ''; tag.hpName = document.createElement('span'); tag.hpBar = document.createElement('i'); const b = document.createElement('b'); b.className = 'hpb'; b.append(tag.hpBar); tag.append(tag.hpName, b); }
      const fr = Math.max(0, Math.min(1, (FT.hp || 0) / (FT.hpMax || 1)));
      // dominating you (TF2's icon over their head): only you see it, over the one who dominates you
      const dom = LOCAL && ACTIVE !== LOCAL && (FT['domK' + LOCAL.slot] || 0) >= 4;
      if (dom !== !!tag.domOn) { tag.domOn = dom; tag.classList.toggle('dom', dom); if (dom) tag.style.setProperty('--emb', `url("${new URL(CHARS[S.charId].emblem || 'textures/emblem-dk.png', location.href).href}")`); }   // (their series emblem)
      tag.hpName.textContent = ACTIVE.label; tag.hpBar.style.width = (fr * 100).toFixed(1) + '%'; tag.hpBar.style.background = `hsl(${Math.round(fr * 120)}, 85%, 48%)`;
    } else { if (tag.hpBar) tag.hpBar = null; tag.textContent = `${ACTIVE.label} ${Math.round(FT.pct)}%`; }
  }
}
export function fighterRender(alpha, dt) {
  const P = primaryFighter();
  landmarkBegin();
  try { for (const C of FIGHTERS) { bindFighter(C); renderOne(alpha, dt); } } finally { bindFighter(P); landmarkEnd(); }
  dRoot.position.lerpVectors(DM.prev, DM.pos, alpha); dBody.quaternion.copy(DM.q);
  if (DM.bury > 0) dRoot.position.y -= 0.6;
  if (S.hitstop > 0) { dRoot.position.x += (Math.random() - 0.5) * 0.1; dRoot.position.z += (Math.random() - 0.5) * 0.1; }
  M_BAG2.emissive.setHex(DM.flash > 0 ? 0x993322 : 0);
  blastMesh.visible = S.showHB && !S.d2; blast2Mesh.visible = S.showHB && S.d2;
  updateRings(dt); updateExplosions(dt);
  // damage % floats above the dummy
  v1.copy(dRoot.position).y += 2.1; v1.project(camera);
  dmgEl.hidden = v1.z > 1 || NET.on || S.arena;
  if (!dmgEl.hidden) {
    dmgEl.style.transform = `translate(${(v1.x * 0.5 + 0.5) * innerWidth}px, ${(-v1.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    dmgEl.textContent = DM.pct.toFixed(0) + '%';
    dmgEl.style.color = `hsl(${Math.max(0, 45 - DM.pct * 0.3)}, 100%, ${Math.max(45, 92 - DM.pct * 0.35)}%)`;
  }
  const L = lockTarget();
  lockEl.hidden = !S.lockOn || (L === DM ? NET.on || dmgEl.hidden : false);
  if (!lockEl.hidden) { v1.copy(L === DM ? dRoot.position : L.rpos || L.pos).y += 0.8; v1.project(camera); lockEl.style.transform = `translate(${(v1.x * 0.5 + 0.5) * innerWidth}px, ${(-v1.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -50%)`; }
}

// Dodges (and the respawn grace period online) can't be hit
export function isIntangible() {
  return FT.inv > 0 || recoveryIntangible() || FT.evBody > 0 && (FT.state === 'attack' || FT.state === 'aerial') || FT.state === 'airdodge' && FT.f >= 4 && FT.f <= 19 || FT.state === 'roll' && FT.f >= (FT.rollClip ? 1 : 3) && FT.f <= (FT.rollClip ? 20 : 15) || FT.state === 'spotdodge' && FT.f >= 2 && FT.f <= 15;
}
export function fighterSpawnAt(x, y, z, yaw = S.camYaw + Math.PI) {
  const g = groundAt(x, z, y + 2, y - 60);
  FT.pos.set(x, g ? g.y : y, z); FT.prev.copy(FT.pos); FT.vel.set(0, 0, 0);
  FT.grounded = !!g; FT.jumps = S.FA.maxJumps; FT.ff = false; FT.move = null; FT.sideUsed = false; FT.bomb = 0; FT.veg = 0; FT.peFlN = null; FT.airAnim = 'fall'; FT.airF = 99;
  setState(g ? 'idle' : 'air');
  FT.yaw = yaw;       // default: face away from the camera
  Object.assign(CUR, STAND);
}
export function fighterRespawn() { if (S.d2) fighterSpawnAt(SPAWN2.x, 0, Z2, Math.PI / 2); else fighterSpawnAt(SPAWN.x, SPAWN.y, SPAWN.z); placeDummy(); FT.combo = 0; S.hitstop = 0; sfxRespawn(); }

// ---------- Sparring partner (training, B): a second simulated fighter that stands still and takes real hits ----------
// It runs through exactly the same code as your fighter (its own context), which is what online rollback will use.
export function toggleSparring() {
  const P = primaryFighter();
  if (FIGHTERS.length > 1) { removeOthers(); say('Sparring partner gone'); return; }
  const id = CHAR_IDS[(CHAR_IDS.indexOf(S.charId) + 1) % CHAR_IDS.length];
  const x = FT.pos.x + fwdX() * 2.5, y = FT.pos.y + 2, z = FT.pos.z + fwdZ() * 2.5, yaw = FT.yaw + Math.PI;
  const C = addFighter(1, id);
  addTag(C, 'CPU');
  withFighter(C, () => { fighterSpawnAt(x, y, z, yaw); fRoot.visible = true; });
  say('Sparring: ' + CHARS[id].name);
}
function sparringKO() {
  if (S.d2) fighterSpawnAt(3, 0, Z2, -Math.PI / 2); else fighterSpawnAt(0, 0, -4, 0);
  FT.pct = 0; FT.inv = 60;
  withFighter(LOCAL, () => { FT.kos++; say('K.O.!'); });
}
// A name tag over a fighter that isn't yours ('CPU', or 'P2' online)
export function addTag(C, label) {
  C.label = label; C.tag = document.createElement('div'); C.tag.className = 'ptag'; C.tag.style.color = colorOf(C.slot);
  document.getElementById('tags').appendChild(C.tag);
}
// Online: a K.O. costs a stock; respawn halfway in from your corner with 2 s of invincibility, or you're out.
// This runs inside the simulation, so every machine does it on the same frame.
function matchKO() {
  FT.stocks--; FT.pct = 0;
  if (FT.stocks <= 0) {
    FT.dead = true; GRIP.P = null; FT.vel.set(0, 0, 0); FT.pos.set(0, -50, 0); FT.prev.copy(FT.pos);
    if (ACTIVE === LOCAL) say('Out of stocks');
    return;
  }
  if (S.d2) { const x = SPAWNS2[ACTIVE.slot] || 0; fighterSpawnAt(x * 0.5, 0, Z2, x < 0 ? Math.PI / 2 : -Math.PI / 2); }
  else { const [x, z] = SPAWNS[ACTIVE.slot] || SPAWNS[0]; fighterSpawnAt(x * 0.5, 0, z * 0.5, Math.atan2(-x, -z)); } FT.inv = 120; sfxRespawn();
  FT.respInv = true; colStart(9);   // ftColl_8007B7A4: the respawn's invincibility blinks (colour anim 9) while it lasts
}
