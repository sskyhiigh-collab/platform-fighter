// Capture the Flag (online Teams variant, NET.gm 'ctf'; Dreamland 64 and Pokémon Stadium, whose forts hold the flag
// spots: ARENA.bases[team], from melee-maps.js flag()). Each team's flag stands in its fort. Touch the other team's flag
// to take it: it rides on your back, you move at CTF_SLOW and can't bring out your secondary (arena.js). Bring it to your
// own flag's spot while your flag is home to score. A carrier who is K.O.'d drops it where they last stood; touching
// your own dropped flag sends it home, and a dropped flag goes home by itself after CTF_RETURN frames.
// First team to CTF_CAPS captures wins (net/online.js).
// The state (CTF.caps, CTF.f) is plain numbers, part of the simulation: it rides in saved states and the host's
// snapshots (net/rollback.js saveState / loadState), so every machine shows the host's flags.
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { narrate } from '../core/audio.js';
import { NET } from '../net/net.js';
import { ACTIVE, FIGHTERS, LOCAL } from '../fighter/context.js';
import { FT } from '../fighter/state.js';
import { CHARS } from '../fighter/registry.js';
import { S } from '../state.js';
import { TEAM_COLORS, TEAM_NAMES, teamOf } from '../fighter/targets.js';
import { OUTLINED, outlineMaterials } from '../core/outline.js';
import { ARENA } from './map.js';

export const CTF_CAPS = 3, CTF_SLOW = 0.75, CTF_RETURN = 1800, CTF_MAPS = ['dreamland', 'stadium'];
const REACH = 1.6, REACH_Y = 2.5;
// f[team]: that team's flag. st 0 home, 1 carried (by: slot), 2 dropped (t: frames until it goes home); x y z: where it is
export const CTF = { on: false, caps: [0, 0], f: [] };
export const ctfHooks = { feed: null };   // (arena.js: a line in the kill feed)
const home = t => { const b = ARENA.bases[t]; return { st: 0, by: -1, x: b.x, y: b.y, z: b.z, t: 0 }; };
export const ctfCarrying = slot => CTF.on && CTF.f.some(f => f.st === 1 && f.by === slot);
const near = (p, q, r) => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < r * r && Math.abs(p.y - q.y) < REACH_Y;

export function ctfStart() {
  CTF.on = !!(NET.on && NET.gm === 'ctf' && NET.teams && ARENA.bases && ARENA.bases.length >= 2);
  CTF.caps = [0, 0]; CTF.f = CTF.on ? [home(0), home(1)] : [];
  seen = null;
  if (CTF.on) showModels(); else hideModels();
}
export function ctfStop() { CTF.on = false; CTF.f = []; hideModels(); }
export const ctfSave = () => CTF.on ? { c: CTF.caps.slice(), f: CTF.f.map(f => ({ ...f })) } : null;
export function ctfLoad(s) { if (!s || !CTF.on) return; CTF.caps = s.c.slice(); CTF.f = s.f.map(f => ({ ...f })); }

// Once a frame (arena.js arenaTick, the first fighter): a carrier who left or is out sends the flag home; dropped flags
// count down to going home
export function ctfWorld() {
  if (!CTF.on) return;
  for (let t = 0; t < 2; t++) {
    const f = CTF.f[t];
    if (f.st === 1) { const C = FIGHTERS.find(c => c.slot === f.by); if (!C || C.ft.dead) CTF.f[t] = home(t); }
    else if (f.st === 2 && --f.t <= 0) CTF.f[t] = home(t);
  }
}
// Each fighter, bound (arena.js arenaTick): pick up, carry, drop, return and capture
export function ctfFighter() {
  if (!CTF.on) return;
  const me = ACTIVE.slot, team = teamOf(me); if (team < 0) return;
  const out = FT.dying > 0 || FT.dead;
  for (let t = 0; t < 2; t++) {
    const f = CTF.f[t];
    if (f.st === 1) {
      if (f.by !== me) continue;
      if (out) { f.st = 2; f.by = -1; f.t = CTF_RETURN; continue; }   // dropped where I last stood
      if (FT.grounded) { f.x = FT.pos.x; f.y = FT.pos.y; f.z = FT.pos.z; }
      if (CTF.f[team].st === 0 && near(FT.pos, ARENA.bases[team], REACH + 0.4)) { CTF.caps[team]++; CTF.f[t] = home(t); }   // a capture
      continue;
    }
    if (out || !near(FT.pos, f, REACH)) continue;
    if (t === team) { if (f.st === 2) CTF.f[t] = home(t); }   // my team's dropped flag: home
    else if (!ctfCarrying(me)) { f.st = 1; f.by = me; f.t = 0; }   // theirs: on my back
  }
}

// ---------- The flag (an original model built here): a steel pole with a gold knob, a waving cloth in the team's
// colour with a white band; a stand in the team's colour marks each flag spot. Both flags are outlined in their team's
// colour through walls (core/outline.js), like the fighters. ----------
const poleMat = new THREE.MeshLambertMaterial({ color: 0xc9ccd6 }), knobMat = new THREE.MeshLambertMaterial({ color: 0xffcf3a, emissive: 0x3a2a00 });
const CW = 0.95, CH = 0.62;
let models = null;
function makeFlag(t) {
  const g = new THREE.Group(), col = new THREE.Color(TEAM_COLORS[t]);
  const pole = new THREE.Mesh(new THREE.CylinderBufferGeometry(0.035, 0.04, 2, 8), poleMat); pole.position.y = 1; g.add(pole);
  const knob = new THREE.Mesh(new THREE.SphereBufferGeometry(0.075, 10, 8), knobMat); knob.position.y = 2.04; g.add(knob);
  const geo = new THREE.PlaneBufferGeometry(CW, CH, 12, 4); geo.translate(CW / 2 + 0.03, 1.62, 0);
  const cols = [], p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) - 1.62, band = Math.abs(y) < CH * 0.12; cols.push(...(band ? [1, 1, 1] : [col.r, col.g, col.b])); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const cloth = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: col.clone().multiplyScalar(0.25) }));
  cloth.userData.x0 = Float32Array.from({ length: p.count }, (_, i) => p.getX(i));
  g.add(cloth); g.userData.cloth = cloth;
  const stand = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderBufferGeometry(REACH + 0.3, REACH + 0.4, 0.08, 32), new THREE.MeshLambertMaterial({ color: 0x30343c }));
  disc.position.y = 0.04; stand.add(disc);
  const ring = new THREE.Mesh(new THREE.RingBufferGeometry(REACH, REACH + 0.25, 40), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.09; stand.add(ring);
  const o = outlineMaterials(); o.skin.color.copy(col); o.skin.visible = true;
  const rec = { model: g, outline: o.skin, outlineR: o.rigid };
  return { g, stand, rec };
}
function showModels() {
  if (!models) models = [makeFlag(0), makeFlag(1)];
  models.forEach((m, t) => { scene.add(m.g, m.stand); const b = ARENA.bases[t]; m.stand.position.set(b.x, b.y, b.z); OUTLINED.add(m.rec); });
}
function hideModels() { if (models) for (const m of models) { scene.remove(m.g, m.stand); OUTLINED.delete(m.rec); } }

// ---------- Drawing, and the feed lines (from what changed since the last frame drawn, so a client sees the host's) ----------
let seen = null;
const nameOf = s => { const C = FIGHTERS.find(c => c.slot === s); return !C ? 'P' + (s + 1) : C === LOCAL ? 'You' : C.label || 'P' + (s + 1); };
function feed(text, t) { if (ctfHooks.feed) ctfHooks.feed(text, TEAM_COLORS[t]); }
export function ctfFrame(now) {
  if (!CTF.on || !models) return;
  const tm = now / 1000;
  for (let t = 0; t < 2; t++) {
    const f = CTF.f[t], m = models[t], g = m.g;
    const C = f.st === 1 ? FIGHTERS.find(c => c.slot === f.by) : null;
    if (C) {   // on the carrier's back, the cloth trailing behind them
      const id = C === ACTIVE ? S.charId : C.charId, k = (CHARS[id] && CHARS[id].height || 1.72) / 1.72, yaw = C.ft.yaw || 0, p = C.rpos || C.pos;
      g.position.set(p.x - Math.sin(yaw) * 0.3 * k, p.y + 0.35 * k, p.z - Math.cos(yaw) * 0.3 * k);
      g.rotation.set(0, yaw + Math.PI / 2, -0.12); g.scale.setScalar(0.8 * k);
    } else { g.position.set(f.x, f.y, f.z); g.rotation.set(0, tm * 0.6 + t * Math.PI, 0); g.scale.setScalar(1); }
    g.visible = !(C && C.ft.dead);
    const cl = g.userData.cloth, p = cl.geometry.attributes.position, x0 = cl.userData.x0, sp = C ? 11 : 6;
    for (let i = 0; i < p.count; i++) { const x = x0[i]; p.setZ(i, Math.sin(x * 6 - tm * sp + t) * 0.07 * x); }
    p.needsUpdate = true;
  }
  // what happened since the last frame drawn
  const now2 = { c: CTF.caps.slice(), f: CTF.f.map(f => ({ st: f.st, by: f.by })) };
  if (seen) for (let t = 0; t < 2; t++) {
    const a = seen.f[t], b = now2.f[t], F = TEAM_NAMES[t];
    if (now2.c[1 - t] > seen.c[1 - t] && a.st === 1) { feed(`${nameOf(a.by)} captured the ${F} flag! (${TEAM_NAMES[1 - t]} ${now2.c[1 - t]} / ${CTF_CAPS})`, 1 - t); narrate(t ? 'red team' : 'blue team'); }
    else if (b.st === 1 && (a.st !== 1 || a.by !== b.by)) feed(`${nameOf(b.by)} took the ${F} flag`, t);
    else if (b.st === 2 && a.st === 1) feed(`The ${F} flag was dropped`, t);
    else if (b.st === 0 && a.st !== 0) feed(`The ${F} flag returned`, t);
  }
  seen = now2;
}
