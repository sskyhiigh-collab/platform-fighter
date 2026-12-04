// Boot: imports every module, game loop, start buttons, hot reload
import { S } from './state.js';
import { camera, renderer, scene } from './core/renderer.js';
import { updateParticles } from './core/particles.js';
import { updateFx } from './fighter/meleefx.js';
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
import { arenaExit, arenaFrame, startArena, updateArenaCamera, updateArenaHud } from './arena/arena.js';
import { gameMap, gameMode, menuFrame } from './menu.js';
import './arena/cpupick.js';
import { viewerFrame, viewerInit } from './viewer.js';
import { ARENA } from './arena/map.js';
import { renderBloom } from './core/bloom.js';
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

primaryFighter();
{ let saved = null; try { saved = localStorage.getItem('fighter'); } catch (e) {} setCharacter(CHARS[saved] ? saved : 'falcon'); }

// ---------- Loop ----------
const promptEl = document.getElementById('prompt'), ZERO = { x: 0, y: 0, z: 0 };
const fpsEl = document.getElementById('fps'); let fpsN = 0, fpsT = performance.now();
let last = performance.now(), hudT = 0;
let frameErr = 0;
function frame(now) {
  try { frameBody(now); }
  catch (e) { if (frameErr++ < 5) console.error('[frame]', e); }   // one bad frame (something half-loaded) must not stop the game
  requestAnimationFrame(frame);
}
function frameBody(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (tickOK()) {
    S.facc += dt;
    while (S.facc >= SIM) { if (NET.on) onlineTick(); else simTick(); S.facc -= SIM; }
  } else if (!NET.on) S.camYaw += dt * 0.15;
  updateParticles(dt); updateFx(dt);
  fighterRender(S.facc / SIM, dt);
  onlineFrame();
  const cf = camFocus();
  if (S.arena) arenaFrame(now);
  if (S.arena && NET.phase !== 'end') updateArenaCamera(dt); else if (S.d2) updateCamera2D(dt); else updateCamera(dt, cf || FT.rp, cf ? ZERO : FT.rv);   // the win screen uses the orbit camera
  if (S.view) viewerFrame(dt, camera);   // the pose viewer's orbit camera
  menuFrame(dt);   // the main menu: the fighter's win on the right, the music
  promptEl.hidden = !(FT.msgT > 0);
  if (FT.msgT > 0) promptEl.textContent = FT.msg;
  fpsN++; if (now - fpsT >= 500) { fpsEl.textContent = Math.round(fpsN * 1000 / (now - fpsT)) + ' FPS'; fpsN = 0; fpsT = now; }   // the readout, top right
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.1; if (S.arena) updateArenaHud(); else updateFighterHud(); }
  if (S.arena && ARENA.look && ARENA.look.bloom) renderBloom(renderer, scene, camera, ARENA.look.bloom);   // (Pokémon Stadium's lights)
  else renderer.render(scene, camera);
}

// ---------- Start / hot reload ----------
const overlay = document.getElementById('overlay');
for (const b of document.querySelectorAll('[data-char]')) b.addEventListener('click', () => setCharacter(b.dataset.char));
// Training: the picked game mode, offline (menu.js)
document.getElementById('startF').addEventListener('click', () => {
  if (NET.on) return;
  initAudio(); S.playing = true; overlay.hidden = true; S.camYaw = 0;
  if (gameMode === 'arena') { set2D(false); startArena(gameMap); return; }
  arenaExit(); set2D(gameMode === '2d'); startMatch();
});
startMatch();
// index.html?viewer: the pose viewer (viewer.js), straight into Arena Training
if (new URLSearchParams(location.search).has('viewer')) { S.playing = true; overlay.hidden = true; set2D(false); startArena('foundry'); viewerInit(); }

function start(data) {
  if (data && data.pos) { FT.pos.set(data.pos[0], data.pos[1], data.pos[2]); FT.prev.copy(FT.pos); S.camYaw = data.yaw || 0; }
  requestAnimationFrame(t => { last = t; frame(t); });
}
window.claude?.hot?.snapshot?.(() => ({ pos: [FT.pos.x, FT.pos.y, FT.pos.z], yaw: S.camYaw }));
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
