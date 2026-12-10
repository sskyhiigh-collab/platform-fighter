// Pose viewer: index.html?viewer. Arena Training with no bots, the fighter standing still, and an orbit camera (drag to
// turn, wheel to zoom, right-drag to pan) so poses can be looked at from every side. The panel picks the fighter, the
// weapon (the gun holds and their stances, arena.js GUNS[].hold; or a pickup, world.js WEAPONS), the aim's pitch, and a clip to show on the whole
// body at a frame (clips.js animTick reads S.view), or plays it. Keys and mouse never reach the game here.
import * as THREE from 'three';
import { S } from './state.js';
import { FT } from './fighter/state.js';
import { CHARS, setCharacter } from './fighter/registry.js';
import { WEAPONS } from './arena/world.js';

const V = { clip: '', t: 0, play: false, rate: 1, yaw: 0.6, pitch: 0.15, dist: 3.2, pan: new THREE.Vector3(), wpn: 0, pick: null, aim: 0 };
let panel, clipSel, frameIn, frameOut, lastG = null;

export function viewerInit() {
  S.view = V;
  panel = document.createElement('div');
  panel.id = 'viewer';
  panel.style.cssText = 'position:fixed;top:8px;left:8px;z-index:50;background:rgba(10,14,22,.88);color:#dde;font:12px system-ui,sans-serif;padding:10px;border-radius:8px;width:250px;display:grid;gap:6px';
  const ids = Object.keys(CHARS);
  panel.innerHTML = `<b>Pose viewer</b>
    <label>Fighter <select id="vF">${ids.map(i => `<option value="${i}"${i === S.charId ? ' selected' : ''}>${CHARS[i].name}</option>`).join('')}</select></label>
    <label>Weapon <select id="vW"><option value="0">Melee</option><option value="1">Weapon out</option>${Object.keys(WEAPONS).map(k => `<option value="p:${k}">Pickup: ${WEAPONS[k].name}</option>`).join('')}</select></label>
    <label>Aim pitch <input id="vA" type="range" min="-0.6" max="0.6" step="0.01" value="0" style="width:100%"></label>
    <label>Clip <select id="vC" style="width:100%"><option value="">(game pose: idle / weapon hold)</option></select></label>
    <label>Frame <span id="vFo">0</span> <input id="vT" type="range" min="0" max="0" step="1" value="0" style="width:100%"></label>
    <div><label><input id="vP" type="checkbox"> Play</label> <label>speed <input id="vR" type="number" value="1" step="0.25" min="0.05" style="width:52px"></label></div>
    <div>View: <button data-v="0">Front</button> <button data-v="1.571">Side</button> <button data-v="3.1416">Back</button> <button data-v="-1.571">Other side</button> <button data-v="top">Top</button></div>
    <small>Drag: orbit · right-drag: pan · wheel: zoom</small>`;
  document.body.append(panel);
  const $ = id => panel.querySelector('#' + id);
  clipSel = $('vC'); frameIn = $('vT'); frameOut = $('vFo');
  $('vF').onchange = e => { setCharacter(e.target.value); V.clip = ''; clipSel.value = ''; };
  // a pickup (world.js WEAPONS): held as in a match, its hold pose and model (world.js renderPick)
  $('vW').onchange = e => { const v = e.target.value; V.pick = v.startsWith('p:') ? v.slice(2) : null; V.wpn = V.pick ? 2 : +v; };
  $('vA').oninput = e => { V.aim = +e.target.value; };
  clipSel.onchange = () => { V.clip = clipSel.value; V.t = 0; syncFrame(); };
  frameIn.oninput = () => { V.t = +frameIn.value; frameOut.textContent = V.t; };
  $('vP').onchange = e => { V.play = e.target.checked; };
  $('vR').oninput = e => { V.rate = Math.max(0.05, +e.target.value || 1); };
  for (const b of panel.querySelectorAll('[data-v]')) b.onclick = () => { if (b.dataset.v === 'top') V.pitch = 1.45; else { V.yaw = +b.dataset.v; V.pitch = 0.15; } };
  // keep keys and the mouse from the game (input.js listens on the window and the canvas, after this)
  const mine = e => panel.contains(e.target);
  for (const t of ['keydown', 'keyup']) addEventListener(t, e => { if (!mine(e)) e.stopImmediatePropagation(); }, true);
  panel.addEventListener('keydown', e => e.stopPropagation()); panel.addEventListener('keyup', e => e.stopPropagation());
  let drag = 0, px = 0, py = 0;
  addEventListener('mousedown', e => { if (mine(e)) return; e.stopImmediatePropagation(); e.preventDefault(); drag = e.button === 2 ? 2 : 1; px = e.clientX; py = e.clientY; }, true);
  addEventListener('mouseup', e => { drag = 0; if (!mine(e)) e.stopImmediatePropagation(); }, true);
  addEventListener('contextmenu', e => { if (!mine(e)) e.preventDefault(); }, true);
  addEventListener('mousemove', e => {
    if (mine(e)) return; e.stopImmediatePropagation();
    const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY;
    if (drag === 1) { V.yaw -= dx * 0.008; V.pitch = Math.max(-1.2, Math.min(1.5, V.pitch + dy * 0.008)); }
    else if (drag === 2) { const k = V.dist * 0.0015; V.pan.x -= dx * k * Math.cos(V.yaw); V.pan.z += dx * k * Math.sin(V.yaw); V.pan.y += dy * k; }
  }, true);
  addEventListener('wheel', e => { if (mine(e)) return; e.stopImmediatePropagation(); e.preventDefault(); V.dist = Math.max(0.6, Math.min(12, V.dist * (e.deltaY > 0 ? 1.1 : 0.9))); }, { capture: true, passive: false });
}
function syncFrame() {
  const G = S.GLB, C = V.clip && G.clips && G.clips[V.clip], n = C ? Math.max(1, Math.round(C.duration * 60)) : 1;
  frameIn.max = String(n - 1); frameIn.value = String(Math.min(V.t, n - 1)); frameOut.textContent = (V.t | 0) + ' / ' + (n - 1);
}
const _t = new THREE.Vector3();
// every render frame, after the arena camera: the fighter stays put, the camera orbits it
export function viewerFrame(dt, camera) {
  const G = S.GLB;
  if (G !== lastG && G.ready && G.clips) {   // a new fighter: its clips
    lastG = G; const cur = V.clip;
    clipSel.length = 1;
    for (const c of Object.keys(G.clips).sort()) clipSel.add(new Option(c, c));
    clipSel.value = G.clips[cur] ? cur : ''; V.clip = clipSel.value; syncFrame();
  }
  if (V.pick && (!FT.pick || FT.pick.id !== V.pick)) FT.pick = { id: V.pick, n: WEAPONS[V.pick].uses };
  FT.wpn = V.wpn;
  S.camPitch = -V.aim; S.camYaw = Math.PI;   // the fighter faces +z, aiming at the slider's pitch
  if (V.play && V.clip && G.clips && G.clips[V.clip]) {
    const n = Math.max(1, Math.round(G.clips[V.clip].duration * 60));
    V.t = (V.t + dt * 60 * V.rate) % n; frameIn.value = String(V.t | 0); frameOut.textContent = (V.t | 0) + ' / ' + (n - 1);
  }
  const h = CHARS[S.charId].height || 1.72;
  _t.copy(FT.rp || FT.pos).add(V.pan); _t.y += h * 0.55;
  const cp = Math.cos(V.pitch);
  camera.position.set(_t.x + Math.sin(V.yaw) * cp * V.dist * h / 1.8, _t.y + Math.sin(V.pitch) * V.dist * h / 1.8, _t.z + Math.cos(V.yaw) * cp * V.dist * h / 1.8);
  camera.lookAt(_t);
}
