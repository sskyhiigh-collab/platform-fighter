// Moves from Melee-style frame data (characters/<id>-frames.js, generated from the frame data JSON): each entry
// becomes a move playing the clip of the same name.
// Hit windows: windows that touch (one ends the frame before the next starts) and change their boxes are one hit
// that changes strength (a clean hit fading to a late one): a target hit by one can't be hit by the next. A gap, or
// the same boxes again, starts a new hit (multi-hit moves). Within a window the boxes are in priority order.
// Elements: 'grab' boxes catch instead of hitting; 'ground' buries a grounded target; 'slash' sounds like a blade;
// 'fire' / 'electric' change the sparks (electric also hitlag, see melee.js).
// projectiles: frames on which the move fires its shot (m.fire, set by the character). projectileHitboxes: the shot's
// own hitboxes, by state (m.shotHb: { st, dmg, size, a, bkb, kbg, wdsk, el }, size in model units; projectiles.js).
import { STAND } from './poses.js';
import { MU } from './melee.js';

const SND = (s, el) => el === 'slash' ? 'sword' : (s & 31) === 2 ? 'kick' : 'punch';
export function boxes(d) {
  const hb = [], gb = []; let set = -1, last = -9, prev = '';
  for (const w of d.hitFrames) {
    const sig = w.hitboxes.map(b => b.bone + ':' + b.damage).join();
    if (w.start > last + 1 || sig === prev) set++;
    last = w.end; prev = sig;
    w.hitboxes.forEach((b, i) => {
      const h = { f: [w.start, w.end], g: set, bone: b.bone, o: [b.x, b.y, b.z], size: b.size, r: 0.3, dmg: b.damage, a: b.angle,
        bkb: b.baseKb, kbg: b.kbGrowth, wdsk: b.weightDepKb, el: b.element, sd: b.shieldDamage, sfx: b.sfx,
        hg: b.hitGrounded, ha: b.hitAirborne, hi: b.hitboxInteraction, snd: SND(b.sfx, b.element), quiet: i > 0, slot: i };   // (slot: its place in the window, as Melee's hitbox ID: the sweep carries across touching windows)
      if (b.element === 'fire' || b.element === 'electric') h.fx = b.damage >= 15 ? 1 : 0;
      if (b.element === 'ground') h.bury = true;
      if (b.element === 'empty') h.det = true;   // Melee's detect boxes (no damage): the move's onDetect(T) (Gerudo Dragon's reach)
      (b.element === 'grab' || b.element === 'empty' ? gb : hb).push(h);
    });
  }
  return { hb, gb };
}
// FD: the character's frame data; n: the entry (and clip) name; o: extra move fields
export function fromFD(FD, n, o = {}) {
  const d = FD[n];
  if (!d) throw new Error('frame data has no ' + n);
  const { hb, gb } = boxes(d);
  const m = { clip: n, total: d.totalFrames, iasa: d.iasa ?? d.totalFrames, hb, keys: [[0, { ...STAND }]], lagSet: true };
  if (gb.length) m.gb = gb;
  if (d.chargeFrame) { m.charge = d.chargeFrame; m.chargeClip = n + '_charge'; }
  if (d.landingLag != null) { m.landLag = d.landingLag; m.lcLag = d.lcancelledLandingLag; m.ac = [d.autoCancelBefore, d.autoCancelAfter]; m.landClip = n + '_landing'; }
  if (d.throw) {
    const t = d.throw;
    // a back throw's angle can be written as if he had turned round (45 = 45 degrees up and away behind him): mirror it
    const a = /bthrow/.test(n) && t.angle < 90 ? 180 - t.angle : t.angle;
    m.throw = { dmg: t.damage, a, bkb: t.baseKb, kbg: t.kbGrowth, wdsk: t.weightDepKb, snd: 'punch' };
  }
  if (d.ev) m.ev = d.ev;   // Melee's script events (fighter/events.js)
  if (d.projectiles && d.projectiles.length) m.shots = d.projectiles;
  if (d.projectileHitboxes) m.shotHb = d.projectileHitboxes.hitboxes.map(b => ({ st: b.state, dmg: b.damage, size: b.size, a: b.angle, bkb: b.baseKb, kbg: b.kbGrowth, wdsk: b.weightDepKb, el: b.element }));
  return Object.assign(m, o);
}
// The pummel: its damage, length and hit frame (3 damage on frame 4 if the data has no hit window)
// Ultimate's hit records: re-issued hitboxes (ATTACK again, no AttackModule::clear_all) keep the targets already hit, so
// windows that follow on with no gap are one hit (boxes() starts a new hit at an identical window, Melee's rule). For the
// Ultimate ports' moves: regroups m.hb by gaps only.
export function ultGroups(moves) {
  for (const m of Object.values(moves)) {
    if (!m || !m.hb || !m.hb.length) continue;
    const ws = [...new Set(m.hb.map(h => h.f[0] + ':' + h.f[1]))].map(k => k.split(':').map(Number)).sort((a, b) => a[0] - b[0]);
    let g = -1, last = -9; const G = {};
    for (const [a, b] of ws) { if (a > last + 1) g++; G[a + ':' + b] = g; last = Math.max(last, b); }
    for (const h of m.hb) h.g = G[h.f[0] + ':' + h.f[1]];
  }
}
export function pummelFD(FD) {
  const p = FD.pummel, w = p && p.hitFrames[0];
  return { dmg: w ? w.hitboxes[0].damage : 3, total: p ? p.totalFrames : 14, hitF: w ? w.start : 4 };
}
// Hit windows added in code, in the frame data's own shape (for moves the data left without hitboxes). They count as
// new hits after the move's existing ones. hit(): one hitbox, offsets and size in model units.
export const hit = (bone, x, y, z, size, damage, angle, baseKb, kbGrowth, element = 'normal', sfx = 65) =>
  ({ bone, x, y, z, size, damage, angle, baseKb, kbGrowth, weightDepKb: 0, element, shieldDamage: 0, sfx, hitGrounded: true, hitAirborne: true, hitboxInteraction: 3 });
export function addHits(m, hitFrames) {
  const { hb } = boxes({ hitFrames }), g0 = m.hb.reduce((x, h) => Math.max(x, h.g + 1), 0);
  for (const h of hb) { h.g += g0; m.hb.push(h); }
  return m;
}
// A character's movement from its attributes file (Melee units, converted with MU like the knockback). Jump heights
// become take-off speeds under that gravity; fields the file doesn't have (accelerations, wavedash, jump drift) stay as
// they are in `base`.
export function faFromAttr(a, base) {
  const v = h => Math.sqrt(2 * a.gravity * h) * MU;
  return { ...base, weight: a.weight / 100, gravity: a.gravity * MU, terminal: a.fallSpeed * MU, fastFall: a.fastFallSpeed * MU,
    walkMax: a.walkSpeed * MU, runMax: a.runSpeed * MU, dashInit: a.initialDash * MU, dashMax: Math.max(a.initialDashSpeed, a.runSpeed) * MU, dashFrames: a.dashFrames,
    friction: a.traction * MU, airFriction: a.airFriction * MU, airMax: a.airSpeed * MU, airAccel: (a.airAccelerationBase + a.airAccelerationAdditional) * MU,
    jumpSquat: a.jumpSquat, fullHop: v(a.jumpHeight), shortHop: v(a.shortHopHeight), djump: v(a.doubleJumpHeight), landLag: a.emptyLandingLag, wallJump: !!a.canWallJump,
    maxJumps: a.maxJumps || base.maxJumps };   // jumps incl. the ground one (Samus's fa has none of its own: without this she had no double jump)
}
// A character's grabs and throws file: grab active frames and length, pummel damage, and each throw's launch
// (a back throw written as if turned round, under 90 degrees, is mirrored). carry_* are the cargo throws.
const CARGO = { carry_fthrow: 'cthrow', carry_bthrow: 'cbthrow', carry_uthrow: 'cuthrow', carry_dthrow: 'cdthrow' };
export function applyThrows(M, T) {
  for (const [k, t] of Object.entries(T)) {
    const m = M[CARGO[k] || k]; if (!m) continue;
    if (t.element === 'grab') {
      if (t.firstActive != null && m.gb) for (const b of m.gb) b.f = [t.firstActive, t.lastActive];
      if (t.totalFrames) m.total = m.iasa = t.totalFrames;
    } else if (k === 'pummel') { if (t.damage != null) m.dmg = t.damage; }
    else if (t.damage != null && m.throw) {
      const a = /bthrow/.test(k) && t.angle < 90 ? 180 - t.angle : t.angle;
      Object.assign(m.throw, { dmg: t.damage, a, bkb: t.baseKb ?? 0, kbg: t.kbGrowth ?? 100, wdsk: t.weightDepKb ?? 0 });
    }
  }
}
// Every move's name field, after a character's table is complete
export const nameMoves = M => { for (const [n, m] of Object.entries(M)) m.name = n; return M; };
