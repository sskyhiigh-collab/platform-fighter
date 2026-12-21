// Melee's fighter colour animations (lb/lb_013B.c, ft/ftcolanimlist.c, ft/ftmaterial.c, ftCommon/ftCo_09F4.c), from
// models/effects/colanims.json (tools/melee-rip/mcolanim.py: PlCo.dat's 0x7B scripts). Started by the scripts' Color
// Animation events ([f, 'color', id, frames]: frames 0 = until the script ends) and run at 60 Hz per fighter:
//   two slots as Melee has them (x408 and x488, the entry's flag picks one; a new anim takes a slot when its priority is
//   at least the current one's); the drawn one is x408 while it has an anim, else x488;
//   the overlay colour: the fighter's colour mixed toward it by its alpha (ftMaterial_800BF6BC);
//   the overlay light: a directional light (ftCo_8009F5AC: angles x, yz in degrees, x turned with the facing). With
//   light_enable it lights only the alpha channel (LOBJ_ALPHA, its alpha the colour's), and a TEV stage adds the konst
//   colour × that lit alpha (ftMaterial_800BF534); without, it's one more colour light of that colour (x the surface);
//   Graphic Effect commands inside a script make their gfx (efspawn.js scriptGfx).
// Visual only: kept on the fighter's model record (S.GLB), nothing in the rollback state, none started during a re-run.
import { sfx } from '../core/audio.js';
import * as THREE from 'three';
import { S } from '../state.js';
import { isQuiet } from '../core/particles.js';
import { onPtclFrame } from './ptcl.js';
import { scriptGfx } from './efspawn.js';

let DATA = null;
fetch('models/effects/colanims.json').then(r => r.json()).then(j => { DATA = j; }).catch(() => console.info('colour animations not loaded'));
const live = new Set();   // model records with a colour animation running

const newSlot = () => ({ i: 0, pc: -1, timer: 0, pri: 0, stack: [], col: false, lt: false, ltOn: false,
  c: [0, 0, 0, 0], cf: [0, 0, 0, 0], cb: [0, 0, 0, 0], l: [0, 0, 0, 0], lf: [0, 0, 0, 0], lb: [0, 0, 0, 0], rx: 0, ryz: 0 });
function clear(s) { s.pc = -1; s.pri = 0; s.i = 0; s.col = s.lt = false; }   // lb_80014498
// ftCo_800BFFD0 / lb_800144C8: start colour animation id for `frames` (0: until it ends) on the bound fighter
export function colStart(id, frames = 0, G = S.GLB) {
  if (!DATA || !G || !G.model || isQuiet()) return;
  const E = DATA.entries; if (!E[id] || E[id][2] < 0) return;
  if (!G.col) { G.col = { A: newSlot(), B: newSlot() }; hook(G); }
  const s = E[id][1] ? G.col.B : G.col.A;
  if (E[s.i][0] > E[id][0]) return;
  s.i = id; s.pri = frames; s.pc = E[id][2]; s.timer = 0; s.stack = []; s.col = s.lt = false;
  live.add(G);
}
const _sp = new THREE.Vector3();
const set4 = (a, o, k) => { for (let n = 0; n < 4; n++) a[n] = o[k + n]; };
// lb_80014258: one frame of a slot; true when the anim is over
// (mute: ftCo_800C0408 steps x488 with ft_800BFF70 while x408 has an anim: its gfx / sound commands only advance)
function step(G, s, mute) {
  const ops = DATA.ops;
  if (s.pc >= 0 && s.timer !== 0) s.timer--;
  let guard = 0;
  while (s.pc >= 0 && s.timer === 0 && guard++ < 256) {
    const o = ops[s.pc], op = o[0];
    switch (op) {
      case 0: s.pc = -1; break;
      case 1: case 11: s.timer += o[1]; s.pc++; break;
      case 2: s.timer = o[1] - s.pri; s.pc++; break;   // asynchronous (lbcommand.c Command_02): value - the frame count, x4 (the countdown)
      case 3: s.stack.push([s.pc + 1, o[1]]); s.pc++; break;
      case 4: { const t = s.stack[s.stack.length - 1]; if (t && --t[1] > 0) s.pc = t[0]; else { s.stack.pop(); s.pc++; } break; }
      case 5: s.stack.push([s.pc + 1]); s.pc = o[1]; break;
      case 6: { const t = s.stack.pop(); s.pc = t ? t[0] : -1; break; }
      case 7: s.pc = o[1]; break;
      case 8: s.timer = Infinity; s.pc++; break;
      case 10: return true;
      case 12: s.col = s.lt = false; s.pc++; break;
      case 13: s.ltOn = !!o[1]; s.rx = o[2]; s.ryz = o[3]; set4(s.l, o, 4); set4(s.lf, s.l, 0); s.lb.fill(0); s.lt = true; s.pc++; break;
      case 14: set4(s.l, o, 1); set4(s.lf, s.l, 0); s.lb.fill(0); s.pc++; break;
      case 15: for (let n = 0; n < 4; n++) s.lb[n] = (0.5 + o[2 + n] - s.l[n]) / o[1]; s.pc++; break;
      case 16: s.rx = o[1]; s.ryz = o[2]; s.pc++; break;
      case 17: s.lt = false; s.pc++; break;
      case 18: s.col = true; set4(s.c, o, 1); set4(s.cf, s.c, 0); s.cb.fill(0); s.pc++; break;
      case 19: for (let n = 0; n < 4; n++) s.cb[n] = (0.5 + o[2 + n] - s.c[n]) / o[1]; s.pc++; break;
      case 20: s.col = false; s.pc++; break;
      case 21: if (!mute) scriptGfx([0, 'gfx', o[1], o[2], o[3], o[4], o[5]], G); s.pc++; break;
      case 22: if (!mute && o[2] > 0) sfx(['melee-common/' + o[2]], 0.55 * o[3] / 127, 1, G.model ? G.model.getWorldPosition(_sp) : null, false); s.pc++; break;   // Sound Effect (ftAction_80071B50: sounds/melee-common, tools/melee-rip/mcolsnd.py)
      default: s.pc++;   // 9 (background flash), 23 (the smash charge's shake: no script uses it): nothing here
    }
  }
  if (s.col) for (let n = 0; n < 4; n++) { s.cf[n] += s.cb[n]; s.c[n] = Math.max(0, Math.min(255, Math.trunc(s.cf[n]))); }
  if (s.lt) for (let n = 0; n < 4; n++) { s.lf[n] += s.lb[n]; s.l[n] = Math.max(0, Math.min(255, Math.trunc(s.lf[n]))); }
  if (s.pri !== 0 && --s.pri === 0) return true;
  return false;
}
onPtclFrame(() => {
  if (!DATA) return;
  for (const G of live) {
    const { A, B } = G.col;
    if (A.pc >= 0 || A.i) { if (step(G, A)) clear(A); }
    if (B.pc >= 0 || B.i) { if (step(G, B, !!A.i)) clear(B); }
    if (!A.i && !B.i) live.delete(G);
  }
});
// ftCo_800C0200: end anim `id` if a slot is running it (an invincibility timer running out ends anim 9)
export function colEnd(id, G = S.GLB) { if (G && G.col) for (const s of [G.col.A, G.col.B]) if (s.i === id) clear(s); }
export function colClear(G = S.GLB) { if (G && G.col) { clear(G.col.A); clear(G.col.B); } }
// Fighter_ChangeMotionState (without Ft_MF_SkipColAnim): a new action ends the x488 slot's anim (ftCo_800C0134)
export function colNewAction(G = S.GLB) { if (G && G.col && G.col.B.i) clear(G.col.B); }

// ---------- drawing ----------
const U = { ovCol: { value: new THREE.Vector4() }, ovLt: { value: new THREE.Vector4() }, ovDir: { value: new THREE.Vector3(0, 0, 1) }, ovLm: { value: 0 } };
function patch(sh) {
  Object.assign(sh.uniforms, U);
  sh.vertexShader = 'varying vec3 vOvN;\n' + sh.vertexShader.replace('#include <defaultnormal_vertex>',
    '#include <defaultnormal_vertex>\n  vOvN = normalize(mat3(modelMatrix) * objectNormal);');
  sh.fragmentShader = 'uniform vec4 ovCol; uniform vec4 ovLt; uniform vec3 ovDir; uniform float ovLm; varying vec3 vOvN;\n' +
    sh.fragmentShader.replace('#include <dithering_fragment>',
      '  gl_FragColor.rgb = mix(gl_FragColor.rgb, ovCol.rgb, ovCol.a);\n' +
      '  gl_FragColor.rgb += ovLt.rgb * ovLt.a * max(dot(normalize(vOvN), ovDir), 0.0) * mix(vec3(1.0), diffuseColor.rgb, ovLm);\n#include <dithering_fragment>');
}
const _f = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Matrix4().makeRotationY(-Math.PI / 2);
function hook(G) {
  G.model.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (m.userData.colanim) continue;
      const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
      m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); patch(sh); };
      m.customProgramCacheKey = () => (key ? key.call(m) : '') + '|colanim';
      m.userData.colanim = true; m.needsUpdate = true;
    }
    const before = o.onBeforeRender;
    o.onBeforeRender = (...a) => { if (before) before.apply(o, a); setUniforms(G); };
  });
}
function setUniforms(G) {
  const C = G.col, s = C && (C.A.i ? C.A : C.B);
  if (!s || !s.i) { U.ovCol.value.set(0, 0, 0, 0); U.ovLt.value.set(0, 0, 0, 0); return; }
  if (s.col) U.ovCol.value.set(s.c[0] / 255, s.c[1] / 255, s.c[2] / 255, s.c[3] / 255); else U.ovCol.value.set(0, 0, 0, 0);
  if (s.lt) {
    // the light's direction in the fighter's Melee space (facing +1), then to the world
    const yz = s.ryz * Math.PI / 180, x = s.rx * Math.PI / 180;
    _f.set(Math.cos(yz) * Math.sin(x), Math.sin(yz), Math.cos(yz) * Math.cos(x));
    G.model.getWorldQuaternion(_q); _f.applyMatrix4(_r).applyQuaternion(_q).normalize();
    U.ovDir.value.copy(_f);
    // light_enable: konst colour x (alpha x N.L) added; else a colour light: colour x N.L x the surface's diffuse colour
    U.ovLt.value.set(s.l[0] / 255, s.l[1] / 255, s.l[2] / 255, s.ltOn ? s.l[3] / 255 : 1); U.ovLm.value = s.ltOn ? 0 : 1;
  } else U.ovLt.value.set(0, 0, 0, 0);
}
