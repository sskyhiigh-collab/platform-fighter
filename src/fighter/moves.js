// Move-building helpers shared by the characters (hitbox chains, finishMoves, airCopy)
import { FT, fwdX, fwdZ } from './state.js';
import { STAND } from './poses.js';

// --- Captain Falcon's moves: a fast, heavy rushdown brawler. Frames count from 1. hb: hitboxes on a joint with radius, damage,
// launch angle (deg, 0 = forward, 90 = up, >90 = behind, 270 = straight down), base knockback and growth per 100%
// (m/frame). g: hitbox group (each group can connect once per move, so multi-hit moves use several groups).
// iasa: first frame you can act again. ac: aerial auto-cancel window (landing outside it is only 4 frames).
// charge: frame where holding the smash key (chargeKey) holds the move. tick(f): custom movement, returns true
// when it fully handled velocity this frame. onHit(): runs after a hit lands. helpless: ends in a helpless fall.
// Smash-style hitbox sets: several spheres along the striking limb, all in one group so the move hits once.
// The first sphere listed wins when two touch the target on the same frame, so the far tip comes first.
// o carries the hit's numbers (dmg, a, kb, kg, r = the tip's radius); the inner spheres are a little smaller.
const chain = (f, o, g, parts) => parts.map(([s, t, k], i) => ({ ...o, f, g, s, t, r: o.r * k, ...(i ? { quiet: true, fx: 0, sweet: false } : {}) }));
export const ARM = (side, f, o, g = 0) => chain(f, { snd: 'punch', ...o }, g, [[['el' + side, 'fist' + side], 1.75, 1], [['el' + side, 'fist' + side], 1.05, 0.9], [['el' + side, 'fist' + side], 0.45, 0.75], [['sh' + side, 'el' + side], 0.5, 0.65]]);
export const LEG = (side, f, o, g = 0) => chain(f, { snd: 'kick', ...o }, g, [[['kn' + side, 'foot' + side], 1.4, 1], [['foot' + side, 'toe' + side], 1.0, 0.85], [['kn' + side, 'foot' + side], 0.95, 0.9], [['kn' + side, 'foot' + side], 0.4, 0.75], [['hip' + side, 'kn' + side], 0.6, 0.65]]);
export const KNEE = (side, f, o, g = 0) => chain(f, { snd: 'kick', ...o }, g, [[['hip' + side, 'kn' + side], 1.15, 1], [['hip' + side, 'kn' + side], 0.55, 0.8], [['kn' + side, 'foot' + side], 0.4, 0.8]]);
export const ELBOW = (side, f, o, g = 0) => chain(f, { snd: 'punch', ...o }, g, [[['sh' + side, 'el' + side], 1.25, 1], [['sh' + side, 'el' + side], 0.6, 0.8], [['el' + side, 'fist' + side], 0.55, 0.8]]);

// ======================= Three more fighters (original characters; stand-in bodies until their models are added) =======================
export function finishMoves(M) {
  for (const m of Object.values(M)) m.keys = m.keys.map(([f, o]) => [f, { ...(m.base || STAND), ...o }]);
  for (const [n, m] of Object.entries(M)) m.name = n;
}
export const liftOff = (vy, h) => { FT.grounded = false; FT.state = 'aerial'; FT.ff = false; FT.vel.set(fwdX() * h, vy, fwdZ() * h); };
export const airCopy = (M, n, extra = {}) => { M[n + 'Air'] = { ...M[n], air: true, ...extra }; };
