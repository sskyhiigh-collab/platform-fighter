// Boot: imports every module, game loop, start buttons, hot reload
import './disclosure.js';   // the first visit's AI disclosure, over everything
import { S } from './state.js';
import { camera, renderer, scene } from './core/renderer.js';
import { updateParticles } from './core/particles.js';
import { updateFx } from './fighter/meleefx.js';
import { updatePtcl } from './fighter/ptcl.js';
import { quakeOn, quakeOff } from './fighter/quake.js';
import { initAudio } from './core/audio.js';
import { FT, SIM } from './fighter/state.js';
import { CHARS, setCharacter } from './fighter/registry.js';
import { fighterRender, simTick } from './fighter/fighter.js';
import { primaryFighter } from './fighter/context.js';
import { startMatch, updateFighterHud } from './hud.js';
import { updateCamera, updateCamera2D } from './camera.js';
import { set2D } from './mode2d.js';
import { NET } from './net/net.js';
import { camFocus, onlineFrame, onlineTick, tickOK } from './net/online.js';
import { arenaExit, arenaFrame, startArena, startHorde, updateArenaCamera, updateArenaHud } from './arena/arena.js';
import './arena/throws.js';   // the thrown secondaries' shot kinds (Ike's Hand Axe, Little Mac's Dodgeball)
import { gameMap, gameMode, hordeDiff, menuFrame } from './menu.js';
import './arena/cpupick.js';
import { viewerFrame, viewerInit, viewerTicks } from './viewer.js';
import { freecamFrame } from './arena/freecam.js';
import { drawHurt } from './fighter/hurtboxes.js';
import { ARENA } from './arena/map.js';
import { renderBloom } from './core/bloom.js';
import { renderOutlines } from './core/outline.js';
import './core/util.js';
import './world/collision.js';
import './world/stage.js';
import './core/input.js';
import './fighter/body.js';
import './fighter/poses.js';
import './fighter/rig.js';
import './fighter/moves.js';
import './fighter/projectiles.js';
import './fighter/grabs.js';
import './fighter/sounds.js';
import './core/controllers.js';
import './fighter/actions.js';
import './fighter/stateMachine.js';
import './fighter/physics.js';
import './fighter/dummy.js';
import './fighter/hitboxes.js';
import './characters/falcon.js';
import './characters/fox.js';
import './characters/marth.js';
import './characters/dk.js';
import './characters/luigi.js';
import './characters/index.js';
import './killswitch.js';

primaryFighter();
{ let saved = null; try { saved = localStorage.getItem('fighter'); } catch (e) {} setCharacter(CHARS[saved] ? saved : 'falcon'); }

// ---------- Loop ----------
const promptEl = document.getElementById('prompt'), ZERO = { x: 0, y: 0, z: 0 };
const fpsEl = document.getElementById('fps'); let fpsN = 0, fpsT = performance.now();
let last = performance.now(), hudT = 0;
let frameErr = 0;
// ?prof: the readout adds each part of the frame's average milliseconds (sim: the game ticks; anim: posing the fighters;
// misc: particles, cameras, HUD; draw: the scene, waited for on the GPU; out: the outlines, likewise). Waiting on the
// GPU costs a little itself, so the FPS reads a bit low with it on.
export const PROF = /[?&]prof/.test(location.search) ? { sim: 0, anim: 0, misc: 0, draw: 0, out: 0, n: 0 } : null;
const pnow = () => performance.now(), gpuWait = () => renderer.getContext().finish();
function frame(now) {
  if (S.killed) return;   // (killswitch.js: the hosted game was switched off; the loop ends here)
  try { frameBody(now); }
  catch (e) { if (frameErr++ < 5) console.error('[frame]', e); }   // one bad frame (something half-loaded) must not stop the game
  requestAnimationFrame(frame);
}
function frameBody(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  let t0 = PROF && pnow(), t1;
  if (tickOK()) {
    if (S.view && S.view.mode === 'attack') { const n = viewerTicks(dt); for (let i = 0; i < n; i++) simTick(); S.facc = SIM * 0.999; }   // the viewer's attack mode: its own frame steps (viewer.js)
    else { const sl = S.slowT > 0 && !NET.on; S.facc += dt * (sl ? (S.slowT > 0.5 ? 0.2 : 1 - 1.6 * S.slowT) : 1); if (sl) S.slowT -= dt; }   // (S.slowT: slow motion, real seconds; easing back to speed over its last half second)
    while (S.facc >= SIM && !(S.view && S.view.mode === 'attack')) { if (NET.on) onlineTick(); else simTick(); S.facc -= SIM; }
  } else if (!NET.on) S.camYaw += dt * 0.15;
  if (PROF) { t1 = pnow(); PROF.sim += t1 - t0; t0 = t1; }
  updateParticles(dt); updateFx(dt); updatePtcl(dt);
  fighterRender(S.facc / SIM, dt);
  if (PROF) { t1 = pnow(); PROF.anim += t1 - t0; t0 = t1; }
  onlineFrame();
  const cf = camFocus();
  if (S.arena) arenaFrame(now);
  if (S.arena && NET.phase !== 'end') updateArenaCamera(dt); else if (S.d2) updateCamera2D(dt); else updateCamera(dt, cf || FT.rp, cf ? ZERO : FT.rv);   // the win screen uses the orbit camera
  if (S.view) viewerFrame(dt, camera);   // the pose viewer's orbit camera
  else if (S.arena) freecamFrame(dt, camera);   // the Test Range's N camera modes
  if (!S.view) drawHurt(S.showHB);   // H: the hurtboxes with the hitboxes (hurtboxes.js; the viewer draws its own)
  menuFrame(dt);   // the main menu: the fighter's win on the right, the music
  promptEl.hidden = !(FT.msgT > 0);
  if (FT.msgT > 0) promptEl.textContent = FT.msg;
  fpsN++; if (now - fpsT >= 500) {
    let t = Math.round(fpsN * 1000 / (now - fpsT)) + ' FPS';
    if (PROF && PROF.n) { const k = PROF.n, f = x => (x / k).toFixed(1); t += ' | sim ' + f(PROF.sim) + ' anim ' + f(PROF.anim) + ' misc ' + f(PROF.misc) + ' draw ' + f(PROF.draw) + ' out ' + f(PROF.out) + ' ms'; for (const x in PROF) PROF[x] = 0; }
    fpsEl.textContent = t; fpsN = 0; fpsT = now;
  }   // the readout, top right
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.1; if (S.arena) updateArenaHud(); else updateFighterHud(); }
  if (PROF) { t1 = pnow(); PROF.misc += t1 - t0; t0 = t1; }
  const qk = quakeOn(camera, FT.pos);   // Melee's camera quake (quake.js)
  if (S.arena && ARENA.look && ARENA.look.bloom) renderBloom(renderer, scene, camera, ARENA.look.bloom);   // (Pokémon Stadium's lights)
  else renderer.render(scene, camera);
  if (PROF) { gpuWait(); t1 = pnow(); PROF.draw += t1 - t0; t0 = t1; }
  renderOutlines(renderer, camera);   // the players' outlines, over everything
  if (qk) quakeOff(camera);
  if (PROF) { gpuWait(); PROF.out += pnow() - t0; PROF.n++; }
}

// ---------- Start / hot reload ----------
const overlay = document.getElementById('overlay');
for (const b of document.querySelectorAll('[data-char]')) b.addEventListener('click', () => setCharacter(b.dataset.char));
// Training: the picked game mode, offline (menu.js)
document.getElementById('startF').addEventListener('click', () => {
  if (NET.on) return;
  initAudio(); S.playing = true; overlay.hidden = true; S.camYaw = 0;
  if (gameMode === 'arena') { set2D(false); startArena(gameMap); return; }
  if (gameMode === 'horde') { set2D(false); startHorde(gameMap, hordeDiff, true); return; }   // (Training: the map with no Primids or rounds)
  arenaExit(); set2D(gameMode === '2d'); startMatch();
});
// Primid Horde, Solo: the real game alone, offline (rounds, Primids, coins earned)
document.getElementById('soloBtn').addEventListener('click', () => {
  if (NET.on) return;
  initAudio(); S.playing = true; overlay.hidden = true; S.camYaw = 0; set2D(false); startHorde(gameMap, hordeDiff, false);
});
// Primid Horde, Boss test: The Research Facility's boss fight alone, from phase 1, Giga Bowser (phase 2) or Master Hand (phase 3)
for (const [id, ph] of [['bossP1Btn', 1], ['bossP2Btn', 2], ['bossP3Btn', 3]]) document.getElementById(id).addEventListener('click', () => {
  if (NET.on) return;
  initAudio(); S.playing = true; overlay.hidden = true; S.camYaw = 0; set2D(false); startHorde('research', 'easy', false, ph);
});
startMatch();
// index.html?viewer: the pose viewer (viewer.js), straight into Arena Training on the Test Range
if (new URLSearchParams(location.search).has('viewer')) { S.playing = true; overlay.hidden = true; set2D(false); startArena('testrange'); viewerInit(); }

function start(data) {
  if (data && data.pos) { FT.pos.set(data.pos[0], data.pos[1], data.pos[2]); FT.prev.copy(FT.pos); S.camYaw = data.yaw || 0; }
  requestAnimationFrame(t => { last = t; frame(t); });
}
window.claude?.hot?.snapshot?.(() => ({ pos: [FT.pos.x, FT.pos.y, FT.pos.z], yaw: S.camYaw }));
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
