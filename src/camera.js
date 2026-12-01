// Camera: orbit follow, lock-on framing, speed FOV
import * as THREE from 'three';
import { S } from './state.js';
import { camera, sun } from './core/renderer.js';
import { tmp, tmp2, wrap } from './core/util.js';
import { setLock } from './fighter/state.js';
import { DM, dRoot } from './fighter/dummy.js';
import { lockTarget } from './fighter/targets.js';

// ---------- Camera ----------
const camPos = new THREE.Vector3(0, 6, 22), camLook = new THREE.Vector3();
const lockFocus = new THREE.Vector3();
export function updateCamera(dt, fp, fv) {
  const hs = Math.hypot(fv.x, fv.z);
  let dist = S.camDist, fx = fp.x, fy = fp.y, fz = fp.z;
  if (S.lockOn) {
    // Lock-on, Smash-style: look at the pair side-on, square to the line between them, from whichever of the two sides
    // the camera is already nearer. Crossing past the target just swaps their places on screen; the camera never
    // swings round behind. Close together (where that line jumps about) it turns slowly or not at all.
    const L = lockTarget(), tp = L === DM ? dRoot.position : L.rpos || L.pos, dx = fp.x - tp.x, dz = fp.z - tp.z, sep = Math.hypot(dx, dz);
    if (sep > 60) setLock(false);
    else {
      const line = Math.atan2(dx, dz), a1 = line + Math.PI / 2, a2 = line - Math.PI / 2;
      const want = Math.abs(wrap(a1 - S.camYaw)) < Math.abs(wrap(a2 - S.camYaw)) ? a1 : a2;
      const rate = 3 * Math.max(0, Math.min(1, (sep - 1.2) / 3));
      S.camYaw += wrap(want - S.camYaw) * (1 - Math.exp(-rate * dt));
      lockFocus.set(fp.x + (tp.x - fp.x) * 0.5, fp.y + (tp.y + 0.4 - fp.y) * 0.5, fp.z + (tp.z - fp.z) * 0.5);
      fx = lockFocus.x; fy = lockFocus.y; fz = lockFocus.z;
      dist = Math.min(32, S.camDist + sep * 0.6);
    }
  }
  const flat = Math.cos(S.camPitch) * dist, height = 0.8 + Math.sin(S.camPitch) * dist;
  const target = tmp.set(fx + Math.sin(S.camYaw) * flat, fy + height, fz + Math.cos(S.camYaw) * flat);
  camPos.lerp(target, 1 - Math.exp(-14 * dt));
  camLook.lerp(tmp2.set(fx, fy + 0.8, fz), 1 - Math.exp(-10 * dt));
  camera.position.copy(camPos); camera.lookAt(camLook);
  const fov = 60 + Math.min(16, Math.max(0, hs - 8) * 0.5);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
  sun.position.set(fp.x + 12, fp.y + 25, fp.z + 8); sun.target.position.copy(fp);
}
