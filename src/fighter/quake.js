// Melee's camera quakes (cm/camera.c Camera_RequestQuake / Camera_UpdateQuakes, gr/grlib.c grLib_801C9CEC): a request
// plays the stage's quake_model_set anim for its kind (1 small, 2 medium, 3 large; 0 the loop) on a joint, and that
// joint's X / Y translation is the camera's quake offset, moving its eye and target together. Every stage checked has
// the same anims (models/effects/quakes.json, from tools/melee-rip/mquake.py). The script's gfx 0x513-0x515
// (ftCo_8009F834, efAsync EF_SPAWN_CAMERA_SHAKE) ask for small / medium / large.
// Screen offset (Camera_8002F474 area): offset x 10 x quake_scale (1) x x2BC (1), in 640x480 viewport pixels at the
// camera's distance, x the depth factor (cm_803BCCA0 x54 / x58 = 1.0 near to x5C / x60 = 0.6 far; here 1.0: the camera
// here sits close, like Melee's zoomed-in camera).
import * as THREE from 'three';
import { onPtclFrame } from './ptcl.js';
let ANIMS = null;
fetch('models/effects/quakes.json').then(r => r.json()).then(j => { ANIMS = j.anims; }).catch(() => {});
const live = [];   // { k, t } in the order made (the last made sets the offset, as its proc runs last)
const off = { x: 0, y: 0 };
// kind: the anim, 1 small, 2 medium, 3 large (CmQuakeKind - 1)
export function requestQuake(kind) { if (ANIMS && ANIMS[kind]) live.push({ k: kind, t: 0 }); }
onPtclFrame(() => {
  off.x = off.y = 0;
  for (let i = 0; i < live.length; i++) {
    const q = live[i], [X, Y] = ANIMS[q.k];
    if (q.t >= X.length) { live.splice(i--, 1); continue; }   // the anim ended: its gobj is freed
    off.x = X[q.t]; off.y = Y[q.t]; q.t++;
  }
});
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _d = new THREE.Vector3();
// around the render: shift the camera by the offset (focus: the world point it looks at, for the distance), then undo
export function quakeOn(camera, focus) {
  if (!off.x && !off.y) return false;
  const dist = focus ? camera.position.distanceTo(focus) : 10;
  const px = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / 240;   // a viewport pixel's size there
  _r.setFromMatrixColumn(camera.matrixWorld, 0); _u.setFromMatrixColumn(camera.matrixWorld, 1);
  _d.copy(_r).multiplyScalar(off.x * 10 * px).addScaledVector(_u, off.y * 10 * px);
  camera.position.add(_d); camera.updateMatrixWorld(); return true;
}
export function quakeOff(camera) { camera.position.sub(_d); camera.updateMatrixWorld(); }
