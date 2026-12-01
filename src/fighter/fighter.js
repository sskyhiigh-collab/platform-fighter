// Fighter tick (60 Hz), render interpolation, spawn and respawn
import { S } from '../state.js';
import { camera } from '../core/renderer.js';
import { rnd, v1 } from '../core/util.js';
import { groundAt } from '../world/collision.js';
import { SPAWN, SPAWNS, blastMesh, outsideBlast } from '../world/stage.js';
import { koBurst, updateRings } from '../core/particles.js';
import { sfxRespawn } from '../core/audio.js';
import { BUF, IN, NO_AIM, applyInput, captureInput } from '../core/input.js';
import { CUR, FT, fwdX, fwdZ, lockEl, say, setState } from './state.js';
import { M_SKIN, fEyes, fRoot, fieldMesh, shieldMesh } from './body.js';
import { STAND, applyPose, computePose } from './poses.js';
import { plantFeet, plantHands } from './rig.js';
import { boltsTick, orbsTick, gearTick, renderBolts, renderOrbs, renderGear } from './projectiles.js';
import { grabTick } from './grabs.js';
import { fighterSounds, voice } from './sounds.js';
import { pollPads } from '../core/controllers.js';
import { stateLogic } from './stateMachine.js';
import { fighterPhysics } from './physics.js';
import { DM, M_BAG2, dBody, dRoot, dmgEl, dummyTick, placeDummy } from './dummy.js';
import { processHitboxes } from './hitboxes.js';
import { NET } from '../net/net.js';
import { COLORS, lockTarget } from './targets.js';
import { ACTIVE, FIGHTERS, LOCAL, addFighter, bindFighter, primaryFighter, removeOthers, withFighter } from './context.js';
import { GRIP } from './grabs.js';
import { CHARS, CHAR_IDS } from './registry.js';
import { clearHitboxViews } from './hitboxes.js';
import { flushHits } from './takeHit.js';
import { animTick } from './clips.js';
import { KB_DECAY, applyDI } from './melee.js';
import { recoveryIntangible } from './recovery.js';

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
export function fighterTick(F) {
  const main = ACTIVE === LOCAL;
  if (!F) { if (main) { pollPads(); F = captureInput(); } else F = NEUTRAL; }
  if (main) lastInput = F;
  if (FT.dead) return;                       // out of the match
  if (F.quit) { FT.stocks = 0; FT.dead = true; FT.pos.set(0, -50, 0); FT.prev.copy(FT.pos); return; }   // left the room
  FT.prev.copy(FT.pos);
  if (DM.held) DM.prev.copy(DM.pos);
  applyInput(F);
  if (S.hitstop > 0) {
    S.hitstop--; DM.prev.copy(DM.pos);
    if (S.hitstop === 0 && FT.diPend) { FT.diPend = false; if (FT.kbN > 0) { applyDI(FT.vel, FT.kbDir, IN.x, IN.z); FT.kbN = Math.floor(FT.vel.length() / KB_DECAY); } }
    return;
  }
  FT.diPend = false;
  if (FT.kbN > 0) { FT.kbN--; FT.vel.addScaledVector(FT.kbDir, -KB_DECAY); }   // a Melee-style launch slows by a fixed amount each frame
  FT.t++;
  if (!FT.hold) FT.f++;
  FT.hold = false; FT.quiet = false;
  if (FT.inv > 0) FT.inv--;
  if (FT.lc > 0) FT.lc--;
  if (FT.slideT > 0) FT.slideT--;
  if (FT.ledgeCD > 0) FT.ledgeCD--;
  if (FT.lcFlash > 0) FT.lcFlash--;
  if (FT.msgT > 0) FT.msgT--;
  FT.airF++;
  if (FT.state !== 'shield') FT.shield = Math.min(60, FT.shield + 0.08);
  stateLogic();
  fighterSounds();
  fighterPhysics();
  for (const k in BUF) if (BUF[k] > 0) BUF[k]--;
  fRoot.position.copy(FT.pos); fRoot.rotation.y = FT.yaw; onLedgeTop();
  computePose(); applyPose(CUR); animTick();
  fRoot.updateMatrixWorld(true);
  plantFeet();
  plantHands();
  grabTick();
  if (!NET.on && main) dummyTick();
  boltsTick(); orbsTick(); gearTick();
  processHitboxes();
  if (outsideBlast(FT.pos)) { koBurst(FT.pos); voice('die', 0.7); if (NET.on) matchKO(); else if (!main) sparringKO(); else fighterRespawn(); }
}
// Draw the bound fighter between its last two ticks
// Hanging on its own clip, the model is drawn from the ledge top: the clip hangs below its origin (recovery.js)
function onLedgeTop() { if (FT.state === 'ledge' && S.GLB.clips && S.GLB.clips.ledge_hang) fRoot.position.y = 0; }
function renderOne(alpha, dt) {
  if (NET.on) fRoot.visible = !FT.dead;
  fRoot.position.lerpVectors(FT.prev, FT.pos, alpha); fRoot.rotation.y = FT.yaw; onLedgeTop();
  const glow = FT.lcFlash > 0 ? 0x9a9a9a : isIntangible() && (FT.inv <= 0 || FT.t & 4) ? 0x666666 : FT.hold && !FT.quiet && (FT.t & 4) ? 0x553300 : 0;
  M_SKIN.emissive.setHex(glow);
  for (const m of S.GLB.mats) m.emissive.setHex(glow);
  if (S.GLB.outline) S.GLB.outline.color.set(COLORS[ACTIVE.slot] || '#ffffff');   // the see-through outline in the player's colour
  if (S.GLB.props) for (const p of S.GLB.props) p.o.visible = p.show(FT);   // held props (sword, shield, bow...)
  shieldMesh.visible = FT.state === 'shield';
  fieldMesh.visible = (FT.state === 'attack' || FT.state === 'aerial') && FT.move && FT.move.tick === fieldMesh.userData.tick && FT.f < 20;
  if (fieldMesh.visible) fieldMesh.rotation.y += dt * 6;
  renderBolts(alpha); renderOrbs(alpha); renderGear(alpha);
  if (shieldMesh.visible) shieldMesh.scale.setScalar(0.45 + 0.55 * FT.shield / 60);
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
    tag.textContent = `${ACTIVE.label} ${Math.round(FT.pct)}%`;
  }
}
export function fighterRender(alpha, dt) {
  const P = primaryFighter();
  try { for (const C of FIGHTERS) { bindFighter(C); renderOne(alpha, dt); } } finally { bindFighter(P); }
  dRoot.position.lerpVectors(DM.prev, DM.pos, alpha); dBody.quaternion.copy(DM.q);
  if (DM.bury > 0) dRoot.position.y -= 0.6;
  if (S.hitstop > 0) { dRoot.position.x += (Math.random() - 0.5) * 0.1; dRoot.position.z += (Math.random() - 0.5) * 0.1; }
  M_BAG2.emissive.setHex(DM.flash > 0 ? 0x993322 : 0);
  blastMesh.visible = S.showHB;
  updateRings(dt);
  // damage % floats above the dummy
  v1.copy(dRoot.position).y += 2.1; v1.project(camera);
  dmgEl.hidden = v1.z > 1 || NET.on;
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
  return FT.inv > 0 || recoveryIntangible() || FT.state === 'airdodge' && FT.f >= 4 && FT.f <= 19 || FT.state === 'roll' && FT.f >= (FT.rollClip ? 1 : 3) && FT.f <= (FT.rollClip ? 20 : 15) || FT.state === 'spotdodge' && FT.f >= 2 && FT.f <= 15;
}
export function fighterSpawnAt(x, y, z, yaw = S.camYaw + Math.PI) {
  const g = groundAt(x, z, y + 2, y - 60);
  FT.pos.set(x, g ? g.y : y, z); FT.prev.copy(FT.pos); FT.vel.set(0, 0, 0);
  FT.grounded = !!g; FT.jumps = S.FA.maxJumps; FT.ff = false; FT.move = null; FT.sideUsed = false; FT.bomb = 0; FT.airAnim = 'fall'; FT.airF = 99;
  setState(g ? 'idle' : 'air');
  FT.yaw = yaw;       // default: face away from the camera
  Object.assign(CUR, STAND);
}
export function fighterRespawn() { fighterSpawnAt(SPAWN.x, SPAWN.y, SPAWN.z); placeDummy(); FT.combo = 0; S.hitstop = 0; sfxRespawn(); }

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
  fighterSpawnAt(0, 0, -4, 0); FT.pct = 0; FT.inv = 60;
  withFighter(LOCAL, () => { FT.kos++; say('K.O.!'); });
}
// A name tag over a fighter that isn't yours ('CPU', or 'P2' online)
export function addTag(C, label) {
  C.label = label; C.tag = document.createElement('div'); C.tag.className = 'ptag'; C.tag.style.color = COLORS[C.slot];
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
  const [x, z] = SPAWNS[ACTIVE.slot] || SPAWNS[0];
  fighterSpawnAt(x * 0.5, 0, z * 0.5, Math.atan2(-x, -z)); FT.inv = 120; sfxRespawn();
}
