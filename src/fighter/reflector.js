// Fox's and Falco's Reflector as Melee draws it (decomp ft/kinds/ftFox/ftfoxspeciallw.c, ef/efalt.c): model effects from
// EfFxData.dat (Falco has no effect file of his own; the code is shared), attached at HipN and scaled with the fighter
// (efLib_Create_Attach_Scale):
//   1161 (0x489) -> 0xBB9, model 1: the start burst, spawned as the start motion begins (accessory4_cb), plays out (20 frames)
//   1160 (0x488) -> 0xBB8, model 0: the hexagon held through the loop (Ft_MF_KeepGfx keeps it across loop / reflect / turn)
//   1162 (0x48A) -> 0xBBA, model 2: the flash when it reflects something (12 frames)
// Visual only (none during rollback re-runs). Without a loaded model the stand-in body's field shell is used.
import { S } from '../state.js';
import { FT } from './state.js';
import { fRoot, fieldMesh } from './body.js';
import { fxLoad, killFx, spawnFx } from './meleefx.js';
import { jointWorld } from './rig.js';
import * as THREE from 'three';
import { camera } from '../core/renderer.js';

const FX = 'models/fox-effects.glb', _p = new THREE.Vector3(), _q = new THREE.Quaternion();
fxLoad(FX);
export function reflectorRender(dt) {
  const U = fRoot.userData, on = (FT.state === 'attack' || FT.state === 'aerial') && !!(FT.move && FT.move.tick && FT.move.tick.field);
  const n = on ? FT.moveName || '' : '';
  if (!S.GLB.ready) {   // the stand-in: one pulse of the shell as it comes up
    fieldMesh.visible = on && FT.f < 20 && /^dspecial(Air)?$/.test(n);
    if (fieldMesh.visible) fieldMesh.rotation.y += dt * 6;
    return;
  }
  fieldMesh.visible = false;
  const s = S.GLB.model.scale.x / fRoot.scale.x;
  if (n !== U.rfN) {   // a new Reflector motion
    const prev = U.rfN || '';
    if (/^dspecial(Air)?$/.test(n)) U.rfS = spawnFx(FX, 1, { parent: fRoot, s });
    const held = /^dspecial(Loop|Hit)(Air)?$/;
    if (held.test(n) && !held.test(prev) && !U.rfL) U.rfL = spawnFx(FX, 0, { parent: fRoot, s, loop: true });
    if (!held.test(n) && U.rfL) { killFx(U.rfL); U.rfL = null; }
    if (/^dspecialHit(Air)?$/.test(n)) U.rfH = spawnFx(FX, 2, { parent: fRoot, s });
    U.rfN = n;
  }
  jointWorld('hips', _p); fRoot.updateMatrixWorld(); fRoot.worldToLocal(_p);
  fRoot.getWorldQuaternion(_q).invert().multiply(camera.quaternion);   // the hexagon is flat: Melee draws it facing the camera
  for (const k of ['rfS', 'rfL', 'rfH']) if (U[k] && U[k].outer.parent) { U[k].outer.position.copy(_p); if (k !== 'rfS') U[k].outer.quaternion.copy(_q); }
}
