// Viewer-only reference (index.html?viewer): the Star Fox Assault pilot beside the fighter, in the same hold, to compare
// the retarget against. tools/sfa-rip/ref/fox.glb (pilot2glb.py): the select-screen model with the game's own skinning,
// skeleton (bind pose: motion 2) and motions as animations (idle, bind, sfa<Weapon>: each standing hold). The gun is the
// pickup's model exactly as on the disc, on the pilot's gun joint (j24) with no turn of ours, so it shows how the game
// itself orients it. Scaled to the fighter's height. S.view.ref picks another animation to show (e.g. 'bind').
import * as THREE from 'three';
import { S } from './state.js';
import { FT } from './fighter/state.js';
import { CHARS } from './fighter/registry.js';
import { scene } from './core/renderer.js';
import { WEAPONS, sfaGunTurn } from './arena/world.js';
import { SFA_HOLDS } from './arena/sfa-holds.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

let G = null, mixer = null, gunJ = null, cur = '';
const guns = {};
new GLTFLoader().load('tools/sfa-rip/ref/fox.glb', g => {
  G = g; scene.add(g.scene); mixer = new THREE.AnimationMixer(g.scene);
  g.scene.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  gunJ = g.scene.getObjectByName('j24'); gunJ.add(new THREE.AxesHelper(0.12));
});
function pose(name, gun) {
  const clip = G.animations.find(c => c.name === name) || G.animations.find(c => c.name === 'idle');
  mixer.stopAllAction(); mixer.clipAction(clip).play(); mixer.setTime(0);
  for (const k in guns) guns[k].visible = false;
  if (WEAPONS[gun]) {
    if (!guns[gun]) { guns[gun] = new THREE.Group(); gunJ.add(guns[gun]); new GLTFLoader().load(WEAPONS[gun].model, g => { sfaGunTurn(g.scene, gun); guns[gun].add(g.scene); }); }
    guns[gun].visible = true;
  }
}
// every viewer frame: beside the fighter (to its right on screen), same facing, in the view's pickup hold
export function sfaRefFrame(on) {
  if (!G) return;
  G.scene.visible = !!on; if (!on) return;
  const hd = SFA_HOLDS.fox[S.view.pick], name = S.view.ref || (hd ? 'm' + hd.motion : 'idle'), gun = S.view.pick || name, key = name + '|' + gun;   // (ref: any animation, e.g. 'm93'; the gun stays the view's pickup)
  if (key !== cur) { cur = key; pose(name, gun); }
  if (S.view.refT != null) mixer.setTime(S.view.refT);
  const h = (CHARS[S.charId] || {}).height || 1.72, k = h / 1.35, y = S.view.yaw;   // (beside the fighter as the camera sees it)
  G.scene.scale.setScalar(k); G.scene.position.set(FT.pos.x + Math.cos(y) * 1.1 * k, FT.pos.y, FT.pos.z - Math.sin(y) * 1.1 * k);
}
