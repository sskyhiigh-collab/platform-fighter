// 2D mode: the platform fighter played side-on like Smash or Rivals. Fighters, the dummy and shots stay on the plane
// z = Z2 (world/stage2d.js), facing only left or right; the stick's up / down are real directions instead of the 3D
// mode's modifiers (core/input.js, core/controllers.js); the camera frames everyone from the side (camera.js).
import { S } from './state.js';
import { STAGE_G } from './world/stage.js';
import { STAGE2_G } from './world/stage2d.js';

const keysF = document.getElementById('keysFighter'), keys2 = document.getElementById('keys2D');
export function set2D(on) {
  S.d2 = on; S.lockOn = false;
  STAGE2_G.visible = on; STAGE_G.visible = !on && !S.arena;
  if (!S.arena) { keysF.hidden = on; keys2.hidden = !on; } else keys2.hidden = true;
}
