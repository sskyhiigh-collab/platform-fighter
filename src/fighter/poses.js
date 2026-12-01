// Poses: P0 joint angles, pose(), base poses and looks, keyframe sampling, computePose
import { S } from '../state.js';
import { srnd, wrap } from '../core/util.js';
import { CUR, FT, TGT, fwdX, fwdZ, hsp } from './state.js';
import { J } from './body.js';
import { applyGlbPose } from './rig.js';

// --- Poses: named joint angles (radians), blended every frame ---
const P0 = { y: 0, flip: 0, twist: 0, spin: 0, roll: 0, lean: 0, tY: 0, hP: 0, hL: 0, aLf: 0, aLo: 0, aLe: 0, aRf: 0, aRo: 0, aRe: 0, lLf: 0, lLo: 0, lLk: 0, lRf: 0, lRo: 0, lRk: 0 };
const PK = Object.keys(P0);
export const STAND = { ...P0, y: -0.01, lean: 0.04, aLf: 0.05, aLo: 0.22, aLe: 0.35, aRf: 0.05, aRo: 0.22, aRe: 0.35, lLf: 0.08, lLo: 0.06, lLk: 0.14, lRf: 0.08, lRo: 0.06, lRk: 0.14 };
export const pose = o => ({ ...STAND, ...o });
export const CROUCH = pose({ y: -0.22, lean: 0.35, hP: -0.3, aLf: 0.6, aLo: 0.35, aLe: 1.2, aRf: 0.6, aRo: 0.35, aRe: 1.2, lLf: 1.0, lLk: 1.7, lRf: 1.0, lRk: 1.7, lLo: 0.18, lRo: 0.18 });
const SQUAT = pose({ y: -0.18, lean: 0.4, hP: -0.2, aLf: -0.6, aRf: -0.6, aLe: 0.4, aRe: 0.4, aLo: 0.3, aRo: 0.3, lLf: 0.9, lLk: 1.5, lRf: 0.9, lRk: 1.5, lLo: 0.15, lRo: 0.15 });
const RISE = pose({ y: 0.02, lean: -0.1, hP: 0.1, aLf: 0.3, aLo: 1.2, aLe: 0.4, aRf: 0.3, aRo: 1.2, aRe: 0.4, lLf: 0.6, lLk: 1.2, lRf: -0.1, lRk: 0.4 });
const FALL = pose({ lean: 0.05, hP: 0.2, aLf: 0.2, aLo: 1.5, aLe: 0.2, aRf: 0.2, aRo: 1.5, aRe: 0.2, lLf: 0.25, lLk: 0.5, lRf: 0.1, lRk: 0.25 });
const TUCK = pose({ y: 0.05, lean: 0.5, hP: 0.4, aLf: 1.2, aLe: 1.6, aRf: 1.2, aRe: 1.6, lLf: 1.5, lLk: 2.2, lRf: 1.5, lRk: 2.2 });
const SKID = pose({ y: -0.1, lean: -0.3, aLf: 0.6, aLo: 0.9, aRf: 0.6, aRo: 0.9, lLf: 0.9, lLk: 0.3, lRf: -0.2, lRk: 1.0 });
const SHIELD = pose({ y: -0.08, lean: 0.25, hP: -0.1, aLf: 1.2, aLo: -0.3, aLe: 1.9, aRf: 1.2, aRo: -0.3, aRe: 1.9, lLf: 0.4, lLk: 0.7, lRf: -0.15, lRk: 0.4, lLo: 0.2, lRo: 0.2 });
const DASH = pose({ y: -0.04, lean: 0.55, hP: -0.35, aLf: -0.9, aLe: 0.5, aRf: 0.7, aRe: 1.0, lLf: 0.9, lLk: 0.4, lRf: -0.7, lRk: 0.9 });
const RUN = pose({ y: -0.03, lean: 0.35, hP: -0.2, aLe: 1.2, aRe: 1.2, aLo: 0.2, aRo: 0.2 });
export const HOLD = pose({ y: -0.06, lean: 0.22, hP: -0.15, aLf: 1.25, aRf: 1.25, aLe: 0.7, aRe: 0.7, aLo: 0.02, aRo: 0.02, lLf: 0.4, lLk: 0.55, lRf: -0.3, lRk: 0.45 });
const PUMMEL = { ...HOLD, lRf: 1.35, lRk: 2.0, lean: 0.38, y: 0.0, lLk: 0.3 };
const SPOT = pose({ y: -0.14, lean: 0.45, hP: -0.3, tY: 0.7, twist: -0.4, roll: 0.2, aLf: 1.1, aRf: 1.1, aLe: 1.9, aRe: 1.9, lLf: 0.8, lLk: 1.4, lRf: -0.4, lRk: 0.9 });
const HELPLESS = pose({ lean: 0.3, hP: 0.5, aLf: -0.3, aLo: 0.6, aLe: 0.1, aRf: -0.3, aRo: 0.6, aRe: 0.1, lLf: 0.2, lLk: 0.7, lRf: 0.4, lRk: 0.9 });
// Locomotion looks per fighter: 'base' is the original set, 'donny' and 'spark' the energetic ones.
// b: how fast poses blend; ab: attack blend; pk: how many stride cycles the legs make per cycle of travel
export const LOOKS = {
  base: { b: 0.35, stand: STAND, crouch: CROUCH, squat: SQUAT, rise: RISE, fall: FALL, land: SQUAT, skid: SKID,
    dash: (o, f) => f < 5 ? Object.assign(o, DASH) : cyclePose(o, RUN, FT.phase, 0.9, 1.4, 0.9, 0.05),
    run: o => cyclePose(o, RUN, FT.phase, 0.9, 1.4, 0.9, 0.05), walk: o => cyclePose(o, STAND, FT.phase, 0.55, 0.7, 0.4, 0.03),
    idle: o => { Object.assign(o, STAND); o.y += Math.sin(FT.t * 0.07) * 0.012; o.aLo += Math.sin(FT.t * 0.07) * 0.04; o.aRo = o.aLo; } },
};

function cyclePose(out, base, ph, leg, knee, arm, bob) {
  Object.assign(out, base);
  const s = Math.sin(ph), c = Math.cos(ph);
  out.lLf += leg * s; out.lRf -= leg * s;
  out.lLk += knee * Math.max(0, c); out.lRk += knee * Math.max(0, -c);
  out.aLf -= arm * s; out.aRf += arm * s;
  out.tY = 0.15 * s;
  out.y += bob * (Math.abs(c) - 0.6);
}
export function sampleKeys(keys, f, out) {
  if (f <= keys[0][0]) return Object.assign(out, keys[0][1]);
  for (let i = 1; i < keys.length; i++) if (f <= keys[i][0]) {
    const [f0, a] = keys[i - 1], [f1, b] = keys[i];
    let t = (f - f0) / (f1 - f0); t = t * t * (3 - 2 * t);
    for (const k of PK) out[k] = a[k] + (b[k] - a[k]) * t;
    return out;
  }
  return Object.assign(out, keys[keys.length - 1][1]);
}
export function applyPose(p) {
  J.hips.position.y = 0.62 + p.y; J.hips.rotation.set(p.flip, p.twist + p.spin, p.roll);
  J.torso.rotation.set(p.lean, p.tY, 0);
  J.head.rotation.set(p.hP, 0, 0);
  J.shL.rotation.set(-p.aLf, 0, p.aLo); J.elL.rotation.x = -p.aLe;
  J.shR.rotation.set(-p.aRf, 0, -p.aRo); J.elR.rotation.x = -p.aRe;
  J.hipL.rotation.set(-p.lLf, 0, p.lLo); J.knL.rotation.x = p.lLk;
  J.hipR.rotation.set(-p.lRf, 0, -p.lRo); J.knR.rotation.x = p.lRk;
  if (S.GLB.ready && !S.GLB.clips) applyGlbPose(p);   // clip fighters are posed by animTick (clips.js)
}
const CARRY = pose({ y: -0.04, lean: 0.05, aLf: 2.9, aRf: 2.9, aLe: 1.1, aRe: 1.1, aLo: 0.3, aRo: 0.3 });

// --- Pose selection per state ---
export function computePose() {
  const f = FT.f;
  let b = 0.35;
  switch (FT.state) {
    case 'idle': case 'turn':
      S.LOOK.idle(TGT); b = S.LOOK.b;
      break;
    case 'walk': S.LOOK.walk(TGT); b = S.LOOK.b; break;
    case 'dash': S.LOOK.dash(TGT, f); b = f < 5 ? 0.6 : S.LOOK.b; break;
    case 'run': S.LOOK.run(TGT); b = S.LOOK.b; break;
    case 'skid': Object.assign(TGT, S.LOOK.skid); break;
    case 'crouch': Object.assign(TGT, S.LOOK.crouch); break;
    case 'jumpsquat': Object.assign(TGT, S.LOOK.squat); b = 0.6; break;
    case 'land': Object.assign(TGT, f < FT.lag * 0.6 ? S.LOOK.land : S.LOOK.stand); b = f < 3 ? 0.7 : 0.4; break;
    case 'shield': Object.assign(TGT, SHIELD); break;
    case 'air':
      if (FT.airAnim === 'djump' && FT.airF < 26) { Object.assign(TGT, TUCK); TGT.flip = FT.airF / 26 * Math.PI * 2; b = 0.6; }
      else if (FT.vel.y > 0.04) Object.assign(TGT, S.LOOK.rise);
      else {
        Object.assign(TGT, S.LOOK.fall);
        const fl = Math.sin(FT.t * 0.35) * 0.25; TGT.aLf += fl; TGT.aRf -= fl; TGT.lLf -= fl * 0.8; TGT.lRf += fl * 0.8;
        if (FT.ff) { TGT.aLo = 2.6; TGT.aRo = 2.6; TGT.lean = -0.1; TGT.lLk = 0.2; TGT.lRk = 0.2; TGT.lLf = 0.1; TGT.lRf = -0.1; }
      }
      if (S.LOOK !== LOOKS.base) {   // lean into the drift
        const along = FT.vel.x * fwdX() + FT.vel.z * fwdZ();
        TGT.lean += Math.max(-0.3, Math.min(0.3, along * 2.2));
      }
      break;
    case 'hold': Object.assign(TGT, HOLD); if (FT.pf > 5) Object.assign(TGT, PUMMEL); break;
    case 'carry': if (hsp() > 0.01) cyclePose(TGT, CARRY, FT.phase, 0.5, 0.8, 0, 0.03); else Object.assign(TGT, CARRY); break;
    case 'roll': {
      Object.assign(TGT, TUCK);
      const t = Math.max(0, Math.min(1, (f - 1) / 14));
      TGT.flip = FT.rollFlip * t * Math.PI * 2; TGT.y = -0.25 + 0.15 * Math.sin(t * Math.PI); b = 0.6;
      if (f > 16) Object.assign(TGT, S.LOOK.stand);
      break;
    }
    case 'spotdodge': Object.assign(TGT, f >= 2 && f <= 16 ? SPOT : S.LOOK.stand); b = 0.5; break;
    case 'airdodge': Object.assign(TGT, TUCK); TGT.spin = f * 0.5; b = 0.5; break;
    case 'hitstun':     // launched: tumble while the knockback is strong, otherwise reel back
      if (FT.grounded) Object.assign(TGT, S.LOOK.land);
      else { Object.assign(TGT, HELPLESS); TGT.lean = -0.4; if (FT.stun > 24) { TGT.flip = -FT.f * 0.22; b = 0.6; } }
      break;
    case 'grabbed': Object.assign(TGT, HELPLESS); TGT.lean = -0.25; TGT.roll = Math.sin(FT.t * 0.3) * 0.12; break;
    case 'victory': (S.WIN || LOOKS.base.idle)(TGT, f); b = 0.3; break;
    case 'fallspecial': Object.assign(TGT, HELPLESS); TGT.roll = Math.sin(FT.t * 0.2) * 0.15; break;
    case 'attack': case 'aerial':
      sampleKeys(FT.move.keys, f, TGT); b = f <= 1 ? 0.5 : S.LOOK.ab || 0.8;
      if (FT.hold && !FT.quiet) { TGT.y += (srnd() - 0.5) * 0.02; TGT.tY += (srnd() - 0.5) * 0.05; }
      break;
  }
  { const st = FT.state, ft = S.LOOK.quad ? (st === 'air' || st === 'fallspecial' ? 0.55 : 1) : st === 'run' || st === 'dash' && f > 3 || st === 'walk' ? 0.1 : st === 'air' || st === 'fallspecial' ? 0.55 : 1;
    S.GLB.fist += (ft - S.GLB.fist) * 0.3; }
  for (const k of PK) {
    const d = TGT[k] - CUR[k];
    CUR[k] += (k === 'flip' || k === 'spin' || k === 'twist' || k === 'roll' ? wrap(d) : d) * b;   // spins take the short way round
  }
}
