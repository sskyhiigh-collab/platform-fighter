// Victory animations: one per fighter, played by the winner facing the camera (state 'victory').
// Each is a list of [frame, pose] keys (60 fps); after the last key the pose holds with a little life in it.
import { pose, sampleKeys } from '../fighter/poses.js';

const TAU = Math.PI * 2;
function win(list, after) {
  const keys = list.map(([f, o]) => [f, pose(o)]), end = keys[keys.length - 1][0];
  return (out, f) => {
    sampleKeys(keys, f, out);
    if (f > end) { out.y += Math.sin(f * 0.08) * 0.008; if (after) after(out, f - end); }
  };
}

// Pound-for-pound pride: winds up, throws a huge uppercut at the sky, then drops into his boxer's guard and shadowboxes
const GUARD = { y: -0.05, lean: 0.12, hP: -0.1, aLf: 1.0, aLo: 0.35, aLe: 2.1, aRf: 0.9, aRo: 0.35, aRe: 2.2, lLf: 0.35, lLk: 0.45, lRf: -0.25, lRk: 0.4, lLo: 0.18, lRo: 0.18 };
const donny = win([
  [0, {}],
  [14, { y: -0.14, lean: 0.35, tY: -0.55, aRf: -0.4, aRe: 1.7, aLf: 0.9, aLe: 1.9, lLf: 0.55, lLk: 0.9, lRf: -0.3, lRk: 0.6 }],
  [24, { y: 0.05, lean: -0.18, hP: -0.4, tY: 0.35, aRf: 2.95, aRo: 0.12, aRe: 0.12, aLf: 0.6, aLe: 2.0, lLf: 0.12, lLk: 0.15, lRf: -0.12, lRk: 0.1 }],
  [62, { y: 0.03, lean: -0.15, hP: -0.35, tY: 0.3, aRf: 2.9, aRo: 0.15, aRe: 0.2, aLf: 0.6, aLe: 2.0, lLf: 0.12, lLk: 0.15, lRf: -0.12, lRk: 0.1 }],
  [80, GUARD],
], (o, t) => { const p = Math.sin(t * 0.22); o.aRf += Math.max(0, p) * 0.7; o.aRe -= Math.max(0, p) * 1.6; o.aLf += Math.max(0, -p) * 0.7; o.aLe -= Math.max(0, -p) * 1.6; o.y += Math.abs(Math.cos(t * 0.22)) * 0.025; });

// Showing off: crouch, a tucked backflip, a stuck landing, then a cocky point at the camera with a hand on the hip
const TUCK = { lean: 0.5, hP: 0.3, aLf: 1.2, aLe: 1.6, aRf: 1.2, aRe: 1.6, lLf: 1.5, lLk: 2.2, lRf: 1.5, lRk: 2.2 };
const spark = win([
  [0, {}],
  [8, { y: -0.2, lean: 0.4, aLf: -0.7, aRf: -0.7, lLf: 0.9, lLk: 1.6, lRf: 0.9, lRk: 1.6 }],
  [14, { ...TUCK, y: 0.4, flip: -0.6 }],
  [32, { ...TUCK, y: 0.35, flip: -TAU + 0.3 }],
  [40, { y: -0.16, lean: 0.25, flip: -TAU, aLo: 1.1, aRo: 1.1, lLf: 0.8, lLk: 1.3, lRf: 0.8, lRk: 1.3 }],
  [58, { flip: -TAU, lean: -0.1, hP: 0.12, tY: 0.35, aRf: 1.55, aRo: 0.08, aRe: 0.05, aLf: 0.3, aLo: 0.55, aLe: 2.1, lLf: 0.2, lLk: 0.15, lRf: -0.25, lRk: 0.35, lRo: 0.2 }],
], (o, t) => { o.y += Math.abs(Math.sin(t * 0.12)) * 0.02; o.hP += Math.sin(t * 0.06) * 0.05; });

// The officer's salute: blade raised before the face, swept down and out, a short formal bow, then he stands at ease, unsmiling
const baron = win([
  [0, {}],
  [20, { aRf: 1.55, aRe: 1.5, aRo: -0.1, tY: 0.1, hP: 0.05 }],
  [46, { aRf: 1.55, aRe: 1.5, aRo: -0.1, tY: 0.1, hP: 0.05 }],
  [62, { aRf: 0.35, aRo: 0.8, aRe: 0.15, tY: -0.15 }],
  [80, { lean: 0.35, hP: 0.35, aRf: 0.5, aRo: 0.7, aRe: 0.15, aLf: -0.45, aLe: 1.5, aLo: 0.1 }],
  [104, { lean: 0.35, hP: 0.35, aRf: 0.5, aRo: 0.7, aRe: 0.15, aLf: -0.45, aLe: 1.5, aLo: 0.1 }],
  [126, { hP: -0.06, aRf: 0.3, aRo: 0.55, aRe: 0.2, aLf: -0.45, aLe: 1.5, aLo: 0.1, lLo: 0.12, lRo: 0.12 }],
]);

// Rears up and drums his chest, then throws both arms up to the sun that powers him
const ganno = (() => {
  const keys = [[0, {}], [12, { lean: 0.05, y: -0.05, lLf: 0.4, lLk: 0.8, lRf: 0.4, lRk: 0.8, lLo: 0.3, lRo: 0.3, aLf: 1.4, aLe: 2.0, aRf: 1.4, aRe: 2.0, aLo: 0.5, aRo: 0.5 }]];
  for (let i = 0; i < 8; i++) {
    const L = i % 2 === 0, k = 18 + i * 6;
    keys.push([k, { lean: -0.05, hP: -0.2, y: -0.05, lLf: 0.4, lLk: 0.8, lRf: 0.4, lRk: 0.8, lLo: 0.3, lRo: 0.3,
      aLf: L ? 1.05 : 1.6, aLe: L ? 2.4 : 1.5, aLo: L ? 0.15 : 0.75, aRf: L ? 1.6 : 1.05, aRe: L ? 1.5 : 2.4, aRo: L ? 0.75 : 0.15 }]);
  }
  keys.push([84, { lean: -0.25, hP: -0.65, y: -0.03, aLf: 2.8, aRf: 2.8, aLo: 0.45, aRo: 0.45, aLe: 0.3, aRe: 0.3, lLo: 0.3, lRo: 0.3, lLf: 0.3, lLk: 0.5, lRf: 0.3, lRk: 0.5 }]);
  return win(keys, (o, t) => { const s = Math.sin(t * 0.1) * 0.12; o.aLo += s; o.aRo -= s; o.hP += Math.sin(t * 0.05) * 0.06; });
})();

// Not sure he really won: scratches his head, scuffs a toe, then a goofy spin jump and an awkward thumbs-up
const SCRATCH = { aRf: 2.5, aRo: 0.3, hP: 0.25, tY: -0.25, lean: 0.08, lRf: 0.15 };
const dave = win([
  [0, {}],
  [18, { ...SCRATCH, aRe: 2.3 }], [26, { ...SCRATCH, aRe: 1.95 }], [34, { ...SCRATCH, aRe: 2.3 }], [42, { ...SCRATCH, aRe: 1.95 }], [50, { ...SCRATCH, aRe: 2.3 }],
  [62, { hP: 0.32, lean: 0.12, aLf: 0.2, aRf: 0.2, aLo: 0.1, aRo: 0.1, aLe: 0.3, aRe: 0.3, lRf: 0.35, lRk: 0.6, lRo: -0.1 }],
  [72, { hP: 0.32, lean: 0.12, aLf: 0.2, aRf: 0.2, aLo: 0.1, aRo: 0.1, aLe: 0.3, aRe: 0.3, lRf: -0.1, lRk: 0.3 }],
  [82, { hP: 0.32, lean: 0.12, aLf: 0.2, aRf: 0.2, aLo: 0.1, aRo: 0.1, aLe: 0.3, aRe: 0.3, lRf: 0.35, lRk: 0.6, lRo: -0.1 }],
  [94, { y: -0.14, lLf: 0.6, lLk: 1.0, lRf: 0.6, lRk: 1.0, aLo: 0.3, aRo: 0.3 }],
  [106, { y: 0.2, spin: Math.PI, aLo: 1.45, aRo: 1.45, aLe: 0.1, aRe: 0.1, lLf: 0.4, lLk: 0.9, lRf: -0.3, lRk: 0.6, hP: -0.2 }],
  [120, { spin: TAU, aLo: 1.4, aRo: 1.4, aLe: 0.1, aRe: 0.1 }],
  [138, { spin: TAU, aRf: 1.45, aRe: 1.3, aRo: -0.15, aLf: 0.1, aLo: 1.0, aLe: 0.3, lean: -0.08, hP: 0.05, tY: 0.2, lLo: 0.1, lRo: 0.15 }],
], (o, t) => { o.tY += Math.sin(t * 0.09) * 0.08; });

export const WINS = { donny, spark, baron, ganno, dave };   // Boy From Pluto plays his own victory clips
