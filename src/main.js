// Boot: imports every module, game loop, start buttons, hot reload
import { S } from './state.js';
import { camera, renderer, scene } from './core/renderer.js';
import { updateParticles } from './core/particles.js';
import { initAudio } from './core/audio.js';
import { FT, SIM } from './fighter/state.js';
import { CHARS, setCharacter } from './fighter/registry.js';
import { fighterRender, simTick } from './fighter/fighter.js';
import { primaryFighter } from './fighter/context.js';
import { startMatch, updateFighterHud } from './hud.js';
import { updateCamera } from './camera.js';
import { NET } from './net/net.js';
import { camFocus, onlineFrame, onlineTick, tickOK } from './net/online.js';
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
import './characters/donny.js';
import './characters/spark.js';
import './characters/baron.js';
import './characters/ganno.js';
import './characters/dave.js';
import './characters/index.js';

primaryFighter();
{ let saved = null; try { saved = localStorage.getItem('fighter'); } catch (e) {} setCharacter(CHARS[saved] ? saved : 'donny'); }

// ---------- Loop ----------
const promptEl = document.getElementById('prompt'), ZERO = { x: 0, y: 0, z: 0 };
let last = performance.now(), hudT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (tickOK()) {
    S.facc += dt;
    while (S.facc >= SIM) { if (NET.on) onlineTick(); else simTick(); S.facc -= SIM; }
  } else if (!NET.on) S.camYaw += dt * 0.15;
  updateParticles(dt);
  fighterRender(S.facc / SIM, dt);
  onlineFrame();
  const cf = camFocus();
  updateCamera(dt, cf || FT.rp, cf ? ZERO : FT.rv);
  promptEl.hidden = !(FT.msgT > 0);
  if (FT.msgT > 0) promptEl.textContent = FT.msg;
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.1; updateFighterHud(); }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------- Start / hot reload ----------
const overlay = document.getElementById('overlay');
for (const b of document.querySelectorAll('[data-char]')) b.addEventListener('click', () => setCharacter(b.dataset.char));
document.getElementById('startF').addEventListener('click', () => {
  if (NET.on) return;
  initAudio(); S.playing = true; overlay.hidden = true; S.camYaw = 0;
  startMatch();
});
startMatch();

function start(data) {
  if (data && data.pos) { FT.pos.set(data.pos[0], data.pos[1], data.pos[2]); FT.prev.copy(FT.pos); S.camYaw = data.yaw || 0; }
  requestAnimationFrame(t => { last = t; frame(t); });
}
window.claude?.hot?.snapshot?.(() => ({ pos: [FT.pos.x, FT.pos.y, FT.pos.z], yaw: S.camYaw }));
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
