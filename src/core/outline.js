// Player outlines, as Halo Infinite draws them: a clean line around each fighter's silhouette, in the player's colour,
// seen through walls, with nothing filled in. After the frame is drawn, each outlined fighter's model is drawn flat in
// its colour into a mask (ignoring depth: the whole silhouette, hidden parts too); one full-screen pass then draws the
// ring of pixels just outside the mask over the frame. No copy of the model is ever drawn on screen.
//   OUTLINED: the fighters' model records (rig.js addOutline: { model, outline, outlineR }); outline.color / .visible
//   are set each frame by fighter.js (the slot's colour; hidden in the menu).
import * as THREE from 'three';

export const OUTLINED = new Set();
const WIDTH = 2.2;   // the line, in CSS pixels (times the pixel ratio)
const RANGE = 45;    // metres from the camera: fighters farther away get no outline
let rt = null;
const size = new THREE.Vector2(), clear = new THREE.Color(), saved = [];
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const edge = new THREE.ShaderMaterial({
  uniforms: { tMask: { value: null }, px: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  // a pixel outside every silhouette with one within the line's width: the nearest-looking colour, its coverage as alpha
  fragmentShader: `uniform sampler2D tMask; uniform vec2 px; varying vec2 vUv;
    void main() {
      if (texture2D(tMask, vUv).a > 0.5) discard;
      vec4 best = vec4(0.0); float hit = 0.0;
      for (int i = 0; i < 16; i++) {
        float a = float(i) * 0.392699;
        vec2 o = vec2(cos(a), sin(a)) * px;
        vec4 s1 = texture2D(tMask, vUv + o), s2 = texture2D(tMask, vUv + o * 0.5);
        hit += s1.a * 0.5 + s2.a * 0.5;
        if (s2.a > best.a) best = s2; else if (s1.a > best.a) best = s1;
      }
      if (best.a < 0.5) discard;
      gl_FragColor = linearToOutputTexel(vec4(best.rgb, clamp(hit / 4.0, 0.0, 1.0)));
    }`,
  transparent: true, depthTest: false, depthWrite: false,
});
const quad = new THREE.Mesh(new THREE.PlaneBufferGeometry(2, 2), edge); quad.frustumCulled = false;

// the mask materials for one fighter: skinned (the body, skinned props) and rigid (other held props)
export function outlineMaterials() {
  const o = { side: THREE.DoubleSide, depthTest: false, depthWrite: false };
  return { skin: new THREE.MeshBasicMaterial({ ...o, skinning: true }), rigid: new THREE.MeshBasicMaterial(o) };
}
// shown: visible all the way up to the scene; a model whose fighter left the scene (a removed CPU or player, a reloaded
// map) is not (it used to be outlined where it last stood: the ghost outline)
const shown = o => { for (; o; o = o.parent) { if (!o.visible) return false; if (o.isScene) return true; } return false; };
// A fighter's screen rectangle (drawing-buffer pixels) from its culling sphere (rig.js cullSphere), or null when it's
// out of view or out of range. The pass clears, masks and edge-tests only inside the union of these.
const _c = new THREE.Vector3(), _v = new THREE.Vector3(), _f = new THREE.Frustum(), _pm = new THREE.Matrix4(), _s = new THREE.Sphere();
function rectOf(M, camera, R) {
  const sph = M.userData.cull; if (!sph) return [0, 0, size.x, size.y];
  _s.copy(sph).applyMatrix4(M.matrixWorld);
  if (_s.center.distanceTo(camera.position) - _s.radius > RANGE || !_f.intersectsSphere(_s)) return null;
  _v.copy(_s.center).applyMatrix4(camera.matrixWorldInverse);
  const zv = -_v.z; if (zv <= _s.radius) return [0, 0, size.x, size.y];   // the camera is inside it
  _c.copy(_s.center).project(camera);
  const k = size.y / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), r = _s.radius / Math.sqrt(zv * zv - _s.radius * _s.radius) * k + R;
  const x = (_c.x + 1) / 2 * size.x, y = (_c.y + 1) / 2 * size.y;
  return [x - r, y - r, x + r, y + r];
}

export function renderOutlines(renderer, camera) {
  if (!OUTLINED.size) return;
  renderer.getDrawingBufferSize(size);
  if (!rt || rt.width !== size.x || rt.height !== size.y) {
    if (rt) rt.dispose();
    rt = new THREE.WebGLRenderTarget(size.x, size.y, { depthBuffer: false, stencilBuffer: false });
  }
  const w = WIDTH * renderer.getPixelRatio();
  camera.updateMatrixWorld(); _f.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const draw = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const G of OUTLINED) {
    const M = G.model, K = G.outline;
    if (!M || !K || !K.visible || !M.parent || !shown(M)) continue;
    const r = rectOf(M, camera, w + 2); if (!r) continue;
    draw.push(G); x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[2]); y1 = Math.max(y1, r[3]);
  }
  if (!draw.length) return;
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(size.x, Math.ceil(x1)); y1 = Math.min(size.y, Math.ceil(y1));
  if (x1 <= x0 || y1 <= y0) return;
  const pr = renderer.getPixelRatio(), sx = x0 / pr, sy = y0 / pr, sw = (x1 - x0) / pr, sh = (y1 - y0) / pr;   // (setScissor takes CSS pixels)
  const ac = renderer.autoClear, ca = renderer.getClearAlpha(); renderer.getClearColor(clear);
  // the mask is cleared a little wider than the edge pass draws (it reads up to the line's width beyond its own pixel)
  const p = Math.ceil(w) + 2, cx0 = Math.max(0, x0 - p), cy0 = Math.max(0, y0 - p), cx1 = Math.min(size.x, x1 + p), cy1 = Math.min(size.y, y1 + p);
  rt.scissor.set(cx0, cy0, cx1 - cx0, cy1 - cy0); rt.scissorTest = true;   // (set before binding: setRenderTarget reads it)
  renderer.setScissorTest(true);
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false);
  renderer.autoClear = false;
  let any = false;
  for (const G of draw) {
    const M = G.model, K = G.outline;
    G.outlineR.color.copy(K.color);
    M.traverse(o => { if (o.isMesh && o.visible) { saved.push(o, o.material); o.material = o.isSkinnedMesh ? K : G.outlineR; } });
    renderer.render(M, camera);
    for (let i = 0; i < saved.length; i += 2) saved[i].material = saved[i + 1];
    saved.length = 0; any = true;
  }
  renderer.setRenderTarget(null); renderer.setClearColor(clear, ca);
  if (any) {
    edge.uniforms.tMask.value = rt.texture;
    edge.uniforms.px.value.set(w / size.x, w / size.y);
    renderer.setScissor(sx, sy, sw, sh);
    renderer.render(quad, quadCam);
  }
  renderer.setScissorTest(false); rt.scissorTest = false;
  renderer.autoClear = ac;
}
