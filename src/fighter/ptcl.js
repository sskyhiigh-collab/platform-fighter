// Melee's particle system (sysdolphin baselib: particle.c, generator.c, psappsrt.c, psdisp.c, psdisptev.c), ported to
// three.js. The banks come from tools/melee-rip/mptcl.py (models/effects/ptcl-<code>.json + .png): a bank's generators
// (HSD_PSCmdList: emitter shape, counts, physics, and the particle command bytes) and its texture groups in one atlas.
//   Generators (generator.c): each frame a generator adds `random` (or random * Randf) to its count and emits that many
//     particles from its shape (point / disc / cone / line / tornado / rect / sphere), until its genLife runs out. One
//     attached to a joint (hsd_8039EFAC, type 0x100) follows it (0x200 position, 0x400 rotation, 0x800 / 0x1000 its AppSRT).
//   Particles (particle.c hsd_8039930C): each frame their colour / size / rotation tweens step, their command list runs
//     when its wait ends (position, velocity, size, colours, texture frames, children, loops), then physics (gravity,
//     friction, or the tornado's spiral) and the life count.
//   Drawing (psdisp.c): camera-facing quads (a diamond of the camera's right +- up, size half-wide), turned by `rotate`,
//     or along the screen velocity (Trail / DirVec); Trail stretches the quad back one frame of motion. Colour as the TEV
//     stages combine it (psdisptev.c): env + (prim - env) * texture, env 0 unless PrimEnv; blend normal or additive
//     ((kind >> 22) & 3); alpha compare (aCmp); depth written only for TexEdge particles. No fighter bank's particle sets
//     DispLighting or DispFog (and particle.c's particleFog is never set: no fog), so neither is drawn here.
// Space: particles live in Melee units in a frame `fr` fixed when their generator spawns (the fighter's model frame turned
// so Melee's +x is the fighter's forward: see efspawn.js); fr maps them to the world. Visual only: none spawn during a
// rollback re-run (isQuiet), and none are part of the rollback state.
import * as THREE from 'three';
import { scene, camera } from '../core/renderer.js';

const DIR = 'models/effects/';
export const BANK_CODES = { 0: 'Co', 1: 'Mr', 2: 'Ss', 3: 'Fx', 4: 'Ca', 7: 'Pk', 11: 'Pr', 16: 'Ms', 17: 'Zd', 18: 'Lg', 19: 'Gn' };
const BANKS = [];   // index -> { first, gens: [cmdlist], tex: [group], texture, meshes }
const Randf = Math.random;
// kind bits (psstructs.h HSD_ParticleKind)
const K_GRAV = 1, K_FRIC = 2, Tornado = 4, TexEdge = 8, ComTLUT = 0x10, MirrorS = 0x20, MirrorT = 0x40, PrimEnv = 0x80,
  TexInterpNear = 0x200, DispTexture = 0x400, TexFlipS = 1 << 18, TexFlipT = 1 << 19, Trail = 1 << 20, DirVec = 1 << 21,
  DispPoint = 1 << 30;

// ---------- banks ----------
export function ptclLoad(bank) {
  if (BANKS[bank] !== undefined || !BANK_CODES[bank]) return;
  BANKS[bank] = null;
  const code = BANK_CODES[bank];
  fetch(DIR + 'ptcl-' + code + '.json').then(r => r.json()).then(j => {
    const gens = j.gens.map(g => g && {
      type: g[0], texGroup: g[1], genLife: g[2], life: g[3], kind: g[4] >>> 0, grav: g[5], fric: g[6], vx: g[7], vy: g[8], vz: g[9],
      radius: g[10], angle: g[11], random: g[12], size: g[13], p1: g[14], p2: g[15], p3: g[16],
      cmd: Uint8Array.from(atob(g[17]), c => c.charCodeAt(0)),
    });
    const B = { first: j.first, n: j.gens.length, gens, tex: j.tex, aw: j.aw, ah: j.ah, texture: null, meshes: [] };
    new THREE.TextureLoader().load(DIR + 'ptcl-' + code + '.png', t => {
      t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
      B.texture = t; for (const m of B.meshes) m.material.uniforms.map.value = t;
    });
    BANKS[bank] = B;
  }).catch(() => console.info('particle bank ' + code + ' not loaded'));
}
const cmdOf = (bank, idx) => { const B = BANKS[bank]; if (!B) return null; const i = idx - B.first; return i >= 0 && i < B.n ? B.gens[i] : null; };
const texGroupOf = (bank, tg) => { const B = BANKS[bank]; return B && B.tex[tg] || null; };

// ---------- frames (Melee space -> world) ----------
export function makeFrame(m) {   // m: THREE.Matrix4 (Melee units to world)
  const s = new THREE.Vector3().setFromMatrixScale(m).x;
  return { m: m.clone(), mi: m.clone().invert(), s };
}
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
// a joint's world matrix in the frame's Melee space
function jobjMtx(fr, jobj, out) { jobj.updateWorldMatrix(true, false); return out.multiplyMatrices(fr.mi, jobj.matrixWorld); }

// ---------- AppSRT (psappsrt.c) ----------
const newSRT = (status, idnum) => ({ gp: null, translate: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], status, usedCount: 1, xA2: 0, idnum, mm: new THREE.Matrix4() });
const attachP = (pp, srt) => { if (!srt || !pp || pp.appsrt) return -1; pp.appsrt = srt; return ++srt.usedCount; };
const attachG = (gp, srt) => { if (!srt || !gp || gp.appsrt) return -1; gp.appsrt = srt; return ++srt.usedCount; };
function removeP(pp) { const s = pp.appsrt; if (!s) return -1; const c = --s.usedCount; pp.appsrt = null; return c; }
function removeG(gp) { const s = gp.appsrt; if (!s) return -1; if (s.gp === gp) s.gp = null; const c = --s.usedCount; gp.appsrt = null; return c; }
export const addGenSRT = (gp, status) => (gp.appsrt = newSRT(status, gp.idnum));
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _t = new THREE.Vector3(), _s = new THREE.Vector3();
function srtMtx(s, out) {   // HSD_MtxSRT: scale, Euler XYZ (Rz Ry Rx), translate
  _e.set(s.rot[0], s.rot[1], s.rot[2], 'ZYX'); _q.setFromEuler(_e);
  return out.compose(_t.fromArray(s.translate), _q, _s.fromArray(s.scale));
}

// ---------- particles (particle.c) ----------
const heads = Array(16).fill(null);   // hsd_804D0908: one list per linkNo
let idCounter = 0x100;
const newID = () => { idCounter = (idCounter + 1) & 0xFFFF; if (idCounter < 256) idCounter = 256; return idCounter; };
const pointJ = Array(8).fill(null);   // psPointJObj: positions in Melee space
function genParticle(headObj, linkNo, bank, kind, texGroup, list, life, palflag, x, y, z, vx, vy, vz, size, grav, fric, gp, interp) {
  const pp = {
    next: null, kind: kind >>> 0, bank, texGroup, poseNum: 0, palNum: 0xFF, sizeCount: 0, primColCount: 0, envColCount: 0,
    primCol: [255, 255, 255, 255], envCol: [0, 0, 0, 0], cmdWait: list ? 1 : 0, loopCount: 0, linkNo, idnum: gp ? gp.idnum : newID(),
    cmdList: list, cmdPtr: 0, cmdMarkPtr: 0, cmdLoopPtr: 0, life: life + 1, vel: [vx, vy, vz], grav, fric, pos: [x, y, z], size, rotate: 0,
    aCmpCount: 0, aCmpMode: 0x33, aCmpParam1: 1, aCmpParam2: 0xFF, pJObjOfs: 0, matColCount: 0, ambColCount: 0, rotateCount: 0,
    sizeTarget: 0, rotateTarget: 0, primColRemain: 0, envColRemain: 0, primColTarget: [255, 255, 255, 255], envColTarget: [0, 0, 0, 0],
    matColRemain: 0, ambColRemain: 0, aCmpRemain: 0, aCmpParam1Target: 0, aCmpParam2Target: 0, matRGB: 255, matA: 255, ambRGB: 255, ambA: 255,
    matRGBTarget: 0, matATarget: 0, ambRGBTarget: 0, ambATarget: 0, trail: 1, gen: gp, appsrt: null, userdata: null, callback: null,
    fr: gp ? gp.fr : null,
  };
  if (gp && gp.appsrt) attachP(pp, gp.appsrt);
  if (headObj == null) { pp.next = heads[linkNo]; heads[linkNo] = pp; }
  else { pp.next = headObj.next; headObj.next = pp; }   // &pp->next of the parent
  if (palflag) pp.kind |= ComTLUT;
  if (gp) { gp.numChild++; if (gp.hookCreate) gp.hookCreate(pp); }
  if (interp) step(pp, null);
  return pp;
}
function spawnChild(pp, idx, inheritVel) {
  const linkNo = pp.linkNo, bank = pp.bank;
  const cl = cmdOf(bank, idx); if (linkNo >= 8 || !cl) return null;
  const tg = texGroupOf(bank, cl.texGroup);
  const c = genParticle(pp, linkNo, bank, cl.kind, cl.texGroup, cl.cmd, cl.life, tg ? tg.palflag | 0 : 0, 0, 0, 0, cl.vx, cl.vy, cl.vz, cl.size, cl.grav, cl.fric, null, false);
  c.fr = pp.fr;
  c.idnum = pp.idnum; c.gen = pp.gen; if (pp.gen) pp.gen.numChild++;
  attachP(c, pp.appsrt);
  c.pos = pp.pos.slice();
  if (inheritVel) c.vel = pp.vel.slice();
  step(c, pp);
  return c;
}
function spawnChildGen(pp, idx, flags) {
  const g = genCreate(pp.linkNo, pp.bank, idx, pp.fr); if (!g) return;
  g.idnum = pp.idnum;
  if (pp.gen) g.jobj = pp.gen.jobj;
  g.type |= 0x100;
  if (pp.gen) { g.type |= pp.gen.type & 0x1E00; if (g.kind & (1 << 17)) g.type &= ~(1 << 9); }
  if (pp.appsrt) attachG(g, pp.appsrt);
  if (flags != null) { g.kind = ((g.kind & 0xF1FFFFFF) | ((flags & 7) << 25)) >>> 0; }
  if (pp.appsrt) {
    if (!g.appsrt) return;
    if (g.appsrt === pp.appsrt) g.pos = pp.pos.slice(); else g.appsrt.translate = pp.appsrt.translate.slice();
  } else if (g.appsrt) g.appsrt.translate = pp.pos.slice();
  else g.pos = pp.pos.slice();
}
const lerpCol = (cur, tgt, remain, count) => {   // the countdown tween, as the commands bake it ((remain << 16) / count)
  const st = ((remain << 16) / count) | 0;
  for (let i = 0; i < 4; i++) cur[i] = (((tgt[i] << 16) + st * (cur[i] - tgt[i])) >> 16) & 0xFF;
};
const clamp255 = v => v < 0 ? 0 : v > 255 ? 255 : v;
const dv = new DataView(new ArrayBuffer(4));
function rf(L, p) { dv.setUint8(0, L[p]); dv.setUint8(1, L[p + 1]); dv.setUint8(2, L[p + 2]); dv.setUint8(3, L[p + 3]); return dv.getFloat32(0); }
function velCone(pp, angle) {   // hsd_80398F8C: a random direction `angle` off the velocity, same speed
  let [vx, vy, vz] = pp.vel;
  const az = Math.abs(vz) < 1.1754944e-38 ? (vy >= 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(vy, vz);
  const sa = Math.sin(az), ca = Math.cos(az);
  const tmp = vy * sa + vz * ca;
  const el = Math.abs(tmp) < 1.1754944e-38 ? (vx >= 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(vx, tmp);
  const se = Math.sin(el), ce = Math.cos(el);
  const mag = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const ra = Math.PI * Randf() * 2, sang = mag * Math.sin(angle), cr = sang * Math.cos(ra), sr = sang * Math.sin(ra), cang = mag * Math.cos(angle);
  pp.vel[0] = cr * ce + cang * se;
  pp.vel[1] = ce * (cang * sa) + (se * (-cr * sa) + sr * ca);
  pp.vel[2] = ce * (cang * ca) + (se * (-cr * ca) - sr * sa);
}
function enableTex(pp) { const tg = texGroupOf(pp.bank, pp.texGroup); if (tg && tg.rects[pp.poseNum]) pp.kind |= DispTexture; }
// one particle's frame; returns the next particle in its list (hsd_8039930C)
function step(pp, prev) {
  if (pp.kind & 0x800) return pp.next;
  if (pp.sizeCount) { pp.size += (pp.sizeTarget - pp.size) / pp.sizeCount; pp.sizeCount--; }
  if (pp.primColCount && --pp.primColRemain <= 0) { pp.primColCount = 0; pp.primCol = pp.primColTarget.slice(); }
  if (pp.envColCount && --pp.envColRemain <= 0) { pp.envColCount = 0; pp.envCol = pp.envColTarget.slice(); }
  if (pp.matColCount && --pp.matColRemain <= 0) { pp.matColCount = 0; pp.matRGB = pp.matRGBTarget; pp.matA = pp.matATarget; }
  if (pp.ambColCount && --pp.ambColRemain <= 0) { pp.ambColCount = 0; pp.ambRGB = pp.ambRGBTarget; pp.ambA = pp.ambATarget; }
  if (pp.aCmpCount && --pp.aCmpRemain <= 0) { pp.aCmpCount = 0; pp.aCmpParam1 = pp.aCmpParam1Target; pp.aCmpParam2 = pp.aCmpParam2Target; }
  if (pp.rotateCount) { pp.rotate += (pp.rotateTarget - pp.rotate) / pp.rotateCount; pp.rotateCount--; }
  if (pp.cmdWait && --pp.cmdWait === 0) {
    let operand = 0; const L = pp.cmdList; let pc = pp.cmdPtr, kill = false;
    for (let guard = 0; guard < 4096; guard++) {
      if (pc >= L.length) { pp.life = 1; break; }
      const op = L[pc++];
      if (op < 0x80) {
        operand = op & 0x1F; if (op & 0x20) operand = (operand << 8) + L[pc++];
        if ((op & 0xC0) === 0x40) { pp.poseNum = L[pc++]; enableTex(pp); }
      } else {
        operand = 0;
        let cls = op & 0xF8;
        if (cls > 0x98) { cls = op & 0xF0; if (cls !== 0xC0 && cls !== 0xD0) cls = op; }
        const cnt = () => { let c = L[pc++]; if (c & 0x80) c = ((c & 0x7F) << 8) + L[pc++]; return c; };
        const F = () => { const v = rf(L, pc); pc += 4; return v; };
        switch (cls) {
          case 0x80: if (op & 1) pp.pos[0] = F(); if (op & 2) pp.pos[1] = F(); if (op & 4) pp.pos[2] = F(); break;
          case 0x88: if (op & 1) pp.pos[0] += F(); if (op & 2) pp.pos[1] += F(); if (op & 4) pp.pos[2] += F(); break;
          case 0x90: if (op & 1) pp.vel[0] = F(); if (op & 2) pp.vel[1] = F(); if (op & 4) pp.vel[2] = F(); break;
          case 0x98: if (op & 1) pp.vel[0] += F(); if (op & 2) pp.vel[1] += F(); if (op & 4) pp.vel[2] += F(); break;
          case 0xA0: pp.sizeCount = cnt(); pp.sizeTarget = F(); if (!pp.sizeCount) pp.size = pp.sizeTarget; break;
          case 0xA1: pp.kind &= ~DispTexture; break;
          case 0xA2: pp.grav = F(); if (pp.grav === 0) pp.kind &= ~K_GRAV; else pp.kind |= K_GRAV; break;
          case 0xA3: pp.fric = F(); if (pp.fric === 1) pp.kind &= ~K_FRIC; else pp.kind |= K_FRIC; break;
          case 0xA4: { const i = (L[pc] << 8) + L[pc + 1]; pc += 2; spawnChild(pp, i, false); break; }
          case 0xF1: { const i = (L[pc] << 8) + L[pc + 1]; pc += 2; spawnChild(pp, i, false); break; }   // ptclref remap: efAsync loads the effect banks with no remap table (ref NULL), so the index is direct
          case 0xA5: { const i = (L[pc] << 8) + L[pc + 1]; pc += 2; spawnChildGen(pp, i, null); break; }
          case 0xEF: case 0xF0: { const i = (L[pc] << 8) + L[pc + 1], fl = L[pc + 2]; pc += 3; spawnChildGen(pp, i, fl); break; }
          case 0xA6: { const b = (L[pc] << 8) + L[pc + 1], r = (L[pc + 2] << 8) + L[pc + 3]; pc += 4; pp.life = b + ((r * Randf()) | 0); break; }
          case 0xA7: { const th = L[pc++]; if (th >= ((100 * Randf()) | 0)) { pp.life = 1; kill = true; } break; }
          case 0xA8: { let f = F(); pp.pos[0] += 2 * f * Randf() - f; f = F(); pp.pos[1] += 2 * f * Randf() - f; f = F(); pp.pos[2] += 2 * f * Randf() - f; break; }
          case 0xA9: velCone(pp, F()); break;
          case 0xAA: { let i = (L[pc] << 8) + L[pc + 1]; const r = (L[pc + 2] << 8) + L[pc + 3]; pc += 4; i += (r * Randf()) | 0; spawnChild(pp, i, false); break; }
          case 0xAB: { const s = F(); pp.vel[0] *= s; pp.vel[1] *= s; pp.vel[2] *= s; break; }
          case 0xAC: { pp.sizeCount = cnt(); pp.sizeTarget = F(); const r = F(); pp.sizeTarget += r * Randf(); if (!pp.sizeCount) pp.size = pp.sizeTarget; break; }
          case 0xAD: pp.kind |= PrimEnv; break;
          case 0xAE: pp.kind &= ~(MirrorS | MirrorT); break;
          case 0xAF: pp.kind &= ~MirrorT; pp.kind |= MirrorS; break;
          case 0xB0: pp.kind &= ~MirrorS; pp.kind |= MirrorT; break;
          case 0xB1: pp.kind |= MirrorS | MirrorT; break;
          case 0xB2: {   // bake the AppSRT into the position and drop it
            const s = pp.appsrt; if (!s || s.xA2) break;
            if (s.gp) genFollow(s.gp, true);
            srtMtx(s, s.mm); _v.fromArray(pp.pos).applyMatrix4(s.mm); pp.pos = [_v.x, _v.y, _v.z]; removeP(pp); break;
          }
          case 0xB3: {
            if (pp.aCmpCount) { const st = ((pp.aCmpRemain << 16) / pp.aCmpCount) | 0; pp.aCmpParam1 = (((pp.aCmpParam1Target << 16) + st * (pp.aCmpParam1 - pp.aCmpParam1Target)) >> 16) & 0xFF; pp.aCmpParam2 = (((pp.aCmpParam2Target << 16) + st * (pp.aCmpParam2 - pp.aCmpParam2Target)) >> 16) & 0xFF; }
            pp.aCmpCount = cnt(); pp.aCmpMode = L[pc++]; pp.aCmpParam1Target = L[pc]; pp.aCmpParam2Target = L[pc + 1]; pc += 2;
            if (!pp.aCmpCount) { pp.aCmpParam1 = pp.aCmpParam1Target; pp.aCmpParam2 = pp.aCmpParam2Target; pp.aCmpRemain = 0; } else pp.aCmpRemain = pp.aCmpCount;
            break;
          }
          case 0xB4: pp.kind |= TexInterpNear; break;
          case 0xB5: pp.kind &= ~TexInterpNear; break;
          case 0xB6: pp.rotateCount = cnt(); pp.rotateTarget += F(); if (!pp.rotateCount) pp.rotate = pp.rotateTarget; break;
          case 0xB7: {   // aim the velocity at a point joint, same speed
            const j = pointJ[L[pc++] + pp.pJObjOfs]; if (!j) break;
            const sp = Math.hypot(pp.vel[0], pp.vel[1], pp.vel[2]), dx = j[0] - pp.pos[0], dy = j[1] - pp.pos[1], dz = j[2] - pp.pos[2], d = Math.hypot(dx, dy, dz);
            if (d === 0) break; const k = sp / d; pp.vel = [dx * k, dy * k, dz * k]; break;
          }
          case 0xB8: {   // pulled toward a point joint (applyForceJObj on the particle): dies within range
            const idx = L[pc++] + pp.pJObjOfs, force = F(), range = F(), j = pointJ[idx];
            if (!j || range < 0) break;
            const dx = j[0] - pp.pos[0], dy = j[1] - pp.pos[1], dz = j[2] - pp.pos[2], d2 = dx * dx + dy * dy + dz * dz;
            if (d2 <= range * range) { pp.life = 1; kill = true; break; }
            if (d2) { const k = force / d2; pp.vel[0] += k * dx; pp.vel[1] += k * dy; pp.vel[2] += k * dz; }
            break;
          }
          case 0xB9: case 0xF2: { const i = (L[pc] << 8) + L[pc + 1]; pc += 2; spawnChild(pp, i, true); break; }
          case 0xBA: case 0xBB: case 0xE0: {
            const P = cls !== 0xBB, E = cls !== 0xBA;
            if (P && pp.primColCount) lerpCol(pp.primCol, pp.primColTarget, pp.primColRemain, pp.primColCount);
            if (E && pp.envColCount) lerpCol(pp.envCol, pp.envColTarget, pp.envColRemain, pp.envColCount);
            for (let c = 0; c < 4; c++) {
              const r = Randf(), d = (L[pc++] << 24 >> 24) * 2 * r;
              if (P) pp.primColTarget[c] = clamp255(pp.primColTarget[c] + d) | 0;
              if (E) pp.envColTarget[c] = clamp255(pp.envColTarget[c] + d) | 0;
            }
            if (P) { if (!pp.primColCount) pp.primCol = pp.primColTarget.slice(); else pp.primColRemain = pp.primColCount; }
            if (E) { if (!pp.envColCount) pp.envCol = pp.envColTarget.slice(); else pp.envColRemain = pp.envColCount; }
            break;
          }
          case 0xBC: { pp.poseNum = L[pc++]; const r = L[pc++]; pp.poseNum = (r * Randf() + pp.poseNum) & 0xFF; enableTex(pp); break; }
          case 0xBD: {
            let b = F(); const r = F(); b += r * Randf();
            const m = Math.hypot(pp.vel[0], pp.vel[1], pp.vel[2]);
            if (m > 1e-10) { b /= m; pp.vel[0] *= b; pp.vel[1] *= b; pp.vel[2] *= b; }
            break;
          }
          case 0xBE: pp.vel[0] *= F(); pp.vel[1] *= F(); pp.vel[2] *= F(); break;
          case 0xBF: { const i = L[pc++]; pp.kind |= (((i + pp.pJObjOfs) & 7) << 12) | 0x8000; break; }
          case 0xC0: case 0xD0: {
            const isP = cls === 0xC0, cur = isP ? pp.primCol : pp.envCol, tgt = isP ? pp.primColTarget : pp.envColTarget;
            const c0 = isP ? pp.primColCount : pp.envColCount, r0 = isP ? pp.primColRemain : pp.envColRemain;
            if (c0) lerpCol(cur, tgt, r0, c0);
            const n = cnt(); const T = cur.slice();
            if (op & 1) T[0] = L[pc++]; if (op & 2) T[1] = L[pc++]; if (op & 4) T[2] = L[pc++]; if (op & 8) T[3] = L[pc++];
            if (isP) { pp.primColCount = n; pp.primColTarget = T; if (!n) { pp.primCol = T.slice(); pp.primColRemain = 0; } else pp.primColRemain = n; }
            else { pp.envColCount = n; pp.envColTarget = T; if (!n) { pp.envCol = T.slice(); pp.envColRemain = 0; } else pp.envColRemain = n; }
            break;
          }
          case 0xE9: {
            if (pp.primColCount) lerpCol(pp.primCol, pp.primColTarget, pp.primColRemain, pp.primColCount);
            if (pp.envColCount) lerpCol(pp.envCol, pp.envColTarget, pp.envColRemain, pp.envColCount);
            const fl = L[pc++], tm = L[pc++];
            const sc = tm ? ((((tm + 1) * Randf()) | 0) / tm) : Randf();
            for (let c = 0; c < 4; c++) {
              if (!(fl & (1 << c))) continue;
              const d8 = L[pc++] << 24 >> 24;
              const d = c < 3 ? sc * d8 * 2 : (d8 * 2 * (((tm + 1) * Randf()) | 0)) / tm;
              if (fl & 0x10) pp.primColTarget[c] = clamp255(pp.primColTarget[c] + d) | 0;
              if (fl & 0x20) pp.envColTarget[c] = clamp255(pp.envColTarget[c] + d) | 0;
            }
            if (!pp.primColCount) pp.primCol = pp.primColTarget.slice(); pp.primColRemain = pp.primColCount;
            if (!pp.envColCount) pp.envCol = pp.envColTarget.slice(); pp.envColRemain = pp.envColCount;
            break;
          }
          case 0xE1: pc++; pp.callback = null; break;   // psCallback: particle.c's table is never set (NULL), so none run
          case 0xEC: { const i = L[pc++]; const v = F(); if (pp.userdata) pp.userdata[i] = v; break; }
          case 0xE2: pp.kind |= TexEdge; break;
          case 0xE3: pp.palNum = L[pc++]; break;
          case 0xE4: case 0xE5: {
            const bit = cls === 0xE4 ? TexFlipS : TexFlipT, m = L[pc++] & 3;
            if (m === 0) pp.kind &= ~bit; else if (m === 1) pp.kind |= bit; else if (m === 2) pp.kind ^= bit; else if (Randf() < 0.5) pp.kind &= ~bit; else pp.kind |= bit;
            break;
          }
          case 0xE6: pp.kind |= DirVec; break;
          case 0xE7: pp.kind &= ~DirVec; break;
          case 0xE8: { const t = F(); if (t < 0) pp.kind &= ~Trail; else { pp.kind |= Trail; pp.trail = t; } break; }
          case 0xEA: case 0xEB: {
            const isM = cls === 0xEA;
            if (isM && pp.matColCount) { const st = ((pp.matColRemain << 16) / pp.matColCount) | 0; pp.matRGB = (((pp.matRGBTarget << 16) + st * (pp.matRGB - pp.matRGBTarget)) >> 16) & 0xFF; pp.matA = (((pp.matATarget << 16) + st * (pp.matA - pp.matATarget)) >> 16) & 0xFF; }
            if (!isM && pp.ambColCount) { const st = ((pp.ambColRemain << 16) / pp.ambColCount) | 0; pp.ambRGB = (((pp.ambRGBTarget << 16) + st * (pp.ambRGB - pp.ambRGBTarget)) >> 16) & 0xFF; pp.ambA = (((pp.ambATarget << 16) + st * (pp.ambA - pp.ambATarget)) >> 16) & 0xFF; }
            const n = cnt(), fl = L[pc++];
            if (isM) { pp.matColCount = n; pp.matRGBTarget = pp.matRGB; if (fl & 1) pp.matRGBTarget = L[pc++]; if (fl & 8) pp.matATarget = L[pc++]; if (!n) { pp.matRGB = pp.matRGBTarget; pp.matColRemain = 0; } else pp.matColRemain = n; }
            else { pp.ambColCount = n; pp.ambRGBTarget = pp.ambRGB; if (fl & 1) pp.ambRGBTarget = L[pc++]; if (fl & 8) pp.ambATarget = L[pc++]; if (!n) { pp.ambRGB = pp.ambRGBTarget; pp.ambColRemain = 0; } else pp.ambColRemain = n; }
            break;
          }
          case 0xED: {
            let b = F(); const r = F(), tm = L[pc++];
            b += tm ? r * (((tm + 1) * Randf()) | 0) / tm : r * Randf();
            pp.rotateTarget += b; pp.rotate += b; break;
          }
          case 0xFA: pp.loopCount = L[pc++]; pp.cmdLoopPtr = pc; break;
          case 0xFB: if (--pp.loopCount > 0) pc = pp.cmdLoopPtr; else pp.loopCount = 0; break;
          case 0xFC: pp.cmdMarkPtr = pc; break;
          case 0xFD: pc = pp.cmdMarkPtr; break;
          case 0xFE: case 0xFF: pp.life = 1; kill = true; break;
        }
      }
      if (kill || operand) break;
    }
    pp.cmdPtr = pc; pp.cmdWait = kill ? 0 : operand;
  }
  if (--pp.life <= 0) return killParticle(pp, prev);
  if (pp.kind & Tornado) {
    const gp = pp.gen; if (!gp) return killParticle(pp, prev);
    const sA = Math.sin(pp.grav), sB = Math.sin(pp.fric), cA = Math.cos(pp.grav), cB = Math.cos(pp.fric);
    pp.vel[2] += gp.aux.tvel || 0;
    let R = Math.abs(gp.radius); R += pp.vel[2] * Math.tan(Math.abs(gp.angle)); R *= pp.vel[1];
    pp.vel[0] += gp.grav;
    const d = R * Math.cos(pp.vel[0]), e = R * Math.sin(pp.vel[0]), nd = -d, vz = pp.vel[2];
    pp.pos[0] = gp.pos[0] + (d * cB + vz * sB);
    pp.pos[1] = gp.pos[1] + (cB * (vz * sA) + (sB * (nd * sA) + e * cA));
    pp.pos[2] = gp.pos[2] + (cB * (vz * cA) + (sB * (nd * cA) - e * sA));
  } else {
    if (pp.kind & K_GRAV) pp.vel[1] -= pp.grav;
    if (pp.kind & K_FRIC) { pp.vel[0] *= pp.fric; pp.vel[1] *= pp.fric; pp.vel[2] *= pp.fric; }
    pp.pos[0] += pp.vel[0]; pp.pos[1] += pp.vel[1]; pp.pos[2] += pp.vel[2];
  }
  if (pp.kind & 0x8000) pointJ[(pp.kind & 0x7000) >> 12] = pp.pos.slice();
  return pp.next;
}
function unlink(pp, prev) { if (prev == null) heads[pp.linkNo] = pp.next; else prev.next = pp.next; }
function killParticle(pp, prev) {
  if (pp.gen && pp.gen.hookDelete) pp.gen.hookDelete(pp);
  unlink(pp, prev);
  if (pp.gen) pp.gen.numChild--;
  if (pp.appsrt) removeP(pp);
  if (pp.kind & 0x8000) pointJ[(pp.kind >> 12) & 7] = null;
  pp.dead = true;
  return pp.next;
}
function stepParticles() {   // hsd_8039CEAC
  for (let i = 0; i < 16; i++) {
    let cur = heads[i], prev = null;
    while (cur) {
      const nx = step(cur, prev);
      if (!cur.dead) prev = cur;
      cur = nx;
    }
  }
}

// ---------- generators (generator.c) ----------
let gens = null;   // hsd_804D78FC: the list head (singly linked)
const onceList = [];   // hsd_804D78F4: generators that take their joint's place once, then let go (static particle joints)
// hsd_8039F05C: a generator from a bank's cmd list, at the frame's origin
export function genCreate(linkNo, bank, idx, fr) {
  ptclLoad(bank);
  const c = cmdOf(bank, idx); if (!c || linkNo >= 8 || !fr) return null;
  const g = {
    next: null, kind: c.kind >>> 0, random: c.random, count: 0, jobj: null, genLife: c.genLife, type: c.type, bank, linkNo,
    texGroup: c.texGroup, idnum: newID(), life: c.life, cmd: c.cmd, pos: [0, 0, 0], vel: [c.vx, c.vy, c.vz], grav: c.grav,
    fric: c.fric, size: c.size, radius: c.radius, angle: c.angle, numChild: 0, appsrt: null, aux: {}, fr, hookCreate: null, hookDelete: null,
  };
  if (g.kind & 0x100) g.count = g.random < 0 ? (1 + g.random > 1.1920929e-7 ? 1 : 0) : 0.9999999;
  else g.count = g.random < 0 ? 0 : Randf();
  const tg = texGroupOf(bank, g.texGroup); if (tg && tg.palflag) g.kind |= ComTLUT;
  switch (g.type & 0xF) {
    case 0: case 3: case 4: case 6: case 7:
      if (c.p1 === 0 && c.p2 === 0) { g.aux.min = 0; g.aux.max = 6.2831855; } else { g.aux.min = c.p1; g.aux.max = c.p2; }
      if ((g.type & 0xF) >= 6) g.aux.height = c.p3;
      break;
    case 1: g.aux.line = [c.p1, c.p2, c.p3]; break;
    case 5: g.aux.rect = { x: c.p1, y: c.p2, z: c.p3, m: [c.p1, 0, 0, 0, c.p2, 0, 0, 0, c.p3], flag: (c.p1 < 0 ? 1 : 0) | (c.p2 < 0 ? 2 : 0) | (c.p3 < 0 ? 4 : 0) }; break;
    case 8: {   // aux is a union: the sphere's speed / latRange sit where rect.x / cone.height are read in hsd_8039DAD4
      g.aux.rx = Math.hypot(g.vel[0], g.vel[1], g.vel[2]); g.aux.height = c.p1;
      if (g.aux.height < 0) { g.aux.height = -g.aux.height; g.aux.rx = -g.aux.rx; }
      break;
    }
  }
  if (g.kind & 0x20000) { g.type |= 0x800; addGenSRT(g, 0); g.appsrt.xA2 = 1; g.appsrt.gp = g; }
  if (bank === 0 && (idx === 0x96 || idx === 0x97 || idx === 0x98 || idx === 0x21B)) g.hookCreate = ownSRT;   // efLib_Cb_PtclAppSRTHook
  // insert (hsd_8039D9C8): after the head, or after the one being stepped
  if (!gens) gens = g; else if (iterPrev && iterPrev.next) { g.next = iterPrev.next.next; iterPrev.next.next = g; } else { g.next = gens.next; gens.next = g; }
  return g;
}
function ownSRT(pp) {   // efLib_Cb_ParticleRender: the particle takes its own copy of the generator's AppSRT
  const s = pp.appsrt; if (!s) return;
  removeP(pp); const n = newSRT(1, pp.idnum); n.usedCount = 1; n.translate = s.translate.slice(); n.rot = s.rot.slice(); n.scale = s.scale.slice(); pp.appsrt = n;
}
// hsd_8039EFAC: on a joint (an Object3D): position, rotation, AppSRT follow it
export function genAttach(linkNo, bank, idx, jobj, fr) {
  const g = genCreate(linkNo, bank, idx, fr); if (!g) return null;
  g.jobj = jobj; g.type |= (g.kind & 0x20000) ? 0x500 : 0x700;
  return g;
}
export function genAttachOnce(linkNo, bank, idx, jobj, fr) {   // hsd_8039F6CC
  const g = genAttach(linkNo, bank, idx, jobj, fr); if (g) onceList.push(g); return g;
}
const _jm = new THREE.Matrix4(), _c0 = new THREE.Vector3(), _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3();
function genFollow(g, rotate) {   // hsd_8039D214 (and hsd_8039D71C with rotate: the velocity / line turned by the joint)
  if (!(g.type & 0x100) || !g.jobj) return;
  jobjMtx(g.fr, g.jobj, _jm); const e = _jm.elements;
  if (g.type & 0x200) g.pos = [e[12], e[13], e[14]];
  if (g.type & 0x800 && g.appsrt && g.appsrt.gp === g) g.appsrt.translate = [e[12], e[13], e[14]];
  if (g.type & 0x1000 && g.appsrt && g.appsrt.gp === g) { _s.setFromMatrixScale(_jm); g.appsrt.scale = [_s.x, _s.y, _s.z]; }
  if (!rotate) return;
  _c0.set(e[0], e[1], e[2]).normalize(); _c1.set(e[4], e[5], e[6]).normalize(); _c2.set(e[8], e[9], e[10]).normalize();
  const [vx, vy, vz] = g.vel;
  g.vel = [_c0.x * vx + _c1.x * vy + _c2.x * vz, _c0.y * vx + _c1.y * vy + _c2.y * vz, _c0.z * vx + _c1.z * vy + _c2.z * vz];
  if ((g.type & 0xF) === 1) { const [ax, ay, az] = g.aux.line; g.aux.line = [e[0] * ax + e[4] * ay + e[8] * az, e[1] * ax + e[5] * ay + e[9] * az, e[2] * ax + e[6] * ay + e[10] * az]; }
}
const R3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];   // row-major 3x3
const mul3 = (r, v) => [r[0] * v[0] + r[1] * v[1] + r[2] * v[2], r[3] * v[0] + r[4] * v[1] + r[5] * v[2], r[6] * v[0] + r[7] * v[1] + r[8] * v[2]];
const cat3 = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return o; };
const camEye = new THREE.Vector3(), camUp = new THREE.Vector3();
function emit(g) {   // hsd_8039DAD4
  if (g.count < 1) return g.count;
  const vc = g.vel.slice(), speed = Math.hypot(vc[0], vc[1], vc[2]);
  let rot = R3(), a1 = 0, a3 = 0;
  const shp = g.type & 0xF;
  if ((g.type & 0x100) && g.jobj && (g.type & 0x400) && !(g.kind & 0x30000)) {
    jobjMtx(g.fr, g.jobj, _jm); const e = _jm.elements;
    _c0.set(e[0], e[1], e[2]).normalize(); _c1.set(e[4], e[5], e[6]).normalize(); _c2.set(e[8], e[9], e[10]).normalize();
    rot = [_c0.x, _c1.x, _c2.x, _c0.y, _c1.y, _c2.y, _c0.z, _c1.z, _c2.z];
  }
  if (g.kind & 0x10000) {   // billboard: the emitter faces the camera
    camEye.copy(camera.position).applyMatrix4(g.fr.mi);
    const ld = new THREE.Vector3(camEye.x - g.pos[0], camEye.y - g.pos[1], camEye.z - g.pos[2]).normalize();
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).transformDirection(g.fr.mi).normalize();
    const c1 = new THREE.Vector3().crossVectors(camUp, ld), up = new THREE.Vector3().crossVectors(ld, c1);
    rot = [c1.x, up.x, ld.x, c1.y, up.y, ld.y, c1.z, up.z, ld.z];
  }
  if (shp !== 1 && speed > 1.1920929e-7) {
    const n = [g.vel[0] / speed, g.vel[1] / speed, g.vel[2] / speed];
    const az = Math.abs(n[2]) < 1.1754944e-38 ? (n[1] >= 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(n[1], n[2]);
    const caz = Math.sin(az), saz = Math.cos(az), pz = n[1] * caz + n[2] * saz;
    const el = Math.abs(pz) < 1.1754944e-38 ? (n[0] >= 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(n[0], pz);
    const se = Math.sin(el), ce = Math.cos(el);
    rot = cat3(rot, [ce, 0, se, -caz * se, saz, caz * ce, -saz * se, -caz, saz * ce]);
  }
  if (shp === 2) {
    a1 = Math.abs(rot[8]) < 1.1754944e-38 ? (rot[5] >= 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(rot[5], rot[8]);
    const comb = rot[8] * Math.cos(a1) + rot[5] * Math.sin(a1);
    a3 = Math.abs(comb) < 1.1754944e-38 ? (rot[2] >= 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(rot[2], comb);
  }
  let astep = 0, cur = 0;
  if (g.angle < 0) {
    if (shp === 0 || shp === 3 || shp === 4 || shp === 6 || shp === 7) { astep = (g.aux.max - g.aux.min) / Math.trunc(g.count); cur = astep * Randf() + g.aux.min; }
    else { cur = Math.PI * Randf() * 2; astep = 2 * Math.PI / Math.trunc(g.count); }
  }
  const el = speed;
  const P = (ep, v) => genParticle(null, g.linkNo, g.bank, g.kind, g.texGroup, g.cmd, g.life, 0, ep[0] + g.pos[0], ep[1] + g.pos[1], ep[2] + g.pos[2], v[0], v[1], v[2], g.size, g.grav, g.fric, g, true);
  while (g.count >= 1) {
    switch (shp) {
      case 0: case 3: case 4: case 6: case 7: {
        let r, sAz;
        if (g.radius < 0) { sAz = -g.radius; r = 1; } else { r = Randf(); if (shp === 3 || shp === 4) r = Math.sqrt(r); sAz = r * g.radius; }
        let cone;
        if (shp === 6) {
          if (g.angle < 0) { cur += astep; cone = Math.abs(sAz) < 1.1754944e-38 ? (g.aux.height >= 0 ? -g.angle : Math.PI - g.angle) : Math.PI / 2 - Math.atan2(g.aux.height, sAz) - g.angle; }
          else { cur = (g.aux.max - g.aux.min) * Randf() + g.aux.min; cone = Math.abs(sAz) < 1.1754944e-38 ? (g.aux.height >= 0 ? g.angle : Math.PI + g.angle) : g.angle + (Math.PI / 2 - Math.atan2(g.aux.height, sAz)); }
        } else if (shp === 7) {
          if (g.angle < 0) { cone = Math.PI / 2 - g.angle; cur += astep; } else { cur = (g.aux.max - g.aux.min) * Randf() + g.aux.min; cone = Math.PI / 2 + g.angle; }
        } else if (g.angle < 0) { cur += astep; cone = r * -g.angle; }
        else { const mn = g.aux.min; cone = r * g.angle; cur = (g.aux.max - mn) * Randf() + mn; }
        let ep = [sAz * Math.cos(cur), sAz * Math.sin(cur), 0];
        if (shp === 6 || shp === 7) { const z = Randf(); if (shp === 6) { ep[0] *= 1 - z; ep[1] *= 1 - z; } ep[2] = z * g.aux.height; }
        const sc = el * Math.sin(cone); let v = [sc * Math.cos(cur), sc * Math.sin(cur), el * Math.cos(cone)];
        if (shp === 3) v = v.map(x => x * r);
        P(mul3(rot, ep), mul3(rot, v));
        break;
      }
      case 1: { const r = Randf(), L = g.aux.line; P(mul3(rot, [r * L[0], r * L[1], r * L[2]]), mul3(rot, vc)); break; }
      case 2: {
        const sAz = g.radius < 0 ? 1 : Randf();
        if (g.angle < 0) cur += astep; else cur = 2 * Math.PI * Randf();
        g.aux.tvel = el;   // aux.line.x2 = the tornado's climb speed (aux.tornado.vel)
        genParticle(null, g.linkNo, g.bank, g.kind | 4, g.texGroup, g.cmd, g.life, 0, 0, 0, 0, cur, sAz, 0, g.size, a1, a3, g, true);
        break;
      }
      case 5: {
        const R = g.aux.rect; let e = [Randf(), Randf(), Randf()];
        const snap = i => { e[i] = e[i] > 0.5 ? 1 : 0; };
        switch (R.flag) {
          case 1: snap(0); break; case 2: snap(1); break; case 4: snap(2); break;
          case 3: if (Randf() > R.x / (R.x + R.y)) snap(1); else snap(0); break;
          case 5: if (Randf() > R.x / (R.x + R.z)) snap(2); else snap(0); break;
          case 6: if (Randf() > R.y / (R.y + R.z)) snap(2); else snap(1); break;
          case 7: { const rn = Randf(), r0 = 1 / (R.x * (R.y + R.z) + R.y * R.z); if (rn < r0 * (R.x * R.y)) snap(2); else if (rn > 1 - r0 * (R.x * R.z)) snap(1); else snap(0); break; }
        }
        e = e.map(x => x - 0.5);
        const M = R.m;   // xx xy xz / yx yy yz / zx zy zz
        const tv = [M[0] * e[0] + M[3] * e[1] + M[6] * e[2], M[1] * e[0] + M[4] * e[1] + M[7] * e[2], M[2] * e[0] + M[5] * e[1] + M[8] * e[2]];
        const mag = Math.hypot(M[6], M[7], M[8]) || 1, k = el / mag;
        P(mul3(rot, tv), mul3(rot, [M[6] * k, M[7] * k, M[8] * k]));
        break;
      }
      case 8: {
        const h = g.aux.height; let r;
        if (h === 0 || Math.abs(h - Math.PI) < 0.001) { r = Math.PI / 2 * Math.sqrt(Randf()); if (Randf() < 0.5) r = Math.PI - r; }
        else r = h * Math.sqrt(Randf());
        const ca = 2 * Math.PI * Randf();
        const sAz = g.radius < 0 ? -g.radius : g.radius * Math.sqrt(Randf());
        const ep = mul3(rot, [Math.sin(r) * Math.cos(ca), Math.sin(r) * Math.sin(ca), Math.cos(r)]);
        let v = ep.map(x => x * g.aux.rx);
        if (g.radius >= 0 && g.aux.rx < 0) v = v.map(x => x * sAz / g.radius);
        P(ep.map(x => x * sAz), v);
        break;
      }
    }
    g.count -= 1;
  }
  return g.count;
}
let iterPrev = null;
function freeGen(g, prev) {   // hsd_8039D3AC: returns the new prev
  if (g.type & 0x80) killChildren(g);
  if (g.numChild) { g.random = 0; g.genLife = 1; return g; }
  if ((g.type & 0x100) && g.jobj && (g.type & 0x1800) && g.appsrt && g.appsrt.gp === g && g.appsrt.usedCount !== 1) { g.random = 0; g.genLife = 1; return g; }
  if (prev == null) gens = g.next; else prev.next = g.next;
  if (g.appsrt) removeG(g);
  g.jobj = null; g.dead = true;
  return prev;
}
function killChildren(g) {   // hsd_8039D0A0
  let prev = null, p = heads[g.linkNo];
  while (p) {
    const nx = p.next;
    if (p.idnum === g.idnum && p.gen === g) { killParticle(p, prev); } else prev = p;
    p = nx;
  }
}
function stepGens() {   // hsd_8039EE24
  while (onceList.length) { const g = onceList.shift(); if (!g.dead) { genFollow(g, true); g.jobj = null; } }
  let g = gens; iterPrev = null;
  while (g) {
    if (g.kind & 0x800) { iterPrev = g; g = g.next; continue; }
    if (g.jobj && !g.jobj.parent) { g.genLife = 1; g.jobj = null; }   // its joint went away
    genFollow(g, false);
    if (g.random < 0) g.count -= g.random; else g.count += g.random * Randf();
    if (g.count >= 1) g.count = emit(g);
    if (g.genLife && --g.genLife === 0) {
      iterPrev = freeGen(g, iterPrev);
      g = iterPrev ? iterPrev.next : gens; continue;
    }
    iterPrev = g; g = g.next;
  }
  iterPrev = null;
}
// generators on joint j (or any joint under root) stop: an effect model went away (hsd_8039D688)
export function genRemoveJObj(root) {
  const set = new Set(); root.traverse(o => set.add(o));
  let g = gens, prev = null;
  while (g) {
    const nx = g.next;
    if (g.jobj && set.has(g.jobj)) { if (g.appsrt && (g.type & 0x100)) g.type |= 0x80; prev = freeGen(g, prev); }
    else prev = g;
    g = nx;
  }
}
export function genKill(g) {   // hsd_8039D4DC
  let p = gens, prev = null;
  while (p) { if (p === g) { freeGen(g, prev); return; } prev = p; p = p.next; }
}
export function ptclClear() { heads.fill(null); gens = null; onceList.length = 0; }

// ---------- drawing (psdisp.c) ----------
const MAXQ = 4096;
function makeMesh(B, blend, edge) {
  const g = new THREE.BufferGeometry();
  const A = (n, k) => { const a = new THREE.BufferAttribute(new Float32Array(MAXQ * 4 * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
  A('position', 3); A('uvl', 2); A('rect', 4); A('prim', 4); A('env', 4); A('misc', 4);
  const idx = new Uint32Array(MAXQ * 6);
  for (let i = 0; i < MAXQ; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0);
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: B.texture } },
    vertexShader: `attribute vec2 uvl; attribute vec4 rect, prim, env, misc; varying vec2 vU; varying vec4 vR, vP, vE, vM;
      void main() { vU = uvl; vR = rect; vP = prim; vE = env; vM = misc; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vU; varying vec4 vR, vP, vE, vM;
      float fold(float x, float m) { if (m < 0.5) return clamp(x, 0.0, 1.0); x = mod(x, 2.0); return x > 1.0 ? 2.0 - x : x; }
      bool cmp(int c, float a, float r) { if (c == 0) return false; if (c == 1) return a < r; if (c == 2) return a == r; if (c == 3) return a <= r;
        if (c == 4) return a > r; if (c == 5) return a != r; if (c == 6) return a >= r; return true; }
      void main() {
        vec4 t = vec4(1.0);
        if (vR.z > 0.0) {
          float mi = vM.x; float ms = mod(mi, 2.0); float mt = floor(mi / 2.0);
          vec2 u = vec2(fold(vU.x, ms), fold(vU.y, mt));
          t = texture2D(map, vR.xy + u * vR.zw);
        }
        vec4 c = vE + (vP - vE) * t;
        float a = floor(c.a * 255.0 + 0.5);
        int mode = int(vM.y + 0.5);
        int c0 = (mode / 8) - (mode / 64) * 8, op = mode / 64, c1 = mode - (mode / 8) * 8;
        bool r0 = cmp(c0, a, vM.z), r1 = cmp(c1, a, vM.w);
        bool ok = op == 0 ? (r0 && r1) : op == 1 ? (r0 || r1) : op == 2 ? (r0 != r1) : (r0 == r1);
        if (!ok) discard;
        gl_FragColor = c;
      }`,
    transparent: true, depthWrite: !!edge, depthTest: true, side: THREE.DoubleSide,
    blending: blend ? THREE.CustomBlending : THREE.NormalBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = edge ? 5 : 6; mesh.userData.n = 0;
  scene.add(mesh); return mesh;
}
const UVT = [[0, 1, 0, 0, 1, 0, 1, 1], [1, 1, 1, 0, 0, 0, 0, 1], [0, 0, 0, 1, 1, 1, 1, 0], [1, 0, 1, 1, 0, 1, 0, 0]];   // billboard_tex0_u8
const camR = new THREE.Vector3(), camU = new THREE.Vector3(), camF = new THREE.Vector3();
const W = new THREE.Vector3(), Wp = new THREE.Vector3(), rgt = new THREE.Vector3(), upv = new THREE.Vector3(), ax = new THREE.Vector3(), tmp = new THREE.Vector3();
const nA = new THREE.Vector3(), nB = new THREE.Vector3();
function colorNow(cur, tgt, remain, count, out) {   // getColorPrimEnv
  if (count) { const sc = ((65536 * remain) / count) | 0; for (let i = 0; i < 4; i++) out[i] = (((tgt[i] << 16) + (cur[i] - tgt[i]) * sc) >> 16) & 0xFF; }
  else for (let i = 0; i < 4; i++) out[i] = cur[i];
  return out;
}
const PC = [0, 0, 0, 0], EC = [0, 0, 0, 0];
function drawAll() {
  for (const B of BANKS) if (B) for (const m of B.meshes) m.userData.n = 0;
  camR.set(1, 0, 0).applyQuaternion(camera.quaternion); camU.set(0, 1, 0).applyQuaternion(camera.quaternion); camF.set(0, 0, -1).applyQuaternion(camera.quaternion);
  for (let l = 0; l < 8; l++) for (let pp = heads[l]; pp; pp = pp.next) {
    if (pp.size < 1.19209290e-07 || !pp.fr) continue;
    const B = BANKS[pp.bank]; if (!B) continue;
    if (!B.meshes.length) for (let k = 0; k < 4; k++) B.meshes.push(makeMesh(B, k >> 1, k & 1));
    const mesh = B.meshes[(((pp.kind >>> 22) & 3) === 1 ? 2 : 0) + (pp.kind & TexEdge ? 1 : 0)];
    const q = mesh.userData.n; if (q >= MAXQ) continue;
    // world position and the scale of one Melee unit there
    let sc = pp.fr.s;
    if (pp.appsrt) {
      srtMtx(pp.appsrt, _m); _m2.multiplyMatrices(pp.fr.m, _m);
      W.fromArray(pp.pos).applyMatrix4(_m2); Wp.set(pp.pos[0] - pp.vel[0], pp.pos[1] - pp.vel[1], pp.pos[2] - pp.vel[2]).applyMatrix4(_m2);
      sc = tmp.setFromMatrixScale(_m2).x;
    } else {
      W.fromArray(pp.pos).applyMatrix4(pp.fr.m); Wp.set(pp.pos[0] - pp.vel[0], pp.pos[1] - pp.vel[1], pp.pos[2] - pp.vel[2]).applyMatrix4(pp.fr.m);
    }
    // DispPoint (psdisp.c: GXSetPointSize(6 x size, at most 255), or a line that wide with Trail): a screen square of
    // `size` pixels of Melee's 480-line frame at any depth, unturned; else the billboard, size Melee units half-wide
    const pt = !!(pp.kind & DispPoint);
    const s = pt ? Math.min(pp.size, 42.5) / 2 * 2 * Math.max(0.01, tmp.subVectors(W, camera.position).dot(camF)) * Math.tan(camera.fov * Math.PI / 360) / 480 : pp.size * sc;
    rgt.copy(camR).add(camU).multiplyScalar(s); upv.copy(camR).sub(camU).multiplyScalar(s);   // psUpdateBillboardAxes
    let angle = pt && !(pp.kind & Trail) ? 0 : pp.rotate;
    if (pp.kind & (Trail | DirVec)) {
      nA.copy(W).project(camera); nB.copy(Wp).project(camera);
      const x = nA.x - nB.x, y = nA.y - nB.y;
      angle = Math.abs(y) < 1.1754944e-38 ? (x >= 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(x, y);
      if (pp.kind & DirVec) angle += pp.rotate;
    }
    if (Math.abs(angle) > 0.01) {   // about right x up (away from the viewer): clockwise on screen
      ax.crossVectors(rgt, upv).normalize();
      rgt.applyAxisAngle(ax, angle); upv.applyAxisAngle(ax, angle);
    }
    colorNow(pp.primCol, pp.primColTarget, pp.primColRemain, pp.primColCount, PC);
    colorNow(pp.envCol, pp.envColTarget, pp.envColRemain, pp.envColCount, EC);
    if (!(pp.kind & PrimEnv)) EC[0] = EC[1] = EC[2] = EC[3] = 0;
    const trail = !!(pp.kind & Trail);
    if (trail && (pp.kind & PrimEnv)) { /* getClrTrail: white vertex colour; TEV 0x100480 keeps prim / env with the texture */ }
    const G = mesh.geometry, at = G.attributes, o = q * 4;
    const P0 = trail ? Wp : W, P3 = trail ? Wp : W;
    const V = [[P0.x - rgt.x, P0.y - rgt.y, P0.z - rgt.z], [W.x - upv.x, W.y - upv.y, W.z - upv.z], [W.x + rgt.x, W.y + rgt.y, W.z + rgt.z], [P3.x + upv.x, P3.y + upv.y, P3.z + upv.z]];
    const uv = UVT[((pp.kind >>> 16) & 0xC) >> 2];
    let tx = 0, ty = 0, tw = 0, th = 0;
    if (pp.kind & DispTexture) {
      const tg = B.tex[pp.texGroup];
      if (tg) {
        let r = tg.rects[pp.poseNum];
        if (pp.palNum !== 0xFF && tg.pals && tg.pals[pp.palNum]) r = tg.pals[pp.palNum][pp.poseNum];
        if (r) { tx = r[0] / B.aw; ty = r[1] / B.ah; tw = r[2] / B.aw; th = r[3] / B.ah; }
      }
    }
    const mir = (pp.kind & MirrorS ? 1 : 0) + (pp.kind & MirrorT ? 2 : 0);
    let a1 = pp.aCmpParam1, a2 = pp.aCmpParam2;
    if (pp.aCmpCount) { const sc2 = ((65536 * pp.aCmpRemain) / pp.aCmpCount) | 0; a1 = (((pp.aCmpParam1Target << 16) + sc2 * (pp.aCmpParam1 - pp.aCmpParam1Target)) >> 16) & 0xFF; a2 = (((pp.aCmpParam2Target << 16) + sc2 * (pp.aCmpParam2 - pp.aCmpParam2Target)) >> 16) & 0xFF; }
    for (let k = 0; k < 4; k++) {
      at.position.setXYZ(o + k, V[k][0], V[k][1], V[k][2]);
      let u = uv[k * 2], v = uv[k * 2 + 1];
      if (mir & 1) u *= 2; if (mir & 2) v = v * 2 + 1;
      at.uvl.setXY(o + k, u, v);
      at.rect.setXYZW(o + k, tx, ty, tw, th);
      const va = trail && (k === 0 || k === 3) ? pp.trail : 1;
      at.prim.setXYZW(o + k, PC[0] / 255, PC[1] / 255, PC[2] / 255, PC[3] / 255 * va);
      at.env.setXYZW(o + k, EC[0] / 255, EC[1] / 255, EC[2] / 255, EC[3] / 255 * va);
      at.misc.setXYZW(o + k, mir, pp.aCmpMode, a1, a2);
    }
    mesh.userData.n = q + 1;
  }
  for (const B of BANKS) if (B) for (const m of B.meshes) {
    const n = m.userData.n, G = m.geometry; G.setDrawRange(0, n * 6);
    if (n) for (const k of ['position', 'uvl', 'rect', 'prim', 'env', 'misc']) { G.attributes[k].needsUpdate = true; G.attributes[k].updateRange = { offset: 0, count: n * 4 * G.attributes[k].itemSize }; }
    m.visible = n > 0;
  }
}

// ---------- per frame ----------
let acc = 0;
const frameHooks = [];   // run once per 60 Hz effect frame, before the particles (efspawn.js: model effects' particle keys)
export const onPtclFrame = fn => frameHooks.push(fn);
export function updatePtcl(dt) {
  acc += Math.min(dt, 0.1);
  while (acc >= 1 / 60) {
    acc -= 1 / 60;
    for (const f of frameHooks) f();
    stepParticles(); stepGens();
  }
  drawAll();
}
