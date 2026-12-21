// Melee's graphic effects for the fighters: the script's Graphic Effect events (ftCo_8009F834 in
// ft/kinds/ftCommon/ftCo_09F7.c), routed as efSync_Spawn / efAsync_Dispatch / efAlt do (ef/efsync.c, efasync.c, efalt.c),
// onto two kinds of effect:
//   generators: particle emitters from the Ef*Data.dat banks (src/fighter/ptcl.js, models/effects/ptcl-<code>.*)
//   models:     EF_EffectDesc joint trees with an animation (meleefx.js, models/effects/ef-<code>.glb), whose particle keys
//               (animation track 40 and particle joints) start generators on the effect's joints (efLib_Cb_DPtcl / SPtcl)
// Everything is laid out in the fighter's Melee space: the frame `fr` maps Melee units to the world (the fighter model's
// matrix turned so Melee's +x is the way the fighter faces; facing_dir is +1 in it). The frame is taken when the effect
// starts; effects on a joint follow the joint. Visual only: none are made during a rollback re-run.
import * as THREE from 'three';
import { S } from '../state.js';
import { isQuiet } from '../core/particles.js';
import { FT, fwdX, fwdZ } from './state.js';
import { groundAt } from '../world/collision.js';
import { requestQuake } from './quake.js';
import { fxLoad, spawnFx } from './meleefx.js';
import { onPtclFrame, ptclLoad, makeFrame, genCreate, genAttach, genAttachOnce, genRemoveJObj, addGenSRT, genKill } from './ptcl.js';

// efAsync_DatEntries order: the bank number of an effect id is id / 1000
const CODES = ['Co', 'Mr', 'Ss', 'Fx', 'Ca', 'Kb', 'Lk', 'Pk', 'Dk', 'Ys', 'Ns', 'Pr', 'Kp', 'Mt', 'Ic', 'Pe', 'Ms', 'Zd', 'Lg', 'Gn'];
const MODELS = new Set([0, 1, 2, 3, 4, 6, 7, 8, 10, 11, 15, 16, 17, 18, 19]);   // banks with model effects ripped (ef-<code>.glb)
export const CHAR_BANK = { mario: 1, samus: 2, fox: 3, falco: 3, falcon: 4, pluto: 6, pikachu: 7, dk: 8, ness: 10, jigglypuff: 11, peach: 15,
  marth: 16, sheik: 17, luigi: 18, ganondorf: 19 };
const efFile = bank => 'models/effects/ef-' + CODES[bank] + '.glb';
export function efPreload(charId) {
  const b = CHAR_BANK[charId];
  for (const k of [0, b]) { if (k === undefined) continue; ptclLoad(k); if (MODELS.has(k)) fxLoad(efFile(k)); }
}
efPreload();

// ---------- the fighter's Melee space ----------
const RY = new THREE.Matrix4().makeRotationY(-Math.PI / 2), _m = new THREE.Matrix4(), _v = new THREE.Vector3();
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _l = new THREE.Matrix4();
// the bound fighter (S.GLB): its frame and joints, or null before its model is in
export function fighterCtx(G = S.GLB) {
  if (!G || !G.ready || !G.model || isQuiet()) return null;
  G.model.updateWorldMatrix(true, false);
  return { fr: makeFrame(_m.multiplyMatrices(G.model.matrixWorld, RY)), G, facing: 1, floor: G === S.GLB ? floorAngle() : 0 };
}
// Melee's floor angle, atan2(-normal.x, normal.y) of the floor under a grounded fighter (0 in the air), in the fighter's
// side-on plane (+x: forward, which the frame already faces): the ground's slope along the facing, sampled either side
function floorAngle(d = 0.15) {
  if (!FT.grounded || !FT.pos) return 0;
  const fx = fwdX(), fz = fwdZ(), y = FT.pos.y;
  const a = groundAt(FT.pos.x + fx * d, FT.pos.z + fz * d, y + 0.5, y - 0.5); const ya = a ? a.y : null;
  const b = groundAt(FT.pos.x - fx * d, FT.pos.z - fz * d, y + 0.5, y - 0.5); const yb = b ? b.y : null;
  return ya == null || yb == null ? 0 : Math.atan2(ya - yb, 2 * d);
}
export const joint = (c, n) => (c.G.byIdx && c.G.byIdx[n]) || c.G.model;
// lb_8000B1CC: a joint's position (plus an offset in its own space) in the frame's Melee space
function jpos(fr, j, off) {
  j.updateWorldMatrix(true, false); _m.multiplyMatrices(fr.mi, j.matrixWorld);
  return _v.set(off ? off[0] : 0, off ? off[1] : 0, off ? off[2] : 0).applyMatrix4(_m).toArray();
}

// ---------- generators (eflib.c) ----------
const linkOf = id => id === 0x121 ? 2 : (id === 0xFF || id === 0x7918 || id === 0xFC || id === 0xF7) ? 1 : 0;
export function gen(c, id, pos) {   // efLib_CreateGenerator
  const g = genCreate(linkOf(id), (id / 1000) | 0, id, c.fr); if (g) g.pos = pos.slice(); return g;
}
function srt(g, status) { if (g && !g.appsrt) addGenSRT(g, status); return g; }   // efLib_AddGeneratorAppSRT
export const genSRT = (c, id) => srt(genCreate(0, (id / 1000) | 0, id, c.fr), 1);   // efLib_CreateGenerator_AddAppSRT
export function genPosSRT(c, id, pos, rz) { const g = genSRT(c, id); if (g) { g.appsrt.translate = pos.slice(); if (rz !== undefined) g.appsrt.rot[2] = rz; } return g; }
export function genFacing(c, id, pos, dir) {   // efLib_CreateGenerator_Translate_FacingDir
  const g = genSRT(c, id); if (!g) return null;
  g.appsrt.translate = pos.slice();
  if (dir < 0) { g.kind |= 0x40000; g.appsrt.rot[1] = -Math.PI / 2; } else g.appsrt.rot[1] = Math.PI / 2;
  return g;
}
export const genJ = (c, id, j, link = 0) => genAttach(link, (id / 1000) | 0, id, j, c.fr);   // hsd_8039EFAC
export function genJSRT(c, id, j) {   // efLib_CreateGenerator_Attach_AddAppSRT
  const g = genAttach(0, (id / 1000) | 0, id, j, c.fr); if (!g) return null;
  srt(g, 0); g.appsrt.gp = g; g.type = (g.type & 0xFFFFF9FF) | 0x800; return g;
}
export function genJScale(c, id, j, s) { const g = genJSRT(c, id, j); if (g) g.appsrt.scale = [s, s, s]; return g; }   // ..._AppSRT_SetScale
export function genJFacing(c, id, j, dir, s) {   // ..._AppSRT_SetFacingDir(Scale)
  const g = genJSRT(c, id, j); if (!g) return null;
  g.appsrt.rot[1] = dir < 0 ? -Math.PI / 2 : Math.PI / 2; if (s !== undefined) g.appsrt.scale = [s, s, s]; return g;
}

// ---------- model effects (efLib_Create and its Attach variants) ----------
const facingRY = d => (d < 0 ? -Math.PI / 2 : Math.PI / 2);   // Effect_GetFacingRotationY
// o: pos (Attach_Pos) or j (Attach: follows the joint's position; child: also its rotation, AttachChild); ry, rz, s (the
// effect root's rotation and scale); faceFighter (efLib_Cb_SetRotY_FromFighterDir); off (efLib_Cb_AccumOffset_FromParams:
// the joint's position plus a fixed offset); life (frames, replacing the effect's own); live: the root turns with the
// fighter each frame (the efLib_Cb_*_FromFighter* callbacks re-read its direction; faceFighter is one of them)
export function model(c, id, o = {}) {
  const bank = (id / 1000) | 0; if (!MODELS.has(bank)) return null;
  const e = { c, fr: c.fr, j: o.j || null, child: !!o.child, T: o.pos ? o.pos.slice() : [0, 0, 0], R: [0, o.ry || 0, o.rz || 0],
    s: o.s || 1, off: o.off || null, faceFighter: !!o.faceFighter, live: !!(o.live || o.faceFighter), fired: false, byName: {} };
  const fx = spawnFx(efFile(bank), id % 1000, { life: o.life, melee: { step: f => stepModel(e, f), kill: f => genRemoveJObj(f.root) } });
  if (fx) e.fx = fx;
  return fx;
}
// how far the fighter has turned (about +y) since the effect's frame was taken: 0 still facing the frame's +x
const _Y = new THREE.Vector3(0, 1, 0), _q2 = new THREE.Quaternion(), _f = new THREE.Vector3();
function turn(e) {
  const M = e.c.G && e.c.G.model; if (!M) return 0;
  _f.set(0, 0, 1).transformDirection(M.matrixWorld).transformDirection(e.fr.mi);
  return Math.atan2(-_f.z, _f.x);
}
function stepModel(e, fx) {
  if (e.faceFighter) e.R[1] = facingRY(e.c.facing);
  if (e.j) {
    e.T = jpos(e.fr, e.j, null);
    if (e.off) { e.T[0] += e.off[0]; e.T[1] += e.off[1]; e.T[2] += e.off[2]; }
  }
  _e.set(e.R[0], e.R[1], e.R[2], 'ZYX'); _q.setFromEuler(_e);
  if (e.live) _q.premultiply(_q2.setFromAxisAngle(_Y, turn(e)));   // facing then: Melee's flip of facing and rot.z, for any yaw
  if (e.j && e.child) { _m.multiplyMatrices(e.fr.mi, e.j.matrixWorld); _m.decompose(_p, _q, _s); }   // orientation constraint
  _l.compose(_p.fromArray(e.T), _q, _s.setScalar(e.s));
  fx.outer.matrix.multiplyMatrices(e.fr.m, _l); fx.outer.updateMatrixWorld(true);
  if (!e.fired) {   // particle joints (JOBJ_PTCL): their generators start when the effect is first drawn (efLib_Cb_SPtcl)
    e.fired = true;
    fx.root.traverse(n => { if (n.userData.ptcl) for (const [b, id] of n.userData.ptcl) spawnPtcl(e, b, id, n, false); });
  }
  for (const [jn, f, b, id] of fx.ptcl) {   // animation particle keys (efLib_Cb_DPtcl)
    if (f !== fx.t) continue;
    const n = e.byName[jn] || (e.byName[jn] = fx.root.getObjectByName(jn)); if (n) spawnPtcl(e, b, id, n, true);
  }
}
// efLib_SpawnParticleEffect: the effect root's SRT is e (T, R, s)
function spawnPtcl(e, bank, id, j, dyn) {
  ptclLoad(bank);
  const c = e.c, b = (id / 1000) | 0;
  switch (id) {
    case 0x4A38: case 0x4A39: case 0x4A3A: case 0xB798: case 0xB799: case 0xB79A: { const g = genJSRT(c, id, j); if (g) g.appsrt.rot[1] = e.R[1]; return; }
    case 0x2D: case 0x2E: case 0x31: { const g = genJSRT(c, id, j); if (g) g.type |= 0x1000; return; }
    case 0x127: { const g = genJSRT(c, id, j); if (g) { g.appsrt.rot[1] = e.R[1]; g.appsrt.scale = [e.s, e.s, e.s]; } return; }
    case 0x2: case 0x6: case 0xA3: case 0xA7: case 0xAA: case 0xF2: case 0x12A: case 0x132: case 0x133: { const g = genJSRT(c, id, j); if (g) g.appsrt.scale = [e.s, e.s, e.s]; return; }
    case 0x16D: case 0x16E: case 0x16F: case 0x170: case 0x7E2: { const g = srt(genCreate(0, b, id, c.fr), 1); if (g) { g.appsrt.rot[1] = e.R[1]; g.appsrt.translate = e.T.slice(); } return; }
    case 0xD4: case 0x243: {
      const g = srt(genCreate(2, bank, id, c.fr), 1); if (!g) return;
      g.appsrt.rot[2] = e.R[2]; g.appsrt.translate = e.T.slice(); if (id === 0xD4) g.appsrt.scale = [e.s, e.s, e.s]; return;
    }
    case 0xE3: { const g = srt(genCreate(0, b, id, c.fr), 1); if (g) { g.appsrt.translate = jpos(c.fr, j, null); g.appsrt.scale = [e.s, e.s, e.s]; } return; }
  }
  const link = (id === 0xFC || id === 0xFF || id === 0xF7 || id === 0x7918) ? 1 : 0;
  if (dyn) genAttach(link, bank, id, j, c.fr); else genAttachOnce(link, bank, id, j, c.fr);
}

// ---------- efSync / efAsync / efAlt: gfx id -> effect ----------
// a: { pos (Melee space), j (joint), p (the extra parameter), facing, ang }
const rnd = () => Math.PI * 2 * Math.random();
const posM = (id, more) => (c, a) => model(c, id, { pos: a.pos, ...(more ? more(c, a) : {}) });
const G = id => (c, a) => gen(c, id, a.pos), GJ = id => (c, a) => genJ(c, id, a.j);
const GF = (id, neg) => (c, a) => genFacing(c, id, a.pos, neg ? -a.p : a.p);
const DISPATCH = {
  0x3E8: (c, a) => {   // the normal hit spark: model 9 (one in eight) or 0xA, sized by the damage (0.04 x dmg + 0.3, 0.3 to 1.5)
    const k = Math.min(1.5, Math.max(0.3, 0.04 * a.p + 0.3));
    return model(c, Math.floor(Math.random() * 8) === 0 ? 9 : 0xA, { pos: a.pos, s: k });
  },
  0x3ED: (c, a) => {   // the ice hit: 0x50 and 0x54 (AppSRT, turned by the facing)
    const g = gen(c, 0x50, a.pos); if (g) { const h = genPosSRT(c, 0x54, a.pos); if (h) h.appsrt.rot[1] = a.p < 0 ? 0 : -Math.PI; } return g;
  },
  0x416: G(0x196), 0x479: (c, a) => { ptclLoad(1); return gen(c, 0x3F2, a.pos); },   // darkness; coin (efAlt: Mario's bank)
  0x3E9: G(0xC), 0x3EA: G(0x14), 0x3EB: posM(7), 0x3EC: posM(8, () => ({ rz: rnd() })),
  0x3EF: GF(0x42, true), 0x3F0: GF(0x42), 0x3F1: GF(0x14B, true), 0x3F2: GF(0x14B),
  0x3F3: G(0xB), 0x3F4: G(0x48), 0x3F5: posM(0x10, (c, a) => ({ ry: facingRY(a.p) })), 0x3F6: posM(0x11),
  0x3F7: posM(0x12, (c, a) => ({ ry: facingRY(a.facing), rz: a.ang })), 0x3F8: posM(0x13, (c, a) => ({ ry: facingRY(a.facing), rz: a.ang })),
  0x3F9: posM(0x14, (c, a) => ({ ry: facingRY(a.facing), rz: a.ang })), 0x3FA: posM(0x15), 0x3FB: posM(0x16), 0x3FC: posM(0x17),
  0x3FD: posM(3, (c, a) => ({ ry: facingRY(a.facing), rz: a.ang })), 0x3FE: GF(0x107), 0x3FF: posM(5, (c, a) => ({ ry: facingRY(a.facing), rz: a.ang })),
  0x400: GF(0x5A, true), 0x401: GF(0x5A), 0x402: GJ(0x59), 0x403: GJ(0x5E), 0x404: posM(0x18, (c, a) => ({ rz: a.p })),
  0x405: G(0x2C), 0x406: posM(4, (c, a) => ({ rz: a.p })), 0x407: G(0x3C), 0x408: (c, a) => genPosSRT(c, 0x3E, a.pos, a.p),
  0x409: GJ(0xE2), 0x40A: (c, a) => genPosSRT(c, 0x241, a.pos, a.p), 0x40B: (c, a) => genPosSRT(c, 0x242, a.pos, a.p),
  0x40C: G(0x19), 0x40D: (c, a) => { const g = genPosSRT(c, 0x19, a.pos); if (g) g.appsrt.scale = [1, 1, 1]; return g; },
  0x40E: G(0x43), 0x40F: G(0xE3), 0x410: G(0x22A), 0x411: G(0x4B), 0x412: GJ(0x13), 0x413: GJ(0x37), 0x414: GJ(0xE1),
  0x41C: G(0x5D), 0x41D: posM(0xF), 0x41E: (c, a) => genJScale(c, 0x55, a.j, a.p), 0x41F: G(0x5C), 0x420: G(0x159), 0x421: G(0x3F),
  0x422: GJ(0x5B), 0x423: (c, a) => model(c, 1, { j: a.j, rz: a.p }), 0x424: (c, a) => model(c, 2, { j: a.j, rz: a.p }),
  0x425: G(0x7E), 0x426: G(0x7F), 0x428: (c, a) => genJScale(c, 0xCA, a.j, a.p),
  0x446: (c, a) => {   // efLib_CreateGenerator_AppSRT_SetPos: an empty effect at the joint plus an offset, 22 frames, carrying 0x1B
    const fx = model(c, 0, { j: a.j, off: a.off, life: 0x16 }); if (fx) genJSRT(c, 0x1B, fx.root); return fx;
  },
  // efSync
  0x4C1: (c, a) => model(c, 0x1B59, { j: a.j, faceFighter: true, rz: a.p }), 0x4C2: (c, a) => model(c, 0x1B5A, { j: a.j, faceFighter: true, rz: a.p }),
  0x4D1: GJ(0x64),
  // efAlt: Samus's items (Charge Shot: charging 0x7D4, full 0x7D2 / 0x7D3; Missile: 1157 homing 0x7DE, 1156 super 0x7DB)
  0x47F: GJ(0x7D4), 0x480: GJ(0x7D2), 0x481: GJ(0x7D3), 0x484: GJ(0x7DB), 0x485: GJ(0x7DE),
  // efAlt / efSync: Falcon and Ganondorf (two effects on TopN and a hand joint; the kick's flame on a foot, turned by p)
  0x48F: (c, a) => { const fx = model(c, 0xFA0, { j: a.j, faceFighter: true }); if (fx) model(c, 0xFA1, { j: a.j2, faceFighter: true }); return fx; },
  0x490: (c, a) => model(c, 0xFA2, { j: a.j, live: true, ry: facingRY(c.facing), rz: c.facing < 0 ? a.p : -a.p }),   // efLib_Cb_SetRotYZ_FromParamZ_FighterDir
  0x50B: (c, a) => { const fx = model(c, 0x4A38, { j: a.j, faceFighter: true }); if (fx) model(c, 0x4A39, { j: a.j2, faceFighter: true }); return fx; },
  0x50C: (c, a) => model(c, 0x4A3A, { j: a.j, live: true, ry: facingRY(c.facing), rz: c.facing < 0 ? a.p : -a.p }),
  // Samus: Screw Attack (efLib_Cb_SetScaleRotY_FromFighter), the Missile's launch puff, the Charge Shot muzzle flash
  0x482: (c, a) => model(c, 0x7D0, { j: a.j, faceFighter: true }), 0x483: (c, a) => gen(c, 0x7D7, a.pos),
  0x486: (c, a) => model(c, 0x7D1, { pos: a.pos, ry: facingRY(a.p) }),
  // Fox / Falco: Fire Fox charge and launch (efLib_Cb_SetRotYZ_FromFighter: p = the launch angle), Illusion
  0x48B: (c, a) => model(c, 0xBBB, { j: a.j }),
  0x48C: (c, a) => model(c, 0xBBC, { j: a.j, live: true, ry: facingRY(c.facing), rz: (c.facing < 0 ? 1 : -1) * (Math.PI / 2 - a.p) }),
  0x48D: (c, a) => genJFacing(c, 0xBC0, a.j, a.p),
  // Pikachu: Skull Bash charge and launch, Thunder's hit, its cloud
  0x4BE: GJ(0x1B5C), 0x4BF: (c, a) => { const g = genJ(c, 0x1B5D, a.j); genJ(c, 0x5F, a.j); return g; },
  0x4C0: (c, a) => model(c, 0x1B58, { j: a.j }), 0x4C3: (c, a) => genPosSRT(c, 0x24C, a.pos),
  // Marth: Counter's flash (on the shoulder, facing), Shield Breaker's release (ground, air)
  0x4F1: (c, a) => genJFacing(c, 0x3E80, a.j, a.p),
  0x4F2: (c, a) => model(c, 0x3E80, { j: a.j, faceFighter: true }), 0x4F3: (c, a) => model(c, 0x3E81, { j: a.j, faceFighter: true }),
  // Mario: the Fireball's flash on his hand (facing) with bank 1's 0x3E9; the Tornado on his root (efLib_Cb_ftMr_SpecialLw)
  0x47A: (c, a) => { const fx = model(c, 0x3E8, { j: a.j, ry: facingRY(a.p) }); genJ(c, 0x3E9, a.j); return fx; },
  0x47C: (c, a) => model(c, 0x3E9, { j: a.j }),
  // Fox / Falco: the Reflector's loop, start and reflect (on HipN)
  0x488: (c, a) => model(c, 0xBB8, { j: a.j }), 0x489: (c, a) => model(c, 0xBB9, { j: a.j }), 0x48A: (c, a) => model(c, 0xBBA, { j: a.j }),
  // Falcon / Ganondorf: Raptor Boost / Gerudo Dragon (the start's on the head / hand; the dash, ground and air, facing)
  0x491: (c, a) => model(c, 0xFA4, { j: a.j }), 0x492: (c, a) => model(c, 0xFA3, { j: a.j, ry: facingRY(a.p) }), 0x493: (c, a) => model(c, 0xFA5, { j: a.j, ry: facingRY(a.p) }),
  0x50D: (c, a) => model(c, 0x4A3B, { j: a.j }), 0x50E: (c, a) => model(c, 0x4A3C, { j: a.j, ry: facingRY(a.p) }), 0x50F: (c, a) => model(c, 0x4A3D, { j: a.j, ry: facingRY(a.p) }),
  // Link: the Spin Attack (ground, air): one on TransN facing, its child on the hand
  0x4BB: (c, a) => { const fx = model(c, 0x1770, { j: a.j, ry: facingRY(c.facing) }); if (fx) model(c, 0x1772, { j: a.j2, child: true }); return fx; },
  0x4BC: (c, a) => { const fx = model(c, 0x1771, { j: a.j, ry: facingRY(c.facing) }); if (fx) model(c, 0x1773, { j: a.j2, child: true }); return fx; },
  // DK: Headbutt (ground, air), Giant Punch (ground, air: facing), Spinning Kong, Hand Slap (at TopN, turning with him)
  0x4C6: (c, a) => model(c, 0x1F40, { j: a.j, ry: facingRY(c.facing) }), 0x4C7: (c, a) => model(c, 0x1F41, { j: a.j, ry: facingRY(c.facing) }),
  0x4C8: (c, a) => model(c, 0x1F42, { j: a.j, ry: facingRY(a.p) }), 0x4C9: (c, a) => model(c, 0x1F43, { j: a.j, ry: facingRY(a.p) }),
  0x4CA: (c, a) => model(c, 0x1F44, { j: a.j }), 0x4CC: (c, a) => model(c, 0x1F46, { pos: a.pos, faceFighter: true }),
  // Jigglypuff: Sing; Ness: PK Thunder (1262 / 1263) and PSI Magnet
  0x4D6: (c, a) => model(c, 0x2AF8, { j: a.j }),
  0x4EE: (c, a) => model(c, 0x2710, { j: a.j }), 0x4EF: (c, a) => model(c, 0x2711, { j: a.j }), 0x4F0: (c, a) => model(c, 0x2712, { j: a.j }),
  // Sheik: Transform (two bank-17 generators on her joints), Needles' flash, Vanish (its start and its reappearing)
  0x4FC: GJ(0x426D), 0x4FD: GJ(0x4271), 0x503: G(0x6A),
  0x504: (c, a) => genPosSRT(c, 0x6D, a.pos), 0x505: (c, a) => genPosSRT(c, 0x79, a.pos),
  // Luigi: the Fireball's flash (facing, with bank 18's 0x4650), Cyclone, Green Missile's launch
  0x507: (c, a) => { const fx = model(c, 0x4650, { j: a.j, ry: facingRY(a.p) }); genJ(c, 0x4650, a.j); return fx; },
  0x509: (c, a) => model(c, 0x4651, { j: a.j }), 0x50A: GJ(0x5F),
  // Peach: the turnip's pull (at her feet), her float (on TransN): her float and turnips aren't in the game yet
  0x4D2: posM(0x3A98), 0x4D4: GJ(0x11E),
};
// the script's Set flag 0x2210 to 10 (fp->throw_flags b1): the first in a move makes the move's effect (x2219_b0), as
// ftcaptainspecialn.c / ftcaptainspeciallw.c do. [gfx id, joint, second joint or the kick flame's angle (speciallw +0x70)]
const FLAME = 60 * Math.PI / 180;
const TF1 = {
  falcon: { nspecial: [0x48F, 0, 57], nspecialAir: [0x48F, 0, 57], dspecial: [0x490, 15, 0], dspecialAir: [0x490, 9, FLAME] },
  ganondorf: { nspecial: [0x50B, 0, 78], nspecialAir: [0x50B, 0, 78], dspecial: [0x50C, 14, 0], dspecialAir: [0x50C, 8, FLAME] },
};
// effects the specials' C code makes as a state starts (accessory4_cb on the state's first frame, once: x2219_b0):
// move name -> [gfx id, joint (ftParts_GetBoneIndex), extra]; a move picked up mid-way (frame kept) makes none
const SPACIE = {
  uspecial: [0x48B, 1], uspecialAir: [0x48B, 1],   // ftFx_SpecialHi_CreateChargeGFX (TransN)
  uspecialLaunch: [0x48C, 4, 'ang'], uspecialLaunchG: [0x48C, 4, 'ang'],   // CreateLaunchGFX (HipN)
  uspecialBounce: [0x406, 0, 'pos'],   // ftFx_SpecialHiBound: 1030 at his feet, turned by the floor
  sspecialDash: [0x48D, 0, 'facing'], sspecialDashAir: [0x48D, 0, 'facing'],   // ftFx_SpecialS_CreateGFX (TopN)
};
// Fox / Falco's Reflector (ftfoxspeciallw.c): the start 1161, the loop 1160, a reflect 1162, all on HipN
const REFLECT = { dspecial: [0x489, 4], dspecialAir: [0x489, 4], dspecialLoop: [0x488, 4], dspecialLoopAir: [0x488, 4],
  dspecialHit: [0x48A, 4], dspecialHitAir: [0x48A, 4] };
// Falcon / Ganondorf's side special (ftcaptainspecials.c): the start's on HeadN / L2ndNb (fp->parts[] direct: 34 / 25),
// the dash (SpecialS / SpecialAirS) on TransN with the facing
const RAPTOR = (st, j, g, a) => ({ sspecial: [st, j], sspecialAir: [st, j], sspecialHit: [g, 1, 'facing'], sspecialAirHit: [a, 1, 'facing'] });
const STATE = {
  fox: { ...SPACIE, ...REFLECT }, falco: { ...SPACIE, ...REFLECT },
  falcon: RAPTOR(0x491, 34, 0x492, 0x493), ganondorf: RAPTOR(0x50D, 25, 0x50E, 0x50F),
  dk: { sspecial: [0x4C6, 1], sspecialAir: [0x4C7, 1],   // Headbutt (TransN; ftdonkeyspecials.c)
    uspecial: [0x4CA, 0], uspecialAir: [0x4CA, 0],   // Spinning Kong (TopN)
    dspecialLoop: [0x4CC, 0, 'pos'] },   // Hand Slap: at TopN's place, each time the loop starts (efAsync: the joint's position)
  pluto: { uspecial: [0x4BB, 1, null, 24], uspecialAir: [0x4BC, 1, null, 24] },   // Spin Attack: TransN and L2ndNa (parts[] direct)
  jigglypuff: { uspecial: [0x4D6, 5], uspecialAir: [0x4D6, 5] },   // Sing (WaistN; ftpurin.c ftPr_Init_8013C94C)
  sheik: { uspecial: [0x504, 4, 'pos'], uspecialAir: [0x504, 4, 'pos'],   // Vanish: its start at HipN's place,
    uspecialGo: [0x505, 4, 'pos'], uspecialGoAir: [0x505, 4, 'pos'],   // its reappearing
    dspecial: [0x4FC, 43], dspecialAir: [0x4FC, 43] },   // Transform's start (R2ndNb, parts[] direct)
  luigi: { sspecial1: [0x50A, 4], sspecial2: [0x50A, 4], sspecial3: [0x50A, 4], sspecial1Air: [0x50A, 4], sspecial2Air: [0x50A, 4],   // Green Missile's launch / misfire (HipN)
    dspecial: [0x509, 0], dspecialAir: [0x509, 0] },   // Cyclone (on his root)
  mario: { dspecial: [0x47C, 0], dspecialAir: [0x47C, 0] },   // Tornado (on his root)
  ness: { dspecialHold: [0x4F0, 12], dspecialHoldAir: [0x4F0, 12] },   // PSI Magnet, as its start ends (L1stNb)
  samus: { uspecial: [0x482, 3], uspecialAir: [0x482, 3] },   // ftsamusspecialhi.c: 1154 on YRotN
  pikachu: { sspecialHold: [0x4BE, 4], sspecialHoldAir: [0x4BE, 4], sspecialFly: [0x4BF, 4],   // Skull Bash (HipN)
    dspecialHit: [0x4C0, 0], dspecialHitAir: [0x4C0, 0] },   // Thunder striking him: 1216 on TopN
  marth: { nspecialEnd: [0x4F2, 0], nspecialEndAir: [0x4F3, 0],   // ftMs_SpecialN: 1266 / 1267 on TopN
    dspecialHit: [0x4F1, 60, 'facing'], dspecialHitAir: [0x4F1, 60, 'facing'] },   // Counter: 1265 on RShoulderN
};
// (a move that chains into itself, as the loops here do, is one Melee motion that loops: its effect is made once)
export function stateFx(charId, move, f, ang) {
  const G = S.GLB, again = !!G && G.lastState === move; if (G) G.lastState = move;   // (per fighter)
  const t = STATE[charId] && STATE[charId][move]; if (!t || f > 1 || again) return;
  const c = fighterCtx(); if (!c) return;
  const [id, jn, x, j2] = t, j = joint(c, jn);
  if (x === 'pos') return efSpawn(c, id, { pos: jpos(c.fr, j, null), p: c.floor });
  if (j2 != null) return efSpawn(c, id, { j, j2: joint(c, j2) });
  efSpawn(c, id, { j, p: x === 'facing' ? c.facing : x === 'ang' ? ang || 0 : undefined });
}
// a script flag a special's C code reads: DK's Giant Punch (ftDk_SpecialN_Anim / NFull): flag 0 makes 1224 on the
// ground, 1225 in the air, on TopN with the facing
const FLAG = { dk: { nspecialEnd: 1, nspecialEndFull: 1, nspecialEndAir: 1, nspecialEndFullAir: 1 } };
export function flagFx(charId, move, n, v) {
  if (n !== 0 || !v || !(FLAG[charId] && FLAG[charId][move])) return;
  const c = fighterCtx(); if (c) efSpawn(c, FT.grounded ? 0x4C8 : 0x4C9, { j: joint(c, 0), p: c.facing });
}
// an effect where the C code makes it as its item goes (the fireballs' hand flashes on L1stNb, facing; Sheik's needle
// flash at the needle's start, a world point)
export function handFx(id, jn) { const c = fighterCtx(); if (c) efSpawn(c, id, { j: joint(c, jn), p: c.facing }); }
export function worldFx(id, world) { const c = fighterCtx(); if (c) efSpawn(c, id, { pos: _v.copy(world).applyMatrix4(c.fr.mi).toArray(), p: c.facing }); }
// Samus's Missile: 1155 where the missile starts (ftsamusspecials.c: joint 56, +x34 (1.0) along her facing)
export function missilePuff() {
  const c = fighterCtx(); if (!c) return;
  const p = jpos(c.fr, joint(c, 56), null); p[0] += 1.0 * c.facing; efSpawn(c, 0x483, { pos: p });
}
// The hit spark (ftcoll.c hit_effect_ids by element, spawnHitEffect / ftColl_80078538), made on the fighter that was hit,
// at a world point (Melee's: the collision point; here the hitbox's centre). kb: the hit's knockback (under ftCommonData
// x3F0, 180: the sized spark 1000, else 1011). lv: the hitbox's Hit SFX Severity (the 'hlv' script events).
const HIT_FX = { normal: 1000, ground: 1000, cape: 1000, fire: 1002, electric: 1001, slash: 1004, coin: 1145, ice: 1005, darkness: 1046 };
export function hitSpark(world, el, dmg, kb, lv = 0, variant = S.charId === 'samus' ? 1 : 0) {
  let id = HIT_FX[el || 'normal']; if (!id) return;
  const c = fighterCtx(); if (!c) return;
  const pos = _v.copy(world).applyMatrix4(c.fr.mi).toArray();
  if (id !== 1000) { efSpawn(c, id, { pos, p: c.facing }); return; }
  efSpawn(c, kb < 180 ? 1000 : 0x3F3, { pos, p: dmg });   // ftCommonData x3F0 = 180
  // a hit of sound level 1+ on a fighter of hit_spark_variant 0 (all here but Samus; the dummy: 0): 0x3EF one time in x3F4 = 4
  if (lv >= 1 && variant === 0 && Math.floor(Math.random() * 4) === 0) efSpawn(c, 0x3EF, { pos, p: c.facing });
}
export function throwFlag1(charId, move) {
  const t = TF1[charId] && TF1[charId][move]; if (!t) return;
  const c = fighterCtx(); if (!c) return;
  const [id, j, x] = t;
  efSpawn(c, id, id === 0x48F || id === 0x50B ? { j: joint(c, j), j2: joint(c, x) } : { j: joint(c, j), p: x });
}
// ---------- items (articles) ----------
// itGetJObjGrandchild: the item model's root's first grandchild, else the model
export const grandchild = o => (o.children[0] && o.children[0].children[0]) || o.children[0] || o;
// an item's effect, attached to its joint; efLib_DestroyAll(item): its generators go when the item is hidden or removed
const items = new Set();
export function efItem(id, obj, j = obj) {
  const c = fighterCtx(); if (!c || !obj) return null;
  const g = efSpawn(c, id, { j }); if (g) { items.add(obj); obj.userData.efLive = true; }
  return g;
}
export function efItemKill(obj) { if (obj && obj.userData.efLive) { genRemoveJObj(obj); obj.userData.efLive = false; items.delete(obj); } }
onPtclFrame(() => {
  for (const o of items) {
    let vis = !!o.parent; for (let p = o; vis && p; p = p.parent) if (!p.visible) vis = false;
    if (!vis) efItemKill(o);
  }
});
// Pikachu's Thunder cloud (ftpikachuspeciallw.c): 1219 at his position + PlPk +0xD0 (150) + 0xCC (-18) up
export function thunderCloud() { const c = fighterCtx(); if (c) efSpawn(c, 0x4C3, { pos: [0, 150 - 18, 0] }); }
// Quick Attack's zip (ftPk_SpecialHiStart1_Anim): 1012 at XRotN (joint 2), each frame ±3 at random, the last exact
export function quickAttackFx(last) {
  const c = fighterCtx(); if (!c) return;
  const p = jpos(c.fr, joint(c, 2), null);
  if (!last) { p[0] += 6 * Math.random() - 3; p[1] += 6 * Math.random() - 3; }
  efSpawn(c, 0x3F4, { pos: p });
}
// efSync_Spawn for the ids the fighters' C code makes itself (characters call this); a as above
export function efSpawn(c, id, a) {
  if (!c) return null;
  if (id < 0x250 || ((id / 1000) | 0) === 30) return gen(c, id, a.pos);
  const f = DISPATCH[id]; return f ? f(c, a) : null;
}

// ---------- the script's Graphic Effect event (ftCo_8009F834) ----------
const ATTACH = new Set([0x402, 0x403, 0x409, 0x412, 0x413, 0x414, 0x422, 0x487, 0x4D1, 0x4E5, 0x4E6, 0x4FE, 0x500, 0x501, 0x502]);
const ATTACH_OFF = new Set([0x446, 0x448, 0x4E1]);
const ATTACH_ATTR = new Set([0x415, 0x41E, 0x428, 0x429, 0x42A]);
const ATTACH_FLOOR = new Set([0x423, 0x424, 0x4C1, 0x4C2, 0x4C4, 0x4C5]);
const POS = new Set([0x3E9, 0x3EA, 0x3EB, 0x3EC, 0x3F3, 0x3F4, 0x3F6, 0x3FA, 0x3FB, 0x3FC, 0x405, 0x407, 0x40C, 0x40D, 0x40E, 0x40F,
  0x410, 0x411, 0x416, 0x41C, 0x41D, 0x41F, 0x421, 0x425, 0x426, 0x44B, 0x4E2, 0x4E3, 0x4E4]);
const POS_FACING = new Set([0x3ED, 0x3EF, 0x3F0, 0x3F1, 0x3F2, 0x3F5, 0x3FE, 0x400, 0x401, 0x4D9]);
const POS_FACING_FLOOR = new Set([0x3F7, 0x3F8, 0x3F9, 0x3FD, 0x3FF]);
// e: [frame, 'gfx', id, bone, x, y, z] (offsets ×256, as in the script)
export function scriptGfx(e, G) {   // G: another fighter's model record (colanim.js), else the bound one
  const id = e[2]; if (id >= 0x513 && id <= 0x515) return requestQuake(id - 0x512);   // camera quakes: 0x513-0x515 small / medium / large, anims 1-3 (quake.js)
  const c = fighterCtx(G); if (!c) return;
  // On TopN (bone 0) Melee's x is the facing way: our joint_00 has no facing turn of its own, so its offset goes in as
  // (z, y, x), as hitboxes.js reads bone 0 (Ness's forward air sparks sat to his side, not at his hands)
  const j = joint(c, e[3]), off = e[3] === 0 ? [e[6] / 256, e[5] / 256, e[4] / 256] : [e[4] / 256, e[5] / 256, e[6] / 256];
  const floor = c.floor;   // Melee's floor angle (floorAngle)
  if (id < 0x250 || ((id / 1000) | 0) === 30) return gen(c, id, jpos(c.fr, j, off));
  if (ATTACH.has(id)) return efSpawn(c, id, { j });
  if (ATTACH_OFF.has(id)) return efSpawn(c, id, { j, off });
  if (ATTACH_ATTR.has(id)) return efSpawn(c, id, { j, p: 1 });   // ft_data attribute x168 (an effect scale): 1.0 in every fighter's Pl*.dat
  if (ATTACH_FLOOR.has(id)) return efSpawn(c, id, { j, p: floor });
  const pos = jpos(c.fr, j, off);
  if (POS.has(id)) return efSpawn(c, id, { pos });
  if (id === 0x404 || id === 0x406) return efSpawn(c, id, { pos, p: floor });
  if (POS_FACING.has(id)) return efSpawn(c, id, { pos, p: c.facing });
  if (POS_FACING_FLOOR.has(id)) return efSpawn(c, id, { pos, facing: c.facing, ang: floor });
}
export { genKill };
