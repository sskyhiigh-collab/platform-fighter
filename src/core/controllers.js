// Controllers: Gamepad API pads and the WebUSB GameCube adapter
import { S } from '../state.js';
import { initAudio } from './audio.js';
import { fPress, pressAim } from './input.js';
import { FT } from '../fighter/state.js';
import { lockCycle, lockLastHit, lockOff } from '../fighter/targets.js';
import { CHAR_IDS, setCharacter } from '../fighter/registry.js';

// ======================= Controllers =======================
// Browsers reach XInput, DirectInput and SDL-style pads through the Gamepad API: 'standard' pads (Xbox / PlayStation / Switch Pro)
// get the full layout, other DirectInput pads a common generic one. A GameCube adapter in its native (Wii U / Switch) mode is read
// directly over WebUSB, like Dolphin does: it needs the WinUSB driver (installed with Zadig) and a Chromium browser.
// The layout is built around a GameCube controller (other pads map onto it: A/B, X/Y, RB = Z, LT = L, RT = R, right stick = C-stick):
//   Stick: move. A: attack. B: special. X / Y: jump. R: shield / air dodge / roll. Z + X: grab (X with Z held, or Z
//   pressed while X is held on the ground; X then X + Z is a jump-cancelled grab).
//   Z is "up" and L is "down" (a light press; a hard press also crouches / fast-falls): held with A, A + B or B they
//   give the up / down tilt, smash or special (in the air: Z + A up air, L + A down air, B with L a down special
//   without fast-falling). A + B: a smash on the ground (forward, aimed with the stick, unless Z or L is held).
//   A in the air is a neutral air. C-stick: on the ground left / right turn the camera; in the air a flick is an aerial
//   (up: up air, down: down air, right: forward air, left: back air). Holding a grab, either stick throws: control
//   stick up / down = up / down throw, C-stick up / down = forward / back throw.
//   D-pad: lock-on (left / right: next target, the closest first; up: whoever you last hit; down: off). Back: switch fighter.
// A and B each wait up to 2 frames for the other, so pressing them together reads as A + B.
export function bindAim(a) { AIM = a; }
export const PAD = { lx: 0, ly: 0, held: {}, prev: {}, rsOn: false, rsT: 0, names: '' };
export let AIM = { ang: 0, t: 0 };                 // sim state: a direction an attack was aimed with the right stick / C-stick (set by applyInput)
const GCA = { dev: null, s: null, c: null, ok: !!navigator.usb };
const TRIG = {};   // pad index + axis -> seen at rest (near -1): the axis is a -1..1 analog trigger
function trig(gp, i) {
  const v = gp.axes[i]; if (v === undefined) return 0;
  const k = gp.index + ':' + i; if (v < -0.8) TRIG[k] = true;
  return TRIG[k] ? Math.max(0, Math.min(1, (v + 1) / 2)) : 0;
}
const dz = (v, d = 0.2) => Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d);
function readGamepads() {
  // L, R: 0-1 analog; lHard: L pressed all the way (digital)
  const o = { a: 0, b: 0, jump: 0, grab: 0, L: 0, lHard: 0, R: 0, back: 0, dU: 0, dD: 0, dL: 0, dR: 0, lx: 0, ly: 0, rx: 0, ry: 0, gc: false }, names = [];
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of pads) {
    if (!gp || !gp.connected) continue;
    names.push(gp.id.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 32));
    const B = i => gp.buttons[i] ? (gp.buttons[i].pressed || gp.buttons[i].value > 0.5 ? 1 : 0) : 0, V = i => gp.buttons[i] ? gp.buttons[i].value : 0, A = i => gp.axes[i] || 0;
    if (gp.mapping === 'standard') {
      o.a |= B(0); o.b |= B(1); o.jump |= B(2) | B(3); o.grab |= B(5); o.L = Math.max(o.L, V(6)); o.lHard |= B(4) | (V(6) > 0.9 ? 1 : 0); o.R = Math.max(o.R, V(7));
      o.back |= B(8); o.dU |= B(12); o.dD |= B(13); o.dL |= B(14); o.dR |= B(15);
      o.lx += A(0); o.ly += A(1); o.rx += A(2); o.ry += A(3);
    } else if (/mayflash|0079.{0,16}1846/i.test(gp.id)) {   // Mayflash GameCube adapter in PC mode: R is button 5, Z button 7, the C-stick's axes are 5 (x) and 2 (y)
      o.a |= B(1); o.b |= B(2); o.jump |= B(0) | B(3); o.grab |= B(7); o.lHard |= B(4); o.L = Math.max(o.L, B(4), trig(gp, 3)); o.R = Math.max(o.R, B(5), trig(gp, 4));
      o.lx += A(0); o.ly += A(1); o.rx += A(5); o.ry += A(2);
      const h = gp.axes.length > 9 ? A(9) : 9;
      if (h < 1.1) { const k = Math.round((h + 1) / (2 / 7)) % 8; o.dU |= k === 0 || k === 1 || k === 7; o.dR |= k >= 1 && k <= 3; o.dD |= k >= 3 && k <= 5; o.dL |= k >= 5 && k <= 7; }
      o.dU |= B(12); o.dD |= B(13); o.dL |= B(14); o.dR |= B(15);
    } else {                                // generic DirectInput layout (X A B Y LB RB LT RT Back Start L3 R3, hat on axis 9)
      o.a |= B(1); o.b |= B(2); o.jump |= B(0) | B(3); o.grab |= B(5); o.lHard |= B(4) | B(6); o.L = Math.max(o.L, B(6)); o.R = Math.max(o.R, B(7));
      if (gp.axes.length > 5) { o.L = Math.max(o.L, trig(gp, 3)); o.R = Math.max(o.R, trig(gp, 4)); }   // PC-mode adapters: analog L / R on axes 3 / 4
      o.back |= B(8);
      o.lx += A(0); o.ly += A(1); o.rx += A(2); o.ry += gp.axes.length > 5 ? A(5) : A(3);
      const h = gp.axes.length > 9 ? A(9) : 9;
      if (h < 1.1) { const k = Math.round((h + 1) / (2 / 7)) % 8; o.dU |= k === 0 || k === 1 || k === 7; o.dR |= k >= 1 && k <= 3; o.dD |= k >= 3 && k <= 5; o.dL |= k >= 5 && k <= 7; }
    }
  }
  const g = GCA.s;
  if (g) {                                  // GameCube: sticks are 0-255 around a centre measured when the controller is first seen
    const c = GCA.c, n = (v, cv) => Math.max(-1, Math.min(1, (v - cv) / 72)), t = (v, cv) => Math.max(0, Math.min(1, (v - cv) / 140));
    o.a |= g.a; o.b |= g.b; o.jump |= g.x | g.y; o.grab |= g.z;
    o.L = Math.max(o.L, t(g.l, c.l), g.lD); o.lHard |= g.lD; o.R = Math.max(o.R, t(g.r, c.r), g.rD);
    o.dU |= g.dU; o.dD |= g.dD; o.dL |= g.dL; o.dR |= g.dR;
    o.lx += n(g.sx, c.sx); o.ly -= n(g.sy, c.sy); o.rx += n(g.cx, c.cx); o.ry -= n(g.cy, c.cy); o.gc = true;
    names.push('GameCube adapter');
  }
  PAD.names = names.join(', ');
  return o;
}
// Runs every fighter tick: turns pad buttons into the same presses and held buttons the keyboard makes
export function pollPads() {
  const o = readGamepads();
  if (S.d2) { pad2D(o); return; }
  const press = (k, on, fn) => { if (on && !PAD.prev[k]) fn(); PAD.prev[k] = on; };
  let lx = dz(o.lx), ly = dz(o.ly); const lm = Math.hypot(lx, ly); if (lm > 1) { lx /= lm; ly /= lm; }
  PAD.lx = lx; PAD.ly = ly;
  const rx = dz(o.rx, 0.25), ry = dz(o.ry, 0.25), gnd = FT.grounded;
  const up = !!o.grab, lLight = o.L > 0.25, lHard = !!o.lHard || o.L > 0.9, both = !!(o.a && o.b), R = o.R > 0.3;
  if (PAD.atkT > 0) PAD.atkT--;
  // Z is "up" and L is "down": held, they turn A, A + B, B and the C-stick into their up / down versions
  PAD.held = { atk: !!o.a, spec: !!o.b, jump: !!o.jump, shield: R, crouch: lHard, upMod: up, downMod: lLight || lHard,
    smash: both && gnd, usmash: both && gnd, pad: PAD.atkT > 0 };
  // A and B: each waits up to 2 frames for the other; together on the ground they're a smash (Z: up smash, L: down
  // smash, else forward, aimed with the stick). Z + X is grab: X with Z held (no jump), or Z while X is held on the
  // ground (X starts the jump-squat, so X then X + Z is a jump-cancelled grab).
  const ab = PAD.ab || (PAD.ab = { a: 0, b: 0 });
  const aNew = o.a && !PAD.prev.a, bNew = o.b && !PAD.prev.b, rNew = R && !PAD.prev.shield, jNew = o.jump && !PAD.prev.jump, zNew = up && !PAD.prev.z;
  PAD.prev.a = o.a; PAD.prev.b = o.b; PAD.prev.shield = R; PAD.prev.jump = o.jump; PAD.prev.z = up;
  if (aNew) ab.a = 3;
  if (bNew) ab.b = 3;
  if (rNew) fPress('shield');
  if (jNew && up && gnd) fPress('grab');
  else if (jNew) fPress('jump');
  else if (zNew && o.jump && gnd) fPress('grab');
  if (ab.a && ab.b) {
    ab.a = ab.b = 0;
    if (!gnd) { fPress('atk'); PAD.atkT = 8; PAD.held.pad = true; }
    else if (up) fPress('usmash');
    else if (lLight || lHard) fPress('dsmash');
    else { if (lm > 0.3) { const sn = Math.sin(S.camYaw), cs = Math.cos(S.camYaw); pressAim(Math.atan2(lx * cs + ly * sn, -lx * sn + ly * cs)); } fPress('smash'); }
  } else {
    if (ab.a && --ab.a === 0) { fPress('atk'); PAD.atkT = 8; PAD.held.pad = true; }
    if (ab.b && --ab.b === 0) fPress('spec');
  }
  press('crouch', lHard, () => fPress('crouch'));
  press('dL', o.dL, () => lockCycle(-1));
  press('dR', o.dR, () => lockCycle(1));
  press('dU', o.dU, () => lockLastHit());
  press('dD', o.dD, () => lockOff());
  press('back', o.back, () => setCharacter(CHAR_IDS[(CHAR_IDS.indexOf(S.charId) + 1) % CHAR_IDS.length]));
  // Holding a grab: a flick of either stick throws. Control stick up / down: up / down throw; C-stick up / down:
  // forward / back throw (an aim along / against the facing with a smash press; see the 'hold' state)
  const holding = FT.state === 'hold';
  if (lm < 0.3) PAD.lsOn = false;
  else if (!PAD.lsOn && lm > 0.7) { PAD.lsOn = true; if (holding && Math.abs(ly) > Math.abs(lx)) fPress(ly < 0 ? 'up' : 'down'); }
  // C-stick: on the ground left / right turn the camera; in the air a flick is an aerial (up: up air, down: down air,
  // right: forward air, left: back air; see tryAerial: smash = fair, grab = bair)
  if (gnd && !holding && !S.lockOn && Math.abs(rx) > 0.1) S.camYaw -= rx * 0.05;
  const rm = Math.hypot(rx, ry);
  if (rm < 0.3) PAD.rsOn = false;
  else if (!PAD.rsOn && rm > 0.7) {
    PAD.rsOn = true;
    const vert = Math.abs(ry) >= Math.abs(rx);
    if (holding) { if (vert) { pressAim(ry < 0 ? FT.yaw : FT.yaw + Math.PI); fPress('smash'); } }
    else if (!gnd) fPress(vert ? (ry < 0 ? 'up' : 'down') : rx > 0 ? 'smash' : 'grab');
  }
}
// 2D mode, Smash's GameCube layout: stick move (up / down are real directions: tilts, specials, crouch, fast fall,
// drop through; a quick flick up jumps), A attack (with a flick: a smash attack), B special, X / Y jump, L / R shield
// (A while shielding: grab), Z grab (in the air: an aerial), C-stick: smash attacks on the ground, aerials in the air,
// throws while holding. A smash flick is the stick going from the centre past 0.8 within 3 frames, with A pressed within
// 3 frames of it (Melee's window); a slower push is a tilt.
function pad2D(o) {
  const press = (k, on, fn) => { if (on && !PAD.prev[k]) fn(); PAD.prev[k] = on; };
  let lx = dz(o.lx), ly = dz(o.ly); const lm = Math.hypot(lx, ly); if (lm > 1) { lx /= lm; ly /= lm; }
  PAD.lx = lx; PAD.ly = ly;
  const rx = dz(o.rx, 0.25), ry = dz(o.ry, 0.25), rm = Math.hypot(rx, ry), gnd = FT.grounded;
  const holding = FT.state === 'hold' || FT.state === 'carry', sh = o.R > 0.3 || o.L > 0.3 || !!o.lHard;
  PAD.held = { atk: !!o.a, spec: !!o.b, jump: !!o.jump, shield: sh, smash: !!o.a || rm > 0.6, usmash: !!o.a || rm > 0.6 };   // a held A or C-stick charges a smash
  const k = PAD.k2 || (PAD.k2 = { cx: 0, cy: 0, fx: 99, fy: 99, ox: false, oy: false }), ax = Math.abs(lx), ay = Math.abs(ly);
  k.fx++; k.fy++;
  if (ax > 0.8) { if (!k.ox && k.cx <= 3) k.fx = 0; k.ox = true; } else k.ox = false;
  if (ay > 0.8) {
    if (!k.oy && k.cy <= 3) { k.fy = 0; if (ly < 0 && !holding && FT.state !== 'ledge') fPress('jump'); }   // tap jump
    k.oy = true;
  } else k.oy = false;
  k.cx = ax < 0.3 ? 0 : k.cx + 1; k.cy = ay < 0.3 ? 0 : k.cy + 1;
  press('a', !!o.a, () => {
    if (holding || !gnd) fPress('atk');
    else if (sh) fPress('grab');                                        // shield + A: grab
    else if (k.fy <= 3 && ly < -0.8) fPress('usmash');                  // out of the tap jump's squat (stateMachine.js)
    else if (k.fy <= 3 && ly > 0.8) fPress('dsmash');
    else if (k.fx <= 3 && ax > 0.8) { pressAim(lx > 0 ? Math.PI / 2 : -Math.PI / 2); fPress('smash'); }
    else fPress('atk');
  });
  press('b', !!o.b, () => fPress('spec'));
  press('jump', !!o.jump, () => fPress('jump'));
  press('shield', sh, () => fPress('shield'));
  press('z', !!o.grab, () => fPress('grab'));
  press('back', o.back, () => setCharacter(CHAR_IDS[(CHAR_IDS.indexOf(S.charId) + 1) % CHAR_IDS.length]));
  if (rm < 0.3) PAD.rsOn = false;
  else if (!PAD.rsOn && rm > 0.7) {
    PAD.rsOn = true;
    const vert = Math.abs(ry) >= Math.abs(rx), side = rx > 0 ? Math.PI / 2 : -Math.PI / 2;
    if (holding) { if (vert) fPress(ry < 0 ? 'up' : 'down'); else { pressAim(side); fPress('smash'); } }
    else if (gnd) { if (vert) fPress(ry < 0 ? 'usmash' : 'dsmash'); else { pressAim(side); fPress('smash'); } }
    else if (vert) fPress(ry < 0 ? 'up' : 'down');
    else { pressAim(side); fPress('atk'); }                              // forward or back air, by the facing
  }
}
// GameCube adapter (VID 057E, PID 0337) in native mode: send 0x13 to start reports, then read 37-byte packets
// (0x21, then 9 bytes per port: status, buttons 1, buttons 2, stick X, stick Y, C X, C Y, L, R)
async function gcConnect(ask) {
  if (!navigator.usb || GCA.dev) return;
  try {
    let dev = (await navigator.usb.getDevices()).find(d => d.vendorId === 0x057e && d.productId === 0x0337);
    if (!dev && ask) dev = await navigator.usb.requestDevice({ filters: [{ vendorId: 0x057e, productId: 0x0337 }] });
    if (!dev) return;
    await dev.open();
    if (dev.configuration === null) await dev.selectConfiguration(1);
    await dev.claimInterface(0);
    const eps = dev.configuration.interfaces[0].alternate.endpoints;
    const inEp = (eps.find(e => e.direction === 'in') || { endpointNumber: 1 }).endpointNumber, outEp = (eps.find(e => e.direction === 'out') || { endpointNumber: 2 }).endpointNumber;
    await dev.transferOut(outEp, new Uint8Array([0x13]));
    GCA.dev = dev; GCA.c = null; padUi();
    GCA.n = 0; GCA.bad = 0; GCA.last = '';
    while (GCA.dev) {
      const r = await dev.transferIn(inEp, 37);
      if (r.status === 'stall') { await dev.clearHalt('in', inEp); continue; }
      const d = r.data, len = d ? d.byteLength : 0;
      if (len >= 37 && d.getUint8(0) === 0x21) { GCA.n++; gcParse(d); }
      else {   // not an input report: count it (and re-send the start command now and then) for the readout
        GCA.bad++; GCA.last = len ? Array.from(new Uint8Array(d.buffer, d.byteOffset, Math.min(len, 6)), b => b.toString(16).padStart(2, '0')).join(' ') + ' (' + len + ' bytes)' : 'empty';
        if (GCA.bad % 50 === 1) await dev.transferOut(outEp, new Uint8Array([0x13]));
      }
    }
  } catch (e) {
    GCA.dev = null; GCA.s = null;
    // an embedded page (the shared Artifact) isn't allowed USB at all: say so plainly and stop offering the button
    if (/permissions policy|disallowed/i.test(e.message)) { GCA.ok = false; GCA.err = 'direct adapter mode only works in the local version of the game. Here, run the adapter through an XInput driver (e.g. Delfinovin) or switch a third-party adapter to PC mode, and it shows up as a normal controller.'; }
    else GCA.err = /Access denied|Unable to claim|SecurityError|NotFound|No device selected/i.test(e.message + e.name) ? e.message : 'adapter error: ' + e.message;
    padUi();
  }
}
function gcParse(d) {
  for (let p = 0; p < 4; p++) {
    const o = 1 + p * 9, st = d.getUint8(o);
    if (!((st >> 4) & 3)) continue;           // nothing plugged into this port
    const b1 = d.getUint8(o + 1), b2 = d.getUint8(o + 2), U = i => d.getUint8(o + i);
    const s = { a: b1 & 1, b: (b1 >> 1) & 1, x: (b1 >> 2) & 1, y: (b1 >> 3) & 1, dL: (b1 >> 4) & 1, dR: (b1 >> 5) & 1, dD: (b1 >> 6) & 1, dU: (b1 >> 7) & 1,
      start: b2 & 1, z: (b2 >> 1) & 1, rD: (b2 >> 2) & 1, lD: (b2 >> 3) & 1, sx: U(3), sy: U(4), cx: U(5), cy: U(6), l: U(7), r: U(8) };
    if (!GCA.c || GCA.c.port !== p) GCA.c = { port: p, sx: s.sx, sy: s.sy, cx: s.cx, cy: s.cy, l: s.l, r: s.r };
    GCA.s = s; return;
  }
  GCA.s = null;
}
const padInfo = document.getElementById('padInfo'), gcBtn = document.getElementById('gcBtn');
function padUi() {
  readGamepads();
  const t = PAD.names ? 'Controller: ' + PAD.names : 'No controller detected.';
  padInfo.textContent = t + (GCA.err ? ' GameCube adapter: ' + GCA.err : '') + gcReadout();
  gcBtn.hidden = !GCA.ok; gcBtn.setAttribute('aria-pressed', String(!!GCA.dev)); gcBtn.textContent = GCA.dev ? 'GC adapter on' : 'GameCube adapter';
}
// While the adapter is connected the menu shows what it's receiving, so a silent adapter can be told apart from a
// silent controller: reports in, the port in use, the stick and the buttons held
function gcReadout() {
  if (!GCA.dev) {   // a pad through the Gamepad API: its raw buttons and axes, for mapping new pads
    const gp = (navigator.getGamepads ? [...navigator.getGamepads()] : []).find(g => g && g.connected);
    if (!gp) return '';
    const btn = gp.buttons.map((b, i) => b.pressed || b.value > 0.1 ? i + (b.value > 0 && b.value < 1 ? '(' + b.value.toFixed(2) + ')' : '') : null).filter(x => x !== null).join(' ') || 'none';
    return ` [${gp.mapping || 'no mapping'}] buttons: ${btn}  axes: ${gp.axes.map((v, i) => i + ':' + v.toFixed(2)).join(' ')}`;
  }
  const s = GCA.s, c = GCA.c;
  let r = ` Adapter: ${GCA.n || 0} reports`;
  if (GCA.bad) r += `, ${GCA.bad} other packets (last: ${GCA.last})`;
  if (!s) return r + (GCA.n ? ', but no controller in any port.' : '.');
  const btn = ['a', 'b', 'x', 'y', 'z', 'start', 'lD', 'rD', 'dU', 'dD', 'dL', 'dR'].filter(k => s[k]).join(' ') || 'none';
  return r + `, port ${c.port + 1}: stick ${s.sx - c.sx}, ${s.sy - c.sy}  C ${s.cx - c.cx}, ${s.cy - c.cy}  L ${s.l} R ${s.r}  buttons: ${btn}.`;
}
setInterval(() => { if (!document.getElementById('overlay').hidden && (GCA.dev || PAD.names)) padUi(); }, 200);
addEventListener('gamepadconnected', padUi); addEventListener('gamepaddisconnected', padUi);
gcBtn.addEventListener('click', () => { initAudio(); gcConnect(true); });
if (navigator.usb) { navigator.usb.addEventListener('connect', () => gcConnect(false)); gcConnect(false); }
setTimeout(padUi, 0);
