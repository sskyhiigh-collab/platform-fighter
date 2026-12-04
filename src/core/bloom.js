// Bloom, for maps whose look asks for it (look.bloom = { strength, radius, threshold }). The scene is drawn to the
// screen as usual (the canvas's own antialiasing, the stencil the player outline uses), copied into a texture, and
// three.js's UnrealBloomPass adds its glow from that copy at half resolution. (A multisampled render target for an
// EffectComposer cost ~13 ms a frame at 2048 x 1536 on its own: Pokémon Stadium's frame drops.) The canvas has no alpha, so
// the copy is RGB (an RGBA copy of it is a GL error and a black screen).
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

let pass = null, tex = null; const size = new THREE.Vector2(), at = new THREE.Vector2(), src = { texture: null };
export function renderBloom(renderer, scene, camera, b) {
  renderer.render(scene, camera);
  renderer.getDrawingBufferSize(size);
  if (!pass) { pass = new UnrealBloomPass(size.clone().multiplyScalar(0.5), b.strength, b.radius, b.threshold); pass.renderToScreen = true; pass.at = new THREE.Vector2(); }
  if (!tex || tex.image.width !== size.x || tex.image.height !== size.y) {
    if (tex) tex.dispose();
    tex = new THREE.DataTexture(null, size.x, size.y, renderer.getContext().getContextAttributes().alpha ? THREE.RGBAFormat : THREE.RGBFormat); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    src.texture = tex;
  }
  if (!pass.at.equals(size)) { pass.setSize(Math.round(size.x / 2), Math.round(size.y / 2)); pass.at.copy(size); }
  renderer.copyFramebufferToTexture(at, tex);
  pass.strength = b.strength; pass.radius = b.radius; pass.threshold = b.threshold;
  const ac = renderer.autoClear; renderer.autoClear = false;
  pass.render(renderer, null, src, 0, false);   // draws the copy back, then the glow over it
  renderer.autoClear = ac;
}
