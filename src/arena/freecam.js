// The Test Range's camera modes (N, that map only; a key nothing else is bound to). Each press steps:
//   0 playing as usual -> 1 orbit: the camera turns freely round the fighter (mouse; wheel zooms), its centre stays on
//   them -> 2 free-cam: fly anywhere (mouse looks; WASD, Space up, C / Ctrl down, Shift faster), the fighter left
//   standing -> 0 back to playing. In 1 and 2 the keys and mouse don't reach the fighter (the capture listeners below
//   run before input.js's), so it stands idle. main.js calls freecamFrame after the arena camera.
// (H stays the hitboxes key here too.)
import * as THREE from 'three';
import { S } from '../state.js';
import { FT, say } from '../fighter/state.js';
import { keys } from '../core/input.js';
import { ARENA } from './map.js';

const C = { mode: 0, yaw: 0, pitch: 0.3, dist: 6, pos: new THREE.Vector3(), held: new Set() };
const on = () => S.arena && S.playing && ARENA.id === 'testrange';
const NAMES = ['Camera: following you', 'Camera: orbit (mouse turns, wheel zooms)', 'Camera: free-cam (WASD, Space / C, Shift)'];

function step(camera) {
  C.mode = (C.mode + 1) % 3; keys.clear(); C.held.clear();
  if (C.mode === 1) {   // start the orbit where the camera is now
    const t = target(); const d = camera.position.clone().sub(t);
    C.dist = Math.max(1.5, Math.min(40, d.length())); C.yaw = Math.atan2(d.x, d.z); C.pitch = Math.asin(Math.max(-1, Math.min(1, d.y / C.dist)));
  }
  if (C.mode === 2) C.pos.copy(camera.position);
  say(NAMES[C.mode]);
}
const _t = new THREE.Vector3();
const target = () => _t.copy(FT.rp || FT.pos).setY((FT.rp || FT.pos).y + 1.1);

let cam = null;
addEventListener('keydown', e => {
  if (!on()) { C.mode = 0; return; }
  const k = e.key.toLowerCase();
  if (k === 'n') { e.stopImmediatePropagation(); e.preventDefault(); if (!e.repeat && cam) step(cam); return; }
  if (C.mode && k !== 'escape' && k !== 'h') {   // (H, the hitboxes, still works)
    e.stopImmediatePropagation(); e.preventDefault(); C.held.add(k === 'control' ? 'c' : k);
  }
}, true);
addEventListener('keyup', e => { if (C.mode && on()) { e.stopImmediatePropagation(); const k = e.key.toLowerCase(); C.held.delete(k === 'control' ? 'c' : k); } }, true);
addEventListener('mousemove', e => {
  if (!C.mode || !on()) return; e.stopImmediatePropagation();
  C.yaw -= e.movementX * 0.0025; C.pitch = Math.max(-1.45, Math.min(1.45, C.pitch + e.movementY * 0.0025 * (C.mode === 1 ? 1 : -1)));
}, true);
for (const t of ['mousedown', 'mouseup']) addEventListener(t, e => { if (C.mode && on()) e.stopImmediatePropagation(); }, true);
addEventListener('wheel', e => { if (C.mode !== 1 || !on()) return; e.stopImmediatePropagation(); e.preventDefault(); C.dist = Math.max(1.5, Math.min(40, C.dist * (e.deltaY > 0 ? 1.12 : 0.89))); }, { capture: true, passive: false });

const _f = new THREE.Vector3(), _r = new THREE.Vector3();
export function freecamFrame(dt, camera) {
  cam = camera;
  if (!on()) { C.mode = 0; return; }
  if (C.mode === 1) {
    const t = target(), cp = Math.cos(C.pitch);
    camera.position.set(t.x + Math.sin(C.yaw) * cp * C.dist, t.y + Math.sin(C.pitch) * C.dist, t.z + Math.cos(C.yaw) * cp * C.dist);
    camera.lookAt(t);
  } else if (C.mode === 2) {
    const cp = Math.cos(C.pitch);
    _f.set(-Math.sin(C.yaw) * cp, Math.sin(C.pitch), -Math.cos(C.yaw) * cp);   // looking along -(the orbit offset)
    _r.set(Math.cos(C.yaw), 0, -Math.sin(C.yaw));
    const sp = (C.held.has('shift') ? 40 : 12) * dt, h = C.held;
    if (h.has('w')) C.pos.addScaledVector(_f, sp); if (h.has('s')) C.pos.addScaledVector(_f, -sp);
    if (h.has('d')) C.pos.addScaledVector(_r, sp); if (h.has('a')) C.pos.addScaledVector(_r, -sp);
    if (h.has(' ')) C.pos.y += sp; if (h.has('c')) C.pos.y -= sp;
    camera.position.copy(C.pos); camera.lookAt(_t.copy(C.pos).add(_f));
  }
}
