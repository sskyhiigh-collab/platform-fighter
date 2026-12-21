// Primid Horde voicelines (Left 4 Dead 2 style): fighters comment on what happens in the match, with subtitles
// ("Fox: Keep your guard up, everyone!", SND_OPTS.subs). Files: sounds/primidhorde/<fighter>/<fighter>-<slug>.<ext>.
// - horde.js calls hordeVoice(event, ctx) at each moment below (never in a rollback re-run: isQuiet).
// - Who speaks is picked FIRST, evenly among the players whose fighter has a line for the event (Samus at half weight),
//   and only then which of that fighter's lines: Fox's long list gives him variety, not more airtime. Each fighter has a
//   cooldown, lines come from a shuffle bag (no repeat until the bag is empty), and one line plays at a time.
// - Two-character exchanges (EXCHANGES) can stand in for an event's single line: each at most once a match, at most one a
//   round; an exchange stops if a speaker goes down partway through.
// - Picks use a random roll seeded from the shared match state (round, K.O.s, spawns), so online peers pick alike.
// Events: start, round, metal, big, final, door, swarmed, streak, won, bad, down, revived, allyDown, crate, quiet, over.
import { ac, master, SND_OPTS } from '../core/audio.js';
import { S } from '../state.js';
import { FIGHTERS } from '../fighter/context.js';

import { NAMES, WEIGHT, LINES, EVENTS, CHANCE, SELF, OTHERS, EXCHANGES, castOf, BY_SIZE, EX_CHANCE, OPEN_GAP, OPEN_P, OPEN_STEP, OPEN_FIRST } from './horde-voice-data.js';
const COOLDOWN = 8000, GAP = 1200, EX_GAP = 250;   // ms; a fighter's quiet time after a line; between lines; between an exchange's lines
// Opener exchanges (on: 'open'): one pool for the match start and every ordinary round start (a special round's start is
// 'metal': its own lines and exchanges only). Spaced out: none within OPEN_GAP rounds of the last one, then a chance that
// grows each round after (OPEN_P, + OPEN_STEP a round); the match start's chance is OPEN_FIRST. Each still plays once a match.
// When none is due (or none is left), the start gets the usual single line. (Numbers: horde-voice-data.js)

// ---------- state (local: not simulation state) ----------
let V = null;
export const hordeVoicePreload = () => { if (V) preload(); };   // (a CPU teammate who joined mid-match: their lines)
export function hordeVoiceReset() { V = { bag: {}, last: {}, busyTo: 0, played: new Set(), exRound: -1, lastOpen: 1, n: 0, ex: null }; preload(); }
export const hordeVoiceState = () => V;   // (for console checks)
export function hordeVoiceStop() { if (V && V.ex) V.ex.dead = true; V = null; subs.hidden = true; }
const file = (ch, slug) => 'primidhorde/' + ch + '/' + ch + '-' + slug + LINES[ch][slug][0];
const BUF = {};
function preload() {
  if (!ac) return;
  for (const C of FIGHTERS) { const ch = C.charId; if (!LINES[ch]) continue;
    for (const slug in LINES[ch]) { const f = file(ch, slug); if (BUF[f] !== undefined) continue; BUF[f] = null;
      fetch('sounds/' + f).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => ac.decodeAudioData(b)).then(b => { BUF[f] = b; }).catch(() => { delete BUF[f]; }); } }
}
// the seeded roll: shared match state plus this client's count of picks (peers count the same events)
let seed = 1;
function rng() { seed = (seed + 0x6d2b79f5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

// ctx: { slot: the subject (a fighter slot), by: another slot (the reviver), H: horde state, players: [C], down: slot -> bool }
export function hordeVoice(event, ctx) {
  if (!V || !ac) return;
  const { H } = ctx;
  if (!H.round) return;   // (nothing before the match starts: the load-in countdown, horde.js FIRST)
  seed = (H.round * 7919 + H.killed * 131 + H.spawned * 17 + V.n++ * 1009 + event.length * 31 + (ctx.slot ?? 9)) | 0;
  const now = performance.now(); if (now < V.busyTo) return;
  const ps = ctx.players, chOf = s => (ps.find(C => C.slot === s) || {}).charId, has = ch => ps.some(C => C.charId === ch);
  const about = chOf(ctx.slot), by = chOf(ctx.by);
  // the match start or an ordinary round start: an opener exchange, if it's time for one
  if ((event === 'start' || event === 'round') && V.exRound !== H.round) {
    const since = H.round - V.lastOpen, p = event === 'start' ? OPEN_FIRST : since < OPEN_GAP ? 0 : Math.min(1, OPEN_P + OPEN_STEP * (since - OPEN_GAP));
    let open = EXCHANGES.filter(X => X.on === 'open' && !V.played.has(X.id) && castOf(X).every(has));
    const big = Math.max(0, ...open.map(X => castOf(X).length)); open = open.filter(X => castOf(X).length === big);   // (the biggest casts first)
    if (open.length && rng() < p) { const X = open[(rng() * open.length) | 0]; V.played.add(X.id); V.exRound = V.lastOpen = H.round; runExchange(X, ctx); return; }
  }
  if (rng() > (CHANCE[event] ?? 1)) return;
  // an exchange?
  if (V.exRound !== H.round) for (const X of BY_SIZE()) {
    if (X.on !== event || V.played.has(X.id) || !castOf(X).every(has) || (X.about && X.about !== about) || (X.by && X.by !== by) || (X.after && !V.played.has(X.after))) continue;
    if (rng() > EX_CHANCE) continue;
    V.played.add(X.id); V.exRound = H.round; runExchange(X, ctx); return;
  }
  // one line: who speaks first, then which line
  let cands = SELF.has(event) ? ps.filter(C => C.slot === ctx.slot) : ps.filter(C => !(OTHERS.has(event) && C.slot === ctx.slot) && !(ctx.down && ctx.down(C.slot) && event !== 'over'));
  cands = cands.filter(C => pool(C.charId, event, about).length);
  if (!cands.length) return;
  const rested = cands.filter(C => !(now - (V.last[C.charId] || -1e9) < COOLDOWN)); if (rested.length) cands = rested;
  const tot = cands.reduce((s, C) => s + (WEIGHT[C.charId] ?? 1), 0); let r = rng() * tot;
  const C = cands.find(C => (r -= WEIGHT[C.charId] ?? 1) < 0) || cands[cands.length - 1];
  const slug = fromBag(C.charId, event, pool(C.charId, event, about));
  play(C.charId, slug);
}
function pool(ch, event, about) {
  const L = EVENTS[ch] && EVENTS[ch][event]; if (!L) return [];
  return L.filter(s => { const m = s.match(/[@!+](\w+)$/); if (!m) return true; const op = s[s.length - m[0].length], f = m[1];
    return op === '@' ? about === f : op === '!' ? about !== f : FIGHTERS.some(C => !C.hAssist && C.charId === f); }).map(s => s.replace(/[@!+]\w+$/, ''));
}
function fromBag(ch, event, L) {   // a shuffle bag per fighter and event
  const k = ch + ':' + event; let b = V.bag[k]; b = b && b.filter(s => L.includes(s));
  if (!b || !b.length) { b = L.slice(); for (let i = b.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [b[i], b[j]] = [b[j], b[i]]; } }
  const s = b.pop(); V.bag[k] = b; return s;
}
function play(ch, slug, then) {
  const f = file(ch, slug), buf = BUF[f], now = performance.now();
  V.last[ch] = now;
  const len = buf ? buf.duration * 1000 : 1500;
  V.busyTo = now + len + GAP;
  if (buf) { const src = ac.createBufferSource(), g = ac.createGain(); src.buffer = buf; g.gain.value = 0.9; src.connect(g).connect(master); src.start(); }
  sub(NAMES[ch] + ': ', LINES[ch][slug][1], len);
  if (then) setTimeout(then, len + EX_GAP);
}
function runExchange(X, ctx) {
  const ex = V.ex = { dead: false }; let i = 0;
  const step = () => {
    if (ex.dead || !V || V.ex !== ex || i >= X.lines.length) return;
    const [ch] = X.lines[i];
    if (ctx.down && ctx.players.some(C => C.charId === ch && ctx.down(C.slot)) && !(X.on === 'down' && X.about === ch)) { ex.dead = true; return; }   // a speaker went down: stop
    const [c2, slug] = X.lines[i++]; play(c2, slug, i < X.lines.length ? step : null);
    if (i < X.lines.length) V.busyTo = Infinity; else V.busyTo = performance.now() + GAP + (BUF[file(c2, slug)] ? BUF[file(c2, slug)].duration * 1000 : 1500);
  };
  step();
}

// ---------- subtitles: "Name: line" at the bottom of the screen, up to two at once ----------
const subs = document.createElement('div'); subs.className = 'horde-subs'; subs.hidden = true; document.body.append(subs);
function sub(name, text, len) {
  if (SND_OPTS.subs === false || !S.arena) return;
  subs.hidden = false;
  const p = document.createElement('p'), b = document.createElement('b'); b.textContent = name; p.append(b, text); subs.append(p);
  while (subs.children.length > 2) subs.firstChild.remove();
  setTimeout(() => { p.classList.add('out'); setTimeout(() => { p.remove(); if (!subs.children.length) subs.hidden = true; }, 400); }, len + 900);
}
