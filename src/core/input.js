// Input: keyboard, mouse, touch, camera drag, and the fighter's press buffer (BUF) and stick
import { S } from '../state.js';
import { canvas } from './renderer.js';
import { initAudio, setMuted } from './audio.js';
import { toggleSparring, fighterRespawn } from '../fighter/fighter.js';
import { FT, setLock } from '../fighter/state.js';
import { CHAR_IDS, setCharacter } from '../fighter/registry.js';
import { AIM, PAD } from './controllers.js';
import { NET } from '../net/net.js';
import { lockCycle, lockOff } from '../fighter/targets.js';

// ---------- Input ----------
export const keys = new Set();

const clampPitch = p => Math.max(0.05, Math.min(1.3, p));
addEventListener('keydown', e => {
  if (!S.playing) return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;   // typing (the chat)
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
  if (k === 'm') setMuted(!S.muted);
  if (S.arena) {   // arena mode (arena/arena.js): its own keys; no lock-on
    if (k === 'tab') e.preventDefault();
    if (k === 'enter' && !e.repeat && arenaHooks.reset) arenaHooks.reset();
    if (k === 'h' && !e.repeat) S.showHB = !S.showHB;
    if (k === 'b' && !e.repeat && arenaHooks.bot) arenaHooks.bot();
    if (k === 'tab') S.board = true;   // hold Tab: the full scoreboard (arena.js drawScores)
    if (k === 'o' && !e.repeat && arenaHooks.keys) arenaHooks.keys();   // show / hide the controls
    if (k === 'k' && !e.repeat && arenaHooks.swap) arenaHooks.swap();   // the next fighter (Training and online)
    if (!e.repeat && arenaAir(k)) return;
    const a = ARENA_KEYMAP[k];
    if (a && !e.repeat) { fPress(a); if (a.startsWith('ab')) fPress('spec'); }   // an ability is also a special press (chains, rocket boosts)
    return;
  }
  if (S.d2) {   // 2D mode: Smash / Rivals-style keys; no lock-on or camera
    if (k === 'tab') e.preventDefault();
    if (k === 'enter' && !NET.on) { FT.kos = 0; fighterRespawn(); }
    if (k === 'h' && !e.repeat) S.showHB = !S.showHB;
    if (k === 'b' && !e.repeat && !NET.on) { toggleSparring(); return; }
    if (k === 'v' && !e.repeat && !NET.on) { setCharacter(CHAR_IDS[(CHAR_IDS.indexOf(S.charId) + 1) % CHAR_IDS.length]); return; }
    const a = KEYMAP_2D[k];
    if (a && !e.repeat) fPress(a);
    return;
  }
  if (k === 'enter' && !NET.on) { FT.kos = 0; fighterRespawn(); }
  if (k === 'tab') e.preventDefault();
  if (k === 'h' && !e.repeat) S.showHB = !S.showHB;
  if (k === 'r' && !e.repeat) { lockCycle(1); return; }    // lock on / next target
  if (k === 't' && !e.repeat) { lockOff(); return; }
  if (k === 'b' && !e.repeat && !NET.on && S.playing) { toggleSparring(); return; }
  if (k === 'v' && !e.repeat && !NET.on) { setCharacter(CHAR_IDS[(CHAR_IDS.indexOf(S.charId) + 1) % CHAR_IDS.length]); return; }
  if (!e.repeat && FT.state === 'hold' && (k === 'w' || k === 's')) fPress(k === 'w' ? 'up' : 'down');   // holding: W / S throw up / down
  const a = KEYMAP[k];
  if (a && !e.repeat) fPress(a);
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'tab') S.board = false; });
addEventListener('blur', () => { S.board = false; });
// Mouse: left click attacks, right click specials, middle click toggles lock-on; the camera follows the mouse once it is captured
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  if (!S.playing) return;
  if (!S.d2 && document.pointerLockElement !== canvas && canvas.requestPointerLock) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) {} }
  keys.add('mouse' + e.button);
  if (S.arena) { if (arenaAir('mouse' + e.button)) return; if (e.button === 0) fPress('atk'); else if (e.button === 2) fPress('block'); return; }
  if (e.button === 0) fPress('atk');
  else if (e.button === 2) fPress('spec');
  else if (e.button === 1 && !S.d2) { e.preventDefault(); lockCycle(1); }
});
addEventListener('mouseup', e => keys.delete('mouse' + e.button));
// Mouse sensitivity (Options slider): a multiplier on the camera turn rates below, 0.25x to 2.5x, 1 = the old fixed rate
const sens0 = parseFloat(localStorage.getItem('mouseSens'));
export const MOUSE = { sens: sens0 >= 0.25 && sens0 <= 2.5 ? sens0 : 1 };
export function setMouseSens(v) { MOUSE.sens = Math.max(0.25, Math.min(2.5, v)); localStorage.setItem('mouseSens', String(MOUSE.sens)); }
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas || S.d2) return;
  const k = MOUSE.sens;
  if (S.arena) { S.camYaw -= e.movementX * 0.0022 * k; S.camPitch = Math.max(-1.25, Math.min(1.3, S.camPitch + e.movementY * 0.0022 * k)); return; }
  if (!S.lockOn) S.camYaw -= e.movementX * 0.0025 * k;
  S.camPitch = clampPitch(S.camPitch + e.movementY * 0.002 * k);
});
addEventListener('blur', () => keys.clear());

let dragX = null;
canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') dragX = e.clientX; });
addEventListener('pointerup', () => dragX = null);
let dragY = 0;
canvas.addEventListener('pointerdown', e => { dragY = e.clientY; });
addEventListener('pointermove', e => { if (dragX !== null && !S.arena && !S.d2 && document.pointerLockElement !== canvas) {   /* (holding a button with the mouse captured used to pin the camera's pitch) */ if (!S.lockOn) S.camYaw -= (e.clientX - dragX) * 0.006; S.camPitch = clampPitch(S.camPitch + (e.clientY - dragY) * 0.005); dragX = e.clientX; dragY = e.clientY; } });
canvas.addEventListener('wheel', e => { e.preventDefault(); if (S.d2) return; if (S.arena) { fPress(e.deltaY > 0 ? 'wpn1' : 'wpn0'); return; } S.camDist = Math.max(5, Math.min(20, S.camDist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });

const stick = document.getElementById('stick'), stickKnob = stick.querySelector('i');
export let stickId = null, stickO = { x: 0, y: 0 }, stickV = { x: 0, y: 0 }, camTouch = null;
canvas.addEventListener('touchstart', e => {
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth / 2 && stickId === null) {
      stickId = t.identifier; stickO = { x: t.clientX, y: t.clientY };
      stick.style.left = t.clientX + 'px'; stick.style.top = t.clientY + 'px'; stick.hidden = false;
    } else if (camTouch === null) camTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
  }
  e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchmove', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === stickId) {
      let dx = t.clientX - stickO.x, dy = t.clientY - stickO.y;
      const l = Math.hypot(dx, dy), mx = 45;
      if (l > mx) { dx *= mx / l; dy *= mx / l; }
      stickV = { x: dx / mx, y: dy / mx };
      stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (camTouch && t.identifier === camTouch.id && !S.d2) {
      S.camYaw -= (t.clientX - camTouch.x) * 0.008; S.camPitch = clampPitch(S.camPitch + (t.clientY - camTouch.y) * 0.006); camTouch.x = t.clientX; camTouch.y = t.clientY;
    }
  }
  e.preventDefault();
}, { passive: false });
const endTouch = e => {
  for (const t of e.changedTouches) {
    if (t.identifier === stickId) { stickId = null; stickV = { x: 0, y: 0 }; stick.hidden = true; stickKnob.style.transform = ''; }
    if (camTouch && t.identifier === camTouch.id) camTouch = null;
  }
};
canvas.addEventListener('touchend', endTouch); canvas.addEventListener('touchcancel', endTouch);
const jumpBtn = document.getElementById('jumpBtn');
jumpBtn.addEventListener('touchstart', e => { e.preventDefault(); initAudio(); fPress('jump'); S.touchJump = true; }, { passive: false });
const endJump = () => { S.touchJump = false; };
jumpBtn.addEventListener('touchend', endJump); jumpBtn.addEventListener('touchcancel', endJump);
document.getElementById('atkBtn').addEventListener('touchstart', e => { e.preventDefault(); initAudio(); fPress('atk'); }, { passive: false });

// ---------- Per-frame input ----------
// The simulation never reads the keyboard, mouse or pads directly. Once per tick the live devices are captured into an
// input frame { x, z, held, press, aim, lock }: the stick in world space quantized to -127..127, buttons as bitmasks over
// ACTS, a right-stick aim angle (milliradians, or -9999), and lock-on. applyInput() feeds a frame to the fighter.
// Rollback netcode sends and replays these frames, so every machine simulates from exactly the same inputs.
// pad: held while the attack button in play came from a controller (its aerial directions are on the C-stick)
export const ACTS = ['jump', 'grab', 'smash', 'atk', 'up', 'down', 'usmash', 'dsmash', 'spec', 'specUp', 'specDown', 'shield', 'crouch', 'upMod', 'downMod', 'walk', 'pad',
  'dodge', 'ab1', 'ab2', 'ab3', 'ab4', 'block', 'wpn0', 'wpn1', 'reload', 'use', 'wpn2', 'hopMode', 'airF', 'airU', 'airD'];   // the last twelve: arena mode (use: get in / out of vehicles; wpn2: a picked-up weapon; hopMode: Z in the air, short / full auto-hops)
// Arena mode keys: Shift dodge, E / R / X / V the four abilities (neutral, side, up, down special), C crouch (fast fall,
// hitfall), 1 / 2 (or the wheel) melee / weapon
// Aerial controls (Options > Controls, saved): `aim` (default on): Q in the air picks forward, up or down air by the
// camera's pitch; off, Q is always forward air. `bind`: a key (or mouse0-2) for each of forward / up / down air, none by
// default. In the air a bound key does only its aerial (Shield's and Grab's buttons are free there); on the ground it
// keeps its usual action. Decided here, on this machine's own fighter, so the frames carry it (airF / airU / airD) and
// every machine simulates the same aerial.
const air0 = (() => { try { return JSON.parse(localStorage.getItem('airCtrl')) || {}; } catch (e) { return {}; } })();
export const AIR_CTRL = { aim: air0.aim !== false, bind: { fair: '', uair: '', dair: '', ...(air0.bind || {}) } };
export function setAirCtrl(aim, bind) {
  if (aim != null) AIR_CTRL.aim = aim;
  if (bind) Object.assign(AIR_CTRL.bind, bind);
  localStorage.setItem('airCtrl', JSON.stringify(AIR_CTRL));
}
const AIR_ACT = { fair: 'airF', uair: 'airU', dair: 'airD' };
function arenaAir(k) {
  if (FT.grounded) return false;
  for (const n in AIR_ACT) if (AIR_CTRL.bind[n] === k) { fPress(AIR_ACT[n]); return true; }
  if (!AIR_CTRL.aim && ARENA_KEYMAP[k] === 'smash') { fPress('airF'); return true; }   // (aimed aerials off: Q is forward air)
  return false;
}
const ARENA_KEYMAP = { ' ': 'jump', f: 'grab', q: 'smash', shift: 'dodge', e: 'ab1', r: 'ab2', x: 'ab3', v: 'ab4', c: 'crouch', '1': 'wpn0', '2': 'wpn1', '3': 'wpn2', t: 'reload', g: 'use', z: 'hopMode' };
export const arenaHooks = {};   // arena/arena.js fills these in (reset, bot, swap)
const BIT = {}; ACTS.forEach((a, i) => { BIT[a] = 1 << i; });
export const NO_AIM = -9999;
export let BUF = {};     // sim state: buffered presses (a press stays live for 6 frames)
// Keyboard: WASD, Space, Shift, C, E, Q, F, X, R around the left hand; the older J/K/L/U/Y/I/O/P/G keys still work
const KEYMAP = { ' ': 'jump', f: 'grab', g: 'grab', q: 'smash', j: 'atk', k: 'up', l: 'down', u: 'smash', y: 'usmash', i: 'spec', o: 'specUp', p: 'specDown', shift: 'shield', c: 'crouch' };
// 2D keys (Smash / Rivals style): WASD or arrows are the stick (W / S are up / down: up tilt, up special, crouch,
// fast fall, drop through), Space jump, J or left click attack, K or right click special, L or Shift shield, F or ;
// grab, Q or U smash (aimed with the stick; in the air an aerial by the stick)
const KEYMAP_2D = { ' ': 'jump', j: 'atk', k: 'spec', l: 'shield', shift: 'shield', f: 'grab', ';': 'grab', q: 'smash', u: 'smash' };
const LC_WINDOW = 9;   // an L-cancel counts if the shield was pressed within this many frames before touching down
let pending = 0, pendingAim = NaN;
// A device press: recorded into the next captured frame
export function fPress(a) { if (BIT[a]) pending |= BIT[a]; }
export function pressAim(ang) { pendingAim = ang; }
export const took = a => { if (BUF[a] > 0) { BUF[a] = 0; return true; } return false; };
// Held buttons this frame. upMod / downMod: held to turn an attack, smash or special into its up or down version
export const held = a => (IN.held & BIT[a]) !== 0;
function liveHeld(a, mag) {
  if (S.arena) switch (a) {
    case 'jump': return keys.has(' ');
    case 'atk': return keys.has('mouse0');
    case 'smash': case 'usmash': return keys.has('q');
    case 'block': return keys.has('mouse2');
    case 'spec': return keys.has('e') || keys.has('r') || keys.has('x') || keys.has('v');
    case 'specUp': return keys.has('x');
    case 'specDown': return keys.has('v');
    case 'crouch': return keys.has('c');
    case 'dodge': return keys.has('shift');
    case 'grab': return keys.has('f');
    default: return false;
  }
  if (PAD.held[a]) return true;
  if (S.d2) switch (a) {
    case 'jump': return keys.has(' ') || S.touchJump;
    case 'shield': return keys.has('shift') || keys.has('l');
    case 'atk': return keys.has('j') || keys.has('mouse0');
    case 'spec': return keys.has('k') || keys.has('mouse2');
    case 'smash': case 'usmash': return keys.has('q') || keys.has('u');
    case 'walk': return keys.has('x') || mag < 0.75;
    default: return false;   // up / down / crouch come from the stick (captureInput)
  }
  switch (a) {
    case 'jump': return keys.has(' ') || S.touchJump;
    case 'shield': return keys.has('shift');
    case 'crouch': return keys.has('c');
    case 'upMod': return keys.has('e');
    case 'downMod': return keys.has('c');
    case 'smash': return keys.has('u') || keys.has('q') && !keys.has('e');
    case 'usmash': return keys.has('y') || keys.has('q') && keys.has('e');
    case 'atk': return keys.has('j') || keys.has('mouse0');
    case 'spec': return keys.has('i') || keys.has('mouse2');
    case 'specDown': return keys.has('p') || keys.has('mouse2') && keys.has('c');
    case 'walk': return keys.has('x') || mag < 0.75;
  }
  return false;
}
export let IN = { x: 0, y: 0, z: 0, mag: 0, ang: 0, held: 0 };   // sim state: this frame's stick (world space) and held buttons
export function bindInput(buf, inp) { BUF = buf; IN = inp; }   // fighter/context.js: switch fighters
// Read the devices into a frame (the camera turns the stick into world space here, so the frame is camera-free)
// 2D: the stick's up / down hold the up / down / crouch bits (by its sector, as in Melee); holding a grab, a fresh push
// throws (up / down, or toward / away: an aimed smash press); a fresh push down also presses crouch (drops from a ledge,
// spot dodges from shield, down throws). The frame keeps its shape: z carries the stick's up / down (down positive).
let lastH2 = 0, lastSide = false;
function capture2D() {
  let x = 0, y = 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) y += 1;
  if (keys.has('s') || keys.has('arrowdown')) y -= 1;
  x = Math.max(-1, Math.min(1, x + stickV.x + PAD.lx)); y = Math.max(-1, Math.min(1, y - stickV.y - PAD.ly));
  const ax = Math.abs(x), vert = Math.abs(y) >= ax * 0.8;
  let h = 0; for (const a of ACTS) if (liveHeld(a, ax)) h |= BIT[a];
  if (vert && y > 0.45) h |= BIT.upMod;
  if (vert && y < -0.45) h |= BIT.downMod;
  if (vert && y < -0.6) h |= BIT.crouch;
  const st = FT.state, hold = st === 'hold' || st === 'carry', side = ax > 0.7 && !vert;
  if ((h & BIT.crouch) && !(lastH2 & BIT.crouch) && (hold || st === 'ledge' || st === 'shield')) pending |= BIT.crouch;
  if (hold) {
    if ((h & BIT.upMod) && !(lastH2 & BIT.upMod)) pending |= BIT.up;
    if ((h & BIT.downMod) && !(lastH2 & BIT.downMod)) pending |= BIT.down;
    if (side && !lastSide) { pendingAim = x > 0 ? Math.PI / 2 : -Math.PI / 2; pending |= BIT.smash; }
  }
  lastH2 = h; lastSide = side;
  const F = { x: Math.round(x * 127) | 0, z: Math.round(-y * 127) | 0, held: h, press: pending, aim: isNaN(pendingAim) ? NO_AIM : Math.round(pendingAim * 1000) | 0, lock: 0 };
  pending = 0; pendingAim = NaN;
  return F;
}
export function captureInput() {
  if (S.d2) return capture2D();
  let ix = 0, iz = 0;
  if (keys.has('w') || keys.has('arrowup')) iz -= 1;
  if (keys.has('s') || keys.has('arrowdown')) iz += 1;
  if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
  if (keys.has('d') || keys.has('arrowright')) ix += 1;
  ix += stickV.x + PAD.lx; iz += stickV.y + PAD.ly;
  let il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; il = 1; }
  const s = Math.sin(S.camYaw), c = Math.cos(S.camYaw);
  let h = 0; for (const a of ACTS) if (liveHeld(a, il)) h |= BIT[a];
  // "| 0" turns -0 into 0: the network sends both as 0, and atan2(-0, z) and atan2(0, z) differ (-pi vs pi), which would desync
  const F = { x: Math.round((ix * c + iz * s) * 127) | 0, z: Math.round((-ix * s + iz * c) * 127) | 0, held: h, press: pending,
    aim: isNaN(pendingAim) ? NO_AIM : Math.round(pendingAim * 1000) | 0, lock: S.lockOn ? Math.max(1, S.lockT | 0) : 0 };   // lock: 0 off, else the target (targets.js lockCode)
  if (S.arena) { F.lock = 0; F.ay = S.aimYaw; F.ap = S.aimPitch; F.tp = S.aimPt; F.sx = Math.round(ix * 127) | 0; F.sz = Math.round(iz * 127) | 0; }   // arena: where the crosshair points (yaw, pitch, the world point); sx / sz: the stick itself, not turned by the camera (vehicles)
  pending = 0; pendingAim = NaN;
  return F;
}
// Feed a frame to the fighter: stick, held buttons, new presses into the buffer, aim, lock-on
export function applyInput(F) {
  if (S.d2) { IN.x = F.x / 127; IN.y = -F.z / 127; IN.z = 0; } else { IN.x = F.x / 127; IN.z = F.z / 127; IN.y = 0; }   // 2D: z carries the stick's up / down
  IN.mag = Math.min(1, Math.hypot(IN.x, IN.z));
  if (IN.mag > 0.01) IN.ang = Math.atan2(IN.x, IN.z);
  IN.held = F.held; FT.lock = !!F.lock; FT.lockT = F.lock | 0;
  if (F.ay !== undefined) { IN.ay = F.ay; IN.ap = F.ap; IN.tp = F.tp; }
  IN.sx = (F.sx || 0) / 127; IN.sz = (F.sz || 0) / 127;
  if (AIM.t > 0) AIM.t--;
  if (F.aim !== NO_AIM) { AIM.ang = F.aim / 1000; AIM.t = 8; }
  if (F.press) for (let i = 0; i < ACTS.length; i++) if (F.press & (1 << i)) {
    BUF[ACTS[i]] = 6;
    if ((ACTS[i] === 'shield' || S.arena && ACTS[i] === 'dodge') && !FT.grounded) FT.lc = LC_WINDOW;   // (arena: Shift)
  }
}
