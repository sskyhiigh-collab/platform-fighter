// The main menu's 3D layer: Melee's own main-menu scenes (MnMaAll.usd, ripped by tools/melee-rip/mstagebg.py into
// models/menu/melee-menu.glb) drawn on their own canvas behind the HTML menu, played as mnmain.c plays them:
//   g0 MenMainBack: the backdrop, its animation played through once (mn_8022EAE0: HSD_JObjAnimAll each frame).
//   g1 MenMainPanel: joint 4's subtree loops 0-799 (mn_803EB354); joint 41's subtree is the top menu's frame and
//      "Main Menu" title: enter 0-99, then loop 100-199 (mn_803EAE8C[0]). The titles themselves (joints 82-86) are
//      left out: the HTML tab ("Game mode", "Options", a map) names the page instead.
//   g2 MenMainConTop: Melee's option list and preview box; hidden (our options are the HTML buttons).
//   g3 MenMainCursor: one button plate under each visible list button (.mm-modes > button), with Melee's hover logic
//      (mn_80229F60 / mn_8022A440 / mn_8022A5D0). Its parts (mn_803EAE7C): joint 2 the plate (loops 0-49, hovered
//      50-99), 3 the label texture (hidden: the HTML button's own text sits on the plate), 4 the ring (hold 0-49,
//      hovered loops 50-250 from 50), 9 the flash under the plate (plays 0-10 on hover, then hidden).
//   The camera is the archive's ScMenMain camera (eye 0,0,51 at the origin, 41.5 degree vertical fov); a plate sits on
//   the plane z = 20.5 (where ConTop's option joints are), under its button's screen rect.
import * as THREE from 'three';
import { Bg } from './arena/melee-bg.js';
import { loadGlb } from './fighter/rig.js';

const Z = 20.5, PLATE = [-7.5, 7.6, -1.4, 1.3];   // the plate mesh's extent at rest (x0, x1, y0, y1)
let R = null, sc = null, cam = null, bg = null, src = null, ready = false;
const lastHov = new WeakMap();   // list -> the button last under the pointer
export const plates = new Map();   // button -> { bg, root, hov, q: {plate, ring, flash} } (exported for console checks)

// mn_8022ED6C: keep a part's frame inside [start, end]; loop = -0.1 holds at end, else wraps to loop
function seek(b, q, f) {
  q.t = f; for (const a of q.acts) { a.enabled = true; a.paused = false; a.time = f / 60; }
  for (const m of b.mixers) m.update(0);
  b.apply(q);
}
function range(b, q, [s, e, l]) {
  if (!q) return;
  if (q.t < s || q.t > e) seek(b, q, s);
  if (l === -0.1) { if (q.t > e) seek(b, q, e); }
  else if (q.t >= e) seek(b, q, l + (q.t - e));
}
const hideAll = (b, j, on) => { for (const c of b.under[j] || []) b.hidden[c] = on; b.showMeshes(); };

export function initMenu3d(canvas) {
  loadGlb('models/menu/melee-menu.glb', gltf => {
    const C = gltf.parser.json.nodes.at(-1).extras.camera;
    // the cursor's template, taken before the scene's own materials are swapped (each plate gets its own)
    // (cloned before the Bg below swaps the scene's materials: the clone keeps the glTF ones, with their extras.tev / uv)
    src = { parser: gltf.parser, animations: gltf.animations, node: gltf.scene.getObjectByName('g3_j0').clone(true) };
    sc = new THREE.Scene(); const M = { group: new THREE.Group() }; sc.add(M.group);
    sc.fog = new THREE.Fog(0x000019, 60, 250);   // ScMenMain_fog: GX_FOG_PERSP_LIN from 60 to 250, near-black navy
    bg = new Bg(M, { ...gltf, scene: gltf.scene }, { at: [0, 0, 0], k: 1, fog: true });
    bg.show(2, false); bg.show(3, false);
    // Left out of the panel: its menu titles (joints 82-86, "Main Menu"...: the HTML tab names the page), and its frame (43)
    // and description bar (77), which Melee shapes with shape animations (MenMainPanel_Top_shapeanim_joint, not ripped):
    // without them they are grey slabs. The HTML panel's blue frame stands in for them. Also the dark box (60) that sat
    // beside the fighter.
    for (const j of [43, 60, 77, 82, 83, 84, 85, 86]) { const o = bg.obj('g1_j' + j + '_d0'); if (o) o.parent.remove(o); }
    bg.back = bg.play(0, 0, 0, true, false);
    bg.p4 = bg.play(1, 0, 4, true, false); bg.p41 = bg.play(1, 0, 41, true, false); bg.p41.enter = true;
    cam = new THREE.PerspectiveCamera(C.fov, 1, C.near, C.far); cam.position.fromArray(C.eye); cam.lookAt(new THREE.Vector3(...C.interest));
    R = new THREE.WebGLRenderer({ canvas, antialias: true }); R.setClearColor(0x000019);
    ready = true;
  }, () => console.info('melee-menu.glb not loaded'));
}

function plateFor(btn) {
  let p = plates.get(btn); if (p) return p;
  const root = new THREE.Group(); sc.add(root);   // (the clone's materials are the glTF ones, shared: Bg makes its own per mesh)
  const b = new Bg({ group: root }, { parser: src.parser, animations: src.animations, scene: src.node.clone(true) }, { at: [0, 0, 0], k: 1, fog: true });
  hideAll(b, 'g3_j3', true); hideAll(b, 'g3_j9', true); hideAll(b, 'g3_j11', true);
  p = { bg: b, root, hov: false, q: { plate: b.play(3, 0, 2, true, false), ring: b.play(3, 0, 4, true, false), flash: b.play(3, 0, 9, true, false) } };
  seek(b, p.q.ring, 49); seek(b, p.q.flash, 10);
  plates.set(btn, p); return p;
}
function hover(p, on) {
  if (p.hov === on) return; p.hov = on; const b = p.bg, q = p.q;
  if (on) {   // mn_80229F60
    seek(b, q.plate, 50 + (q.plate.t - 0)); seek(b, q.ring, 50 + (q.ring.t - 0));
    seek(b, q.flash, 0); hideAll(b, 'g3_j9', false);
  } else {    // mn_8022A440
    seek(b, q.plate, q.plate.t - 50 + 0); seek(b, q.ring, 0);
  }
}

let acc = 0;
export function menu3dFrame(dt, open) {
  if (!ready) return;
  const cv = R.domElement;
  if (!open) { if (cv.style.display !== 'none') cv.style.display = 'none'; return; }
  if (cv.style.display === 'none') { cv.style.display = ''; }
  const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(w * pr) || cv.height !== Math.round(h * pr)) { R.setPixelRatio(pr); R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  // the visible list buttons get plates; the rest are hidden
  const btns = [...document.querySelectorAll('#overlay .mm-modes > button')].filter(b => b.offsetParent);
  for (const [b, p] of plates) p.root.visible = btns.includes(b);
  const hh = (cam.position.z - Z) * Math.tan(cam.fov * Math.PI / 360), hw = hh * cam.aspect;
  const groups = new Map();
  for (const b of btns) { const g = b.parentElement; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(b); }
  for (const list of groups.values()) {
    // the hovered one: under the pointer or focused; else the last one that was (Melee's cursor stays where it was left); else the picked one
    const now = list.find(b => b.matches(':hover') || b.matches(':focus-visible'));
    const g = list[0].parentElement; if (now) lastHov.set(g, now);
    const act = now || (list.includes(lastHov.get(g)) ? lastHov.get(g) : null) || list.find(b => b.getAttribute('aria-pressed') === 'true');
    for (const b of list) {
      const p = plateFor(b), r = b.getBoundingClientRect();
      const x0 = (r.left / w * 2 - 1) * hw, x1 = (r.right / w * 2 - 1) * hw, y0 = (1 - r.bottom / h * 2) * hh, y1 = (1 - r.top / h * 2) * hh;
      const sy = (y1 - y0) / (PLATE[3] - PLATE[2]), sx = Math.min(sy, (x1 - x0) / (PLATE[1] - PLATE[0]));   // Melee's proportions, as tall as the button, from its left edge
      p.root.scale.set(sx, sy, sx);
      p.root.position.set(x0 - PLATE[0] * sx, y0 - PLATE[2] * sy, Z);
      hover(p, b === act); b.classList.toggle('mm-hov', b === act);   // (its text turns black on the lit plate, as Melee's label does)
    }
  }
  acc = Math.min(acc + dt, 0.1);
  while (acc >= 1 / 60) {
    acc -= 1 / 60;
    bg.tick();
    range(bg, bg.p4, [0, 799, 0]);
    const p = bg.p41; range(bg, p, p.enter ? [0, 99, -0.1] : [100, 199, 100]);
    if (p.enter && p.t >= 99) { p.enter = false; seek(bg, p, 100); }
    for (const pl of plates.values()) {
      if (!pl.root.visible) continue;
      const b = pl.bg, q = pl.q; b.tick();
      range(b, q.plate, pl.hov ? [50, 99, 50] : [0, 49, 0]);
      range(b, q.ring, pl.hov ? [50, 250, 50] : [0, 49, -0.1]);
      if (q.flash.t >= 10 && !b.hidden['g3_j9']) hideAll(b, 'g3_j9', true);
      else if (q.flash.t > 10) seek(b, q.flash, 10);
    }
  }
  R.render(sc, cam);
}
