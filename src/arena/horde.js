// Primid Horde: a 1-4 player co-op survival mode after Call of Duty Zombies (and Left 4 Dead 2), against Brawl's
// Primids (primid.js), on The Research Facility (melee-maps.js RESEARCH_FACILITY; Primid Test Map 1 too), each map's layout in M.horde.
// Its state (H) and the Primids are simulation state: ticked once a frame from worldTick (world.js), saved, loaded and
// hashed with the world (saveWorld / loadWorld / hashWorld), and driven by the simulation RNG (srnd).
// Rules (CoD's, renamed for Smash):
// - Rounds end on kills, not a clock: when the round's last Primid is K.O.'d, a 12 s break, then the next round.
// - Endless survival ends when every player is down; Easy / Normal / Hard end in a win after 10 / 20 / 30 rounds.
// - Each round: the Primid quota (Black Ops' formula: 24-based, more per player, a share of it in rounds 1-5), their
//   health (round 1's, x1.25 every 5 rounds up to x2: primidHp) and their speed (a roll of round x 8 + 0-35:
//   walkers, runners, sprinters) all rise. At most 24 on the map (+6 per extra player); the next comes out as one falls,
//   at the spawn delay (2 s x 0.95 per round, down to 0.1 s).
// - Special rounds every 5-7 rounds: Metal Primids (Brawl's, tougher, hit harder, don't flinch) instead; the last one
//   drops a Max Ammo (Brawl's metal crate). Power-ups also drop: Max Ammo, the Smash Ball (Insta-Kill), the Assist Trophy (a CPU ally).
// - Coins (CoD's points): 10 a hit, 60 a K.O., 100 a headshot K.O., 130 a melee K.O., 10 a board repaired (500 a round
//   at most from boards). Everyone starts with 500.
// - Barriers: each window has 6 boards. Primids come out of the Shadow Bugs in its yard, tear the boards off one by one
//   and climb in. Hold G at a window to put boards back. Players can't go through windows.
// - Doors: G buys one open (750 / 1000); the rooms behind it then spawn Primids too.
// - The Exit (a map's door marked exit): buyable only once every other door is open, and the dearest. On a capped
//   difficulty, reaching the final round with it still shut is a game over; open, it becomes the way out to the
//   final boss fight (H.portal) in the final round: Master Hand (horde-boss.js). Opening it early ends nothing.
// - Wall-buys: the Blaster (500) in the start room, the Machine Gun (1000) in Final Destination's hall; buying it
//   again buys ammo for half. Every other Star Fox Assault gun only comes from the Mystery Crate.
// - The Mystery Crate (CoD's Mystery Box): 950 coins, a 4 s spin, then 12 s to take the gun (G). After 4 uses it can
//   turn up Mr. Saturn (the Teddy Bear) instead: the coins come back and it moves to another spot.
// - Down, not out: at 0 health a player goes down for 30 s; a teammate holding G beside them for 4 s revives them.
//   Bleeding out leaves them out until the next round. Solo, going down ends the game. Health comes back 4 s after
//   the last hit.
// - Perks (CoD's Perk-a-Colas, as Smash items; the effects are ours): machines on the map, at most 4 each. Super
//   Mushroom (Juggernog, 2500): Primid hits do half damage. Team Healer (Quick Revive, 500 solo / 1500): solo, back
//   up by yourself 3 s after going down (it is used up; 3 buys a match); with a team, revive twice as fast.
//   Bunny Hood (Stamin-Up, 2000): 15% faster runs, slowed half as long. Franklin Badge (2000): Primid beams and
//   boomerangs bounce back off you into them. Speed Reload (Speed Cola, 3000): reloads in half the time. Going down
//   (and not saved by the Team Healer) loses one perk at random.
// - The Upgrade Station (Pack-a-Punch, 5000): the gun in your hand (your own or a pickup) does double damage to
//   Primids, its ammo refilled (a pickup's x1.5). A pickup's upgrade goes when you let that gun go.
import * as THREE from 'three';
import { S } from '../state.js';
import { NET } from '../net/net.js';
import { scene } from '../core/renderer.js';
import { srnd, rnd } from '../core/util.js';
import { sfxAt, narrate, stageMusic } from '../core/audio.js';
import { isQuiet, spawnRing } from '../core/particles.js';
import { held, took } from '../core/input.js';
import { keyName, keysOfAct } from '../core/binds.js';
import { FT, say, setState } from '../fighter/state.js';
import { loadGlb } from '../fighter/rig.js';
import { ACTIVE, FIGHTERS, LOCAL, withFighter } from '../fighter/context.js';
import { navFor, navPath, navSafe, walkLine } from './nav.js';
import { BODY_HOOK } from '../fighter/physics.js';
import { ARENA, MAPS, pickMusic } from './map.js';
import { WEAPONS, weaponMesh } from './world.js';
import { arenaRespawn, addBot, removeBot, BOT_HOOK, lineClear, GUNS, NETBOT } from './arena.js';
import { CHARS, CHAR_IDS, WIP_IDS } from '../fighter/registry.js';
import { camera } from '../core/renderer.js';
import { hordeVoice, hordeVoiceReset, hordeVoiceStop, hordeVoicePreload } from './horde-voice.js';
import { bossBind, bossBegin, bossSkip, bossStop, bossTick, bossFighter, bossAfterBody, bossFrame, bossSpawnAt, bossDropAt, bossP2, bossTarget, bossDodge, bossName, gkAdded, gkJoined, gkTick, gkDown, gkFoe, gkTargets, STOCKS, FAR_GROUPS } from './horde-boss.js';
import { BODY, K, PR, VAR, primidLoad, spawnPrimid, clearPrimids, alivePrimids, primidsTick, primidsFrame, savePrimids, loadPrimids, hashPrimids } from './primid.js';

export const DIFFS = { endless: { name: 'Endless', cap: 0, hp: 1, sp: 0 }, easy: { name: 'Easy', cap: 10, hp: 0.75, sp: -12 },
  normal: { name: 'Normal', cap: 20, hp: 1, sp: 0 }, hard: { name: 'Hard', cap: 30, hp: 1.3, sp: 12 } };
const HP_K = 0.14;               // CoD zombie health to Primid health (our guns and moves hit for less)
const ATK_RAMP = 10;               // the round their attacks reach full speed (from half in round 1)
const BREAK = 720, FIRST = 600;    // frames between rounds; before round 1 (a 10 s countdown, so everyone has loaded into the map)
const BOARDS = 6, TEAR = 70, FIX = 36;
const BOX_COST = 950, BOX_SPIN = 252, BOX_OFFER = 720, BOX_MOVE = 300;
const BOX_POOL = [['sfaGatling', 3], ['sfaSniper', 3], ['sfaHoming', 3], ['sfaMachineGun', 2], ['sfaBlaster', 1]];
// Weapon pickups (wall-buys, the crate) carry PICK_K times their usual ammo here: longer-lived, but they still run dry
// (the secondaries' reserve is x3: arena.js HORDE_RES)
const PICK_K = 1.75;
const usesOf = id => WEAPONS[id].inf ? WEAPONS[id].uses : Math.round(WEAPONS[id].uses * PICK_K);
// Max Ammo: besides the special rounds' last Primid, one drops from a Primid every AMMO_EVERY rounds or so, mid-round;
// it lies there AMMO_LIFE frames (30 s) and refills every player's ammo
const AMMO_EVERY = [3, 4], AMMO_LIFE = 1800;
// The other power-ups (Brawl's items), each rolled at a round's start (not in special rounds) and dropped by the
// Primid K.O.'d at a random point of the round: the Smash Ball (CoD's Insta-Kill: for INSTA frames, any hit K.O.s a
// Primid) from round 2, SMASH_P a round; the Assist Trophy (a CPU fighter on your side for this round and the next, or
// until it's K.O.'d; never a fighter a player is using) from ASSIST_FROM, ASSIST_P a round, one at a time, offline
// only (a fighter added mid-match isn't synced online yet).
const INSTA = 1800, SMASH_P = 0.3, ASSIST_P = 0.2, ASSIST_FROM = 3;
const DROP_NAME = { ammo: 'A Max Ammo', smash: 'A Smash Ball', assist: 'An Assist Trophy', heart: 'A Heart Container' };
const BLEED = 1800, REVIVE = 240, REGEN_WAIT = 240;
// the perk machines and the Upgrade Station (each map's M.horde.machines: { id, at (the machine's front, on the floor), n (out from the wall) })
export const PERKS = {   // item: the Brawl item in its station (models/items/brawl-perks.glb); info: the hover panel's lines
  mushroom: { name: 'Super Mushroom', cost: 2500, color: '#ff4a3a', item: 'ItmMushroom', does: 'Primid hits do half damage',
    info: ['Every Primid hit does half damage: punches, kicks, beams, boomerangs and fire.'] },
  healer: { name: 'Team Healer', cost: 1500, solo: 500, color: '#ff8ae0', item: 'ItmTeamHealing', does: 'Get back up on your own; revive faster',
    info: ['Solo: 3 s after you go down, you get back up. It is used up when it saves you (3 buys a match).', 'With a team: revive teammates twice as fast.'] },
  bunny: { name: 'Bunny Hood', cost: 2000, color: '#ffd23a', item: 'ItmUsagiHat', does: 'Run faster; hits slow you half as long',
    info: ['Run 15% faster.', 'A Primid hit slows you for half as long.'] },
  badge: { name: 'Franklin Badge', cost: 2000, color: '#3ad2ff', item: 'ItmBadge', does: 'Primid beams and boomerangs bounce back',
    info: ['Super Scope beams and boomerangs that reach you bounce back and hit the Primids for 1.5x.'] },
  reload: { name: 'Speed Reload', cost: 3000, color: '#5aff7a', item: 'ItmSlow', does: 'Reload in half the time',
    info: ["Your fighter's own gun reloads in half the time."] },
};
const PAP = { name: 'Upgrade Station', cost: 5000, color: '#ffc83a', item: 'ItmGoldenHammer', does: 'Double damage for the gun in your hand',
  info: ['Upgrades the gun in your hand: double damage to Primids, its ammo refilled.', 'A pickup keeps it until you let that gun go.'] };
const PERK_MAX = 4, HEAL_BUYS = 3, SELF_UP = 180, PAP_COST = PAP.cost, PAP_DMG = 2, PAP_PICK_K = 1.5;
const solo = () => players().length === 1;
const hasPerk = (slot, k) => !!(H.perks && H.perks[slot] && H.perks[slot].includes(k));
const perkCost = k => solo() && PERKS[k].solo || PERKS[k].cost;
// the gun in the bound fighter's hand: { key, name } (key: 'gun:<fighter>' for its own, else the pickup's id), or null (melee)
function gunInHand() {
  if (FT.wpn === 2 && FT.pick && WEAPONS[FT.pick.id]) return { key: FT.pick.id, name: WEAPONS[FT.pick.id].name, pick: true };
  if (FT.wpn === 1 && GUNS[S.charId]) return { key: 'gun:' + S.charId, name: GUNS[S.charId].name };
  return null;
}
const upgraded = (slot, key) => !!(H.pap && H.pap[slot] && H.pap[slot].includes(key));
// primid.js: a player's hit on a Primid, x2 from an upgraded gun in hand (hits come in the attacker's own tick)
function dmgK(slot, how) {
  if (how === 'melee' || how === 'reflect' || slot == null || slot < 0 || !ACTIVE || ACTIVE.slot !== slot) return 1;
  const g = gunInHand(); return g && upgraded(slot, g.key) ? PAP_DMG : 1;
}
function useMachine(Mc, me) {
  if (Mc.id === 'pap') {
    const g = gunInHand();
    if (!g) { if (ACTIVE === LOCAL && !isQuiet()) say('Hold a gun to upgrade it'); return; }
    if (upgraded(me, g.key)) { if (ACTIVE === LOCAL && !isQuiet()) say(g.name + ' is already upgraded'); return; }
    if (!pay(me, PAP_COST)) return;
    (H.pap[me] = H.pap[me] || []).push(g.key);
    if (g.pick) FT.pick = { ...FT.pick, n: Math.round(usesOf(FT.pick.id) * PAP_PICK_K) }; else { FT.ammo = null; FT.res = null; }
    sfxAt('hGet', FT.pos, 0.9); spawnRing(FT.pos, 1.5);
    if (ACTIVE === LOCAL) cue(g.name + ' upgraded: double damage', true, 'hSmash');
    return;
  }
  const P = PERKS[Mc.id], mine = H.perks[me] = H.perks[me] || [];
  if (mine.includes(Mc.id)) return;
  if (mine.length >= PERK_MAX) { if (ACTIVE === LOCAL) cue('You can hold ' + PERK_MAX + ' perks at most', false, 'hDeny'); return; }
  if (Mc.id === 'healer' && solo() && (H.healN[me] || 0) >= HEAL_BUYS) { if (ACTIVE === LOCAL) cue('The Team Healer is all used up', false, 'hDeny'); return; }
  if (!pay(me, perkCost(Mc.id))) return;
  mine.push(Mc.id); if (Mc.id === 'healer' && solo()) H.healN[me] = (H.healN[me] || 0) + 1;
  sfxAt('hGet', FT.pos, 0.9);
  if (ACTIVE === LOCAL) cue(P.name + '! ' + P.does, false, 'hHeart');
}
export const H = { on: false };
const G = new THREE.Group(); scene.add(G); G.visible = false; FAR_GROUPS.push(G);
const _v = new THREE.Vector3();
// the team: everyone but the Assist Trophy's CPU. CPU teammates (the CPU picker / B) are players here: coins, downs,
// revives, voicelines; their AI is botTask below (with arena.js botInput)
const players = () => FIGHTERS.filter(C => !C.hAssist && !C.hBoss);   // (hBoss: the boss fight's Giga Bowser, horde-boss.js)
const cpus = () => FIGHTERS.filter(C => C !== LOCAL && C.botName && !C.hAssist && !C.hBoss);
const assists = () => FIGHTERS.filter(C => C.hAssist);
const L = () => ARENA.horde;
// voicelines (horde-voice.js): never in a rollback re-run or Training. Local bookkeeping for them: downs this round,
// whether a Big Primid has shown up, each player's recent K.O. times and last swarm line
let vRoundDowns = 0, vBig = false, vKills = {}, vSwarm = {}, vTick = 0;
const vo = (e, slot, by) => { if (!isQuiet() && H.on && !H.train) hordeVoice(e, { H, slot, by, players: players(), down: s => !!(H.down[s] || H.out[s]) }); };

// ---------- start / stop ----------
export function hordeStart(diff = 'endless', train = false) {   // (train: Training: the map, its doors, box and wall guns with free coins; no Primids, no rounds)
  hordeStop();
  if (!L()) return;
  Object.assign(NETBOT, { added: netAdded, joined: netJoined, left: netLeft });   // (online: the Assist Trophy's helper and Giga Bowser)
  primidLoad();
  const n = players().length;
  Object.assign(H, { on: true, diff, round: 0, phase: 'break', t: FIRST, quota: 0, spawned: 0, killed: 0, special: false, spawnT: 0,
    portal: false, coins: {}, kills: {}, fixPts: {}, open: {}, boards: L().barriers.map(() => BOARDS), fixT: {}, down: {}, out: {}, rev: {}, nextSpecial: 0,
    box: { spot: 0, uses: 0, st: 'idle', t: 0, user: -1, pick: null, bear: false }, drops: [], best: 0, n, nextAmmo: 0, ammoAt: -1, smashAt: -1, assistAt: -1, insta: 0, train, free: train, perks: {}, pap: {}, healN: {} });   // free: Training: infinite coins, for testing
  for (const C of players()) { H.coins[C.slot] = 500; H.kills[C.slot] = 0; }
  H.boss = null; bossBind(H, { cue, vo, players, coins: (slot, kill) => { if (slot != null && H.coins[slot] != null) H.coins[slot] += kill ? 500 : 10; } });
  BOT_HOOK.targets = primidTargets; BOT_HOOK.task = botTask; BOT_HOOK.blocked = () => botBlk; BOT_HOOK.prefer = botPrefer;
  fixClaim = {}; for (const C of cpus()) { C.hBuy = null; C.hBars = null; C.hSeen = null; C.hHelp = null; }
  for (const C of cpus()) withFighter(C, () => { FT.dead = false; FT.hDown = 0; FT.dying = 0; FT.pick = null; FT.wpn = 0; arenaRespawn(); });   // (a restart: CPU teammates back in, fresh)
  PR.gate = gate; PR.onHit = onHit; PR.onKill = onKill; PR.perk = (C, k) => hasPerk(C.slot, k); PR.dmgK = dmgK; PR.down = C => !!(H.down[C.slot] || H.out[C.slot]);
  BODY_HOOK.after = afterBody;
  S.horde = true;   // (targets.js allies: no friendly fire; colorOf: everyone dark grey)
  document.body.classList.add('horde');   // (css: the flat blue HUD; fighter.js: no outlines or ground marks)
  buildLooks(); blockDoors();
  vRoundDowns = 0; vBig = false; vKills = {}; vSwarm = {}; if (!train) hordeVoiceReset();
  if (!train) { stageMusic(null); cue('Match starts in ' + FIRST / 60, true, null, true); }   // (the stage's music waits for the countdown: nextRound)
  say(train ? 'Primid Horde: Training (no Primids)' : 'Primid Horde: ' + DIFFS[diff].name + (DIFFS[diff].cap ? ` (${DIFFS[diff].cap} rounds)` : ''));
}
export function hordeStop() {
  bossStop();
  for (const C of assists()) removeBot(C.slot); assistQ = null; BOT_HOOK.targets = BOT_HOOK.task = BOT_HOOK.blocked = BOT_HOOK.prefer = null; PR.insta = false;
  BODY_HOOK.after = null; hordeVoiceStop(); H.on = false; S.horde = false; document.body.classList.remove('horde'); clearPrimids(); PR.gate = PR.onHit = PR.onKill = PR.down = PR.perk = PR.dmgK = null; PR.blocked = null;
  for (const o of [...G.children]) G.remove(o); G.visible = false; hud.hidden = true; myCoins.hidden = true; stPanel.hidden = true; LK.st = [];
}
// the Exit: the map's door marked exit, and whether it can be bought yet (every other door open)
const exitDoor = () => L().doors.find(d => d.exit);
const exitReady = () => L().doors.every(d => d.exit || H.open[d.id]);
const openZones = () => { const z = new Set(['hub']); for (const d of L().doors) if (H.open[d.id]) d.zones.forEach(x => z.add(x)); return z; };

// ---------- the round loop (once a frame, worldTick) ----------
export function hordeTick() {
  if (!H.on) return;
  if (H.train) { boxTick(); return; }   // (Training: no rounds, no Primids, no game over)
  PR.atkK = 0.5 + 0.5 * Math.min(1, Math.max(0, H.round - 1) / (ATK_RAMP - 1));   // their attack speed: 0.5x in round 1, up to 1x at ATK_RAMP
  if (H.phase === 'over' || H.phase === 'won') { primidsTick(); return; }
  if (H.phase === 'break') {
    if (--H.t <= 0) nextRound();
    else if (H.t === 360 && H.round > 0) vo('quiet');
    else if (!H.round && H.t % 60 === 0) {   // the load-in countdown, a cue each second; Brawl's countdown tick on the last 3
      cue('Match starts in ' + H.t / 60, true, H.t <= 180 ? 'hCountdown' : null, true);
    }
  }
  else if (H.phase === 'wave') {
    const cap = 48 + 6 * (H.n - 1);
    if (H.spawned < H.quota && alivePrimids() < cap && --H.spawnT <= 0) { spawnOne(); H.spawnT = H.special ? 90 : Math.max(6, Math.round(120 * 0.95 ** (H.round - 1))); }
    if (H.killed >= H.quota) roundOver();
  }
  else if (H.phase === 'boss') {
    bossTick();
    const b = H.boss;
    const dp = bossDropAt();   // (phase 2: a power-up every 20 s, one of a kind at a time; no Assist Trophy online or with one out)
    if (dp && !H.drops.some(d => d.kind === dp.kind)) { const k = dp.kind === 'assist' && assists().length ? 'ammo' : dp.kind;
      if (!H.drops.some(d => d.kind === k)) { H.drops.push({ kind: k, x: dp.at.x, y: dp.at.y, z: dp.at.z, t: AMMO_LIFE }); cue(DROP_NAME[k] + ' dropped!', false, 'hDropLand'); } }
    if (b && b.st === 'p1' && b.spawned < b.quota && alivePrimids() < 20 + 6 * (H.n - 1) && --b.spawnT <= 0) { bossSpawn(); b.spawnT = 45; }
  }
  primidsTick();
  if (H.phase === 'wave' && !isQuiet() && ++vTick % 60 === 0) swarmCheck();
  for (let i = H.drops.length - 1; i >= 0; i--) if (--H.drops[i].t <= 0) H.drops.splice(i, 1);
  if (H.insta > 0 && --H.insta === 0) cue('One-hit K.O.s worn off');
  PR.insta = H.insta > 0;
  boxTick();
  // the down: bleeding out; everyone down or out: the game is over
  for (const C of players()) {
    const d = H.down[C.slot]; if (!d) continue;
    if (d.self) { if (--d.self <= 0) { revive(C); if (C === LOCAL) cue('Team Healer! Back on your feet', false, 'hHeart'); } continue; }
    if (--d.t <= 0) { delete H.down[C.slot]; H.out[C.slot] = 1; withFighter(C, () => { FT.hDown = 0; FT.dead = true; FT.pos.y = -60; FT.prev.copy(FT.pos); }); }
  }
  if (players().every(C => H.down[C.slot] && !H.down[C.slot].self || H.out[C.slot])) gameOver();
}
function quota(r, n) {
  const early = [0.25, 0.33, 0.55, 0.75, 1][r - 1] ?? 1;
  let mult = Math.max(1, r / 5); if (r >= 10) mult *= r * 0.15;
  return Math.max(1, Math.floor(24 * (r <= 5 ? early : mult) + (n - 1) * 6 * mult * (r <= 5 ? early : 1)));
}
// Round 1's health, x HP_STEP more every HP_EVERY rounds (rounds 1-4: x1, 5-9: x1.25, 10-14: x1.5, 15-19: x1.75), up to
// HP_MAX (x2 from round 20)
const HP_EVERY = 5, HP_STEP = 0.25, HP_MAX = 2;
export function primidHp(r) { const k = Math.min(HP_MAX, 1 + HP_STEP * Math.floor(r / HP_EVERY)); return Math.round(150 * HP_K * k * DIFFS[H.diff].hp); }
// Boss test (main menu): the last round of Easy with every door open, straight into the boss fight (phase 1, 2 Giga Bowser or
// 3 Master Hand)
export function hordeBossTest(phase) {
  const ex = exitDoor(); if (!ex) return false;
  for (const D of L().doors) H.open[D.id] = 1;
  H.diff = 'easy'; H.round = DIFFS.easy.cap - 1; H.portal = true; clearPrimids();
  if (!bossBegin()) return false;
  H.round++; H.phase = 'boss'; H.t = 0; PR.blocked = null; botBlk = null;
  bossSkip(phase); return true;
}
function nextRound() {
  if (!H.nextSpecial) H.nextSpecial = 5 + (srnd() * 3 | 0);   // (rolled in the match, after online's shared seed)
  H.n = players().length;   // (CPU teammates count, as players: more Primids)
  const cap = DIFFS[H.diff].cap, ex = exitDoor();
  if (cap && ex && H.round + 1 === cap) {   // the final round: the Exit shut is a game over; open, it's the way out
    if (!H.open[ex.id]) { H.round++; H.phase = 'over'; cue('Game over: the Exit was never opened', true, 'hGameOver'); vo('over'); return; }
    H.portal = true;
    if (!H.train && bossBegin()) { H.round++; H.phase = 'boss'; PR.blocked = null; botBlk = null; vo('final'); return; }   // (the final round is the boss fight)
  }
  H.round++; H.phase = 'wave'; H.spawned = H.killed = 0; H.spawnT = 60; H.fixPts = {};
  if (H.round === 1 && !isQuiet()) stageMusic(pickMusic(ARENA, 0.5));   // (the countdown's over: the stage's music starts)
  H.special = H.round === H.nextSpecial;
  H.quota = H.special ? 6 * H.n + 2 * Math.floor(H.round / 5) : quota(H.round, H.n);
  if (H.special) H.nextSpecial = H.round + 5 + (srnd() * 3 | 0);
  if (!H.nextAmmo) H.nextAmmo = 2 + (srnd() * 2 | 0);
  H.ammoAt = -1;
  if (!H.special && H.round >= H.nextAmmo) { H.ammoAt = Math.max(1, Math.floor(H.quota * (0.3 + srnd() * 0.5))); H.nextAmmo = H.round + AMMO_EVERY[0] + (srnd() * (AMMO_EVERY[1] - AMMO_EVERY[0] + 1) | 0); }   // (the K.O. count it drops at)
  const kAt = () => Math.max(1, Math.floor(H.quota * (0.2 + srnd() * 0.7)));   // (the K.O. that drops it)
  H.smashAt = !H.special && H.round >= 2 && srnd() < SMASH_P ? kAt() : -1;
  H.assistAt = !H.special && H.round >= ASSIST_FROM && srnd() < ASSIST_P && !assists().length ? kAt() : -1;
  for (const C of players()) if (H.out[C.slot]) {   // bled out last round: back in at the start
    delete H.out[C.slot];
    withFighter(C, () => { FT.dead = false; arenaRespawn(); });
  }
  cue(H.special ? 'Round ' + H.round + ': Metal Primids!' : H.portal ? 'Final round: the Exit is open' : 'Round ' + H.round, true, H.round === 1 ? 'hMatchStart' : 'hRoundStart');
  if (!isQuiet()) vRoundDowns = 0;
  vo(H.round === 1 ? 'start' : H.special ? 'metal' : cap && H.round === cap ? 'final' : 'round');
}
// six or more Primids within 4 m of a standing player: swarmed (each player at most every 20 s)
function swarmCheck() {
  const now = performance.now();
  for (const C of players()) {
    if (H.down[C.slot] || H.out[C.slot] || now - (vSwarm[C.slot] || -1e9) < 20000) continue;
    let n = 0; for (const P of PR.list) if (P.st !== 'dead' && Math.hypot(P.pos.x - C.pos.x, P.pos.z - C.pos.z) < 4) n++;
    if (n >= 6) { vSwarm[C.slot] = now; vo('swarmed', C.slot); return; }
  }
}
function roundOver() {
  const cap = DIFFS[H.diff].cap;
  H.best = H.round;
  vo(vRoundDowns >= 2 ? 'bad' : 'won');
  if (cap && H.round >= cap) { H.phase = 'won'; cue(`Victory! ${cap} rounds survived`, true, 'hVictory'); return; }
  H.phase = 'break'; H.t = BREAK; cue('Round ' + H.round + ' cleared', false, 'hRoundClear');
}
function gameOver() { H.phase = 'over'; cue(`Game over: you survived ${Math.max(0, H.round - 1)} round${H.round === 2 ? '' : 's'}`, true, 'hGameOver'); vo('over'); }
// one Primid: at a random open room's barrier yard, its health and speed for this round
// About 4 in 10 come straight out of a floor spawner in an open room (no barrier between them and you), the rest at
// a barrier's yard (CoD's mix of window and ground spawns)
const GROUND = 0.4;
const JUMP_ROUND = 6;   // from here Primids jump (onto ledges, catwalks, crates); before it they keep to walkways and ramps
// The variants (primid.js VAR): [kind, first round, weight]. Their share of a round's Primids grows with the round, the
// rooms opened and the difficulty (our own pacing: Brawl's stages place them by hand). Big Primids come only from the
// floor spawners (they don't fit through a barrier window).
const VARIANTS = [['sword', 3, 3], ['boom', 4, 3], ['scope', 5, 3], ['fire', 7, 2], ['big', 9, 1.5], ['metal', 11, 1]];
const VAR_D = { easy: [-0.08, 2], endless: [0, 0], normal: [0, 0], hard: [0.1, -1] };   // [share, first-round shift]
function pickKind(r, zones, floor) {
  const [ds, dr] = VAR_D[H.diff] || VAR_D.normal;
  const share = Math.max(0, Math.min(0.7, 0.05 + (r - 3) * 0.04 + 0.025 * Math.max(0, zones - 1) + ds));   // (round 3: 5%, round 10: ~33%)
  if (srnd() >= share) return 'normal';
  const L = VARIANTS.filter(v => r >= v[1] + dr && (v[0] !== 'big' || floor));
  let w = L.reduce((a, v) => a + v[2], 0) * srnd();
  for (const v of L) if ((w -= v[2]) < 0) return v[0];
  return 'normal';
}
function spawnOne() {
  const z = openZones(), bars = L().barriers.map((b, i) => i).filter(i => z.has(L().barriers[i].zone));
  const sps = (L().spawners || []).filter(s => z.has(s.zone));
  const roll = H.round * 10 + srnd() * 55 + DIFFS[H.diff].sp, sp = H.special ? 1 : roll < 40 ? 0 : roll < 75 ? 1 : roll < 150 ? 2 : 3;   // (about half run from round 1; super-sprinters from about round 10; primid.js shifts each one's pace as it goes)
  const jump = H.round >= JUMP_ROUND;
  const kind = H.special ? 'metal' : pickKind(H.round, z.size, sps.length > 0);
  if (kind === 'big' && !vBig && !isQuiet()) { vBig = true; vo('big'); }
  const hp = primidHp(H.round) * VAR[kind].hp, o = { hp, sp: kind === 'big' ? Math.min(sp, 1) : kind === 'scope' || kind === 'boom' ? Math.min(sp, 2) : sp, kind, jump };
  if (sps.length && (kind === 'big' || srnd() < GROUND)) {
    const at = sps[(srnd() * sps.length) | 0].at;
    spawnPrimid(_v.set(at.x + (srnd() - 0.5) * 1.2, at.y + 0.05, at.z + (srnd() - 0.5) * 1.2), { ...o, bar: -1 }); H.spawned++; return;
  }
  const bi = bars[(srnd() * bars.length) | 0], B = L().barriers[bi];
  const P = spawnPrimid(_v.set(B.spawn.x + (srnd() - 0.5) * 1.6, B.spawn.y + 0.05, B.spawn.z + (srnd() - 0.5) * 1.6), { ...o, bar: bi });
  P.gateGoal = B.out.clone(); H.spawned++;
}

// the boss stage's phase 1: Primids warping in round its edges (horde-boss.js bossSpawnAt), this round's kinds and health
function bossSpawn() {
  const b = H.boss, at = bossSpawnAt(), kind = pickKind(H.round, 4, true), roll = H.round * 10 + srnd() * 55 + DIFFS[H.diff].sp, sp = roll < 40 ? 0 : roll < 75 ? 1 : roll < 150 ? 2 : 3;
  spawnPrimid(_v.set(at.x + (srnd() - 0.5) * 2, at.y + 0.05, at.z + (srnd() - 0.5) * 2), { hp: primidHp(H.round) * VAR[kind].hp, sp: kind === 'big' ? Math.min(sp, 1) : sp, kind, jump: true, bar: -1 });
  b.spawned++;
}
// ---------- barriers (primid.js gate: true while it's held at its window) ----------
function gate(P) {
  if (P.inside) return false;
  const B = L().barriers[P.bar], dOut = Math.hypot(P.pos.x - B.out.x, P.pos.z - B.out.z);
  if (H.boards[P.bar] > 0) {
    if (dOut > 0.7) return false;
    P.yaw = Math.atan2(B.n[0], B.n[1]);
    if (P.st === 'barrier' && P.f % TEAR === TEAR - 1) { H.boards[P.bar]--; sfxAt('hVehHit', B.c, 0.5, 1.3); }
    return true;
  }
  P.gateGoal = B.in;
  if (Math.hypot(P.pos.x - B.in.x, P.pos.z - B.in.z) < 0.8) { P.inside = true; P.path = null; }
  return false;
}
// ---------- coins ----------
function onHit(P, slot, d, kill, how) {
  if (slot == null || slot < 0 || H.coins[slot] == null) return;
  H.coins[slot] += kill ? (how === 'melee' ? 130 : how === 'head' ? 100 : 60) : 10;
}
function onKill(P, slot) {
  H.killed++;
  if (slot >= 0 && H.kills[slot] != null) H.kills[slot]++;
  if (slot >= 0 && !isQuiet()) {   // six K.O.s in 5 s: a streak
    const now = performance.now(), t = (vKills[slot] || []).filter(x => now - x < 5000); t.push(now); vKills[slot] = t;
    if (t.length >= 6) { vKills[slot] = []; vo('streak', slot); }
  }
  // (a Primid K.O.'d outside, in its window's yard: the drop lands just inside that window, where players can reach it)
  const B = !P.inside && P.bar >= 0 ? L().barriers[P.bar] : null, at = B ? { x: B.in.x + B.n[0] * 0.6, y: B.in.y, z: B.in.z + B.n[1] * 0.6 } : P.pos;
  const drop = kind => { const o = H.drops.length * 0.9; H.drops.push({ kind, x: at.x + o, y: Math.max(at.y, 0), z: at.z + o, t: AMMO_LIFE }); cue(DROP_NAME[kind] + ' dropped!', false, 'hDropLand'); };
  if (H.phase === 'boss' && H.boss) {   // the boss stage's phase 1: a power-up every few K.O.s, in turn
    const b = H.boss; b.killed++;
    if (b.killed % b.every === 0) { const k = ['ammo', 'smash', 'assist'][b.drops++ % 3]; drop(k === 'assist' && assists().length ? 'ammo' : k); }
    return;
  }
  if (H.special && H.killed >= H.quota || H.killed === H.ammoAt) drop('ammo');
  if (H.killed === H.smashAt) drop('smash');
  if (H.killed === H.assistAt) drop('assist');
}
const pay = (slot, n) => { if (H.free) return true; if ((H.coins[slot] || 0) < n) { if (ACTIVE === LOCAL) cue('Not enough coins: ' + n + ' needed', false, 'hDeny'); return false; } H.coins[slot] -= n; return true; };

// ---------- per fighter (fighterWorld, the fighter bound): downs, buying, repairing, reviving, regen, blocking ----------
// Returns true when it used the G press (so vehicles don't)
export function hordeFighter() {
  if (H.on && ACTIVE.hBoss) { gkTick(ACTIVE); return false; }   // (Giga Bowser: the boss's own rules, horde-boss.js)
  if (!H.on || ACTIVE.hAssist) return false;   // (the Assist Trophy's CPU: no downs, buying or pickups)
  const C = ACTIVE, me = C.slot, p = FT.pos;
  if (H.coins[me] == null) { H.coins[me] = 500; H.kills[me] = 0; if (!isQuiet()) hordeVoicePreload(); }   // (a CPU teammate added mid-match)
  if (H.out[me]) { FT.dying = Math.max(FT.dying, 2); return true; }
  if (H.down[me]) {   // down: knocked down and kept there (no getting up, moving or attacking) until revived or bled out
    FT.hDown = 1; FT.hp = 0; FT.techAt = -999; FT.techQ = false; FT.blocking = false;
    if (FT.state !== 'down' && FT.state !== 'hitstun') {   // (landed some other way, or hit while lying: straight back to lying down)
      if (FT.grounded) { setState('down'); FT.f = 26; FT.vel.set(0, FT.vel.y, 0); } else { FT.tumble = true; FT.hitClip = 'hitstun_air3'; setState('hitstun'); }
    }
    if (FT.state === 'hitstun') FT.stun = Math.max(FT.stun || 0, 30);   // (still falling: no control until the floor)
    return true;
  }
  if (FT.dying || H.phase === 'over') return false;
  if (H.phase === 'boss') bossFighter(C);
  if (FT.hSlow > 0) FT.hSlow--;
  const up = H.pap[me]; if (up) { const i = up.findIndex(k => !k.startsWith('gun:') && !(FT.pick && FT.pick.id === k)); if (i >= 0) up.splice(i, 1); }   // (a pickup's upgrade goes with the gun)
  bodies();
  if (FT.hurtT != null && FT.t - FT.hurtT > REGEN_WAIT && FT.hp < FT.hpMax) FT.hp = Math.min(FT.hpMax, FT.hp + FT.hpMax / 120);
  if (!(H.boss && H.boss.in[C.slot])) blockPlayer();   // (not on the boss stage: the facility's door lines reach out past it)
  // the power-ups: players only (CPU teammates leave them to you)
  if (!C.botName) for (let i = H.drops.length - 1; i >= 0; i--) { const D = H.drops[i]; if (Math.hypot(p.x - D.x, p.z - D.z) < 1.2 && Math.abs(p.y - D.y) < 2) { H.drops.splice(i, 1); D.kind === 'smash' ? smashBall() : D.kind === 'assist' ? assistTrophy(D) : D.kind === 'heart' ? heartContainer() : maxAmmo(); } }
  // revive a teammate (hold G beside them)
  for (const D of players()) {
    if (D === C || !H.down[D.slot] || D.pos.distanceTo(p) > 2) continue;
    if (held('use')) { H.rev[D.slot] = (H.rev[D.slot] || 0) + (hasPerk(me, 'healer') ? 2 : 1); if (H.rev[D.slot] >= REVIVE) { revive(D); vo('revived', D.slot, ACTIVE.slot); } return true; }
    H.rev[D.slot] = 0;
  }
  // repair a barrier (hold G inside it)
  const bi = nearBarrier(p);
  if (bi >= 0 && H.boards[bi] < BOARDS) {
    if (held('use')) {
      H.fixT[me] = (H.fixT[me] || 0) + 1;
      if (H.fixT[me] >= FIX) { H.fixT[me] = 0; H.boards[bi]++; sfxAt('hVehHit', L().barriers[bi].c, 0.45, 1.6); if ((H.fixPts[me] || 0) < 500) { H.coins[me] += 10; H.fixPts[me] = (H.fixPts[me] || 0) + 10; } }
      return true;
    }
    H.fixT[me] = 0;
  }
  if (!took('use')) return false;
  const what = nearThing(p);
  if (!what) return false;
  if (what.door) { if (what.door.exit && !exitReady()) return true; if (pay(me, what.door.cost)) { H.open[what.door.id] = 1; blockDoors(); sfxAt('hDoor', what.door.c, 0.9); if (ACTIVE === LOCAL && !isQuiet()) say(L().zones[what.door.zones[1]] + ' open'); vo('door', me); } return true; }
  if (what.buy) { buyWall(what.buy, me); return true; }
  if (what.box) { useBox(me); return true; }
  if (what.machine) { useMachine(what.machine, me); return true; }
  return true;
}
function revive(D) {
  delete H.down[D.slot]; H.rev[D.slot] = 0;
  withFighter(D, () => { FT.hDown = 0; FT.dying = 0; FT.stun = 0; FT.hp = Math.round(FT.hpMax * 0.5); FT.inv = 90; FT.hurtT = FT.t; FT.resetUp = false; setState('getup'); });   // (stands up from lying down)
  sfxAt('hRevive', D.pos, 0.8); spawnRing(D.pos, 1.5);
}
// arena.js die(): in the horde, 0 health downs you instead (solo: the game ends). Returns true when it took over.
export function hordeDown() {
  if (H.on && ACTIVE.hBoss) return gkDown(ACTIVE);   // (Giga Bowser beaten: horde-boss.js)
  if (!H.on || ACTIVE.hAssist) return false;   // (the Assist Trophy's CPU is K.O.'d for real, then leaves: hordeFrame)
  const me = ACTIVE.slot;
  if (H.out[me]) return true;
  const B = H.phase === 'boss' && H.boss;
  if (B && B.in[me] && FT.pos.y < ARENA.killY + 1) {   // off the boss stage into the void: a stock (down or not)
    delete H.down[me]; H.rev[me] = 0; FT.hDown = 0;
    B.stocks[me] = (B.stocks[me] ?? STOCKS) - 1;
    if (B.stocks[me] > 0) { if (ACTIVE === LOCAL && !isQuiet()) say(B.stocks[me] + (B.stocks[me] === 1 ? ' stock' : ' stocks') + ' left'); return false; }   // (a K.O.: back on the stage, arena.js respawn)
    H.out[me] = 1; FT.dead = true; FT.pos.y = -60; FT.prev.copy(FT.pos);
    if (ACTIVE === LOCAL && !isQuiet()) say('Out of stocks!');
    return true;
  }
  if (H.down[me]) return true;
  H.down[me] = { t: BLEED }; H.rev[me] = 0;
  const mine = H.perks[me] || [];
  if (solo() && mine.includes('healer')) { mine.splice(mine.indexOf('healer'), 1); H.down[me].self = SELF_UP; }   // (the Team Healer: back up on your own, the bottle used)
  else if (mine.length) { const k = mine.splice((srnd() * mine.length) | 0, 1)[0]; if (ACTIVE === LOCAL) cue('Lost the ' + PERKS[k].name, false, null, true); }
  FT.hDown = 1; FT.hp = 0; FT.vel.set(FT.vel.x * 0.3, 0.12, FT.vel.z * 0.3); FT.grounded = false; FT.tumble = true; FT.hitClip = 'hitstun_air3'; setState('hitstun'); FT.stun = 60;   // (a knockdown, not a ragdoll: FT.dying stays 0; recovery.js lands it lying down)
  if (ACTIVE === LOCAL && !isQuiet()) say(players().length > 1 ? 'You are down! Hold on for a revive' : 'Down!');
  if (!isQuiet()) { vRoundDowns++; vo('down', me); setTimeout(() => vo('allyDown', me), 1700); }
  return true;
}
function smashBall() { H.insta = INSTA; cue(bossP2() ? 'Smash Ball! Triple damage on ' + bossName() : 'Smash Ball! One-hit K.O.s', true, 'hSmash'); }
// The Heart Container (the boss fight's phase 2 only: horde-boss.js DROPS_P2): Brawl's ItmHeart. Everyone on the team
// standing doubles their health, past their max (up to twice it), plus half of what they're missing below the max (the
// user's call: doubling alone did little when low; 20 of 144 now goes to 102, half health to 180, full to 288); regen
// and health pickups never go past the max, so once damage takes them back under it, only another Heart Container raises it past again.
function heartContainer() {
  for (const C of players()) if (!H.down[C.slot] && !H.out[C.slot] && !C.ft.dying && !C.ft.dead) {
    const h = Math.max(1, C.ft.hp), M = C.ft.hpMax; C.ft.hp = Math.min(M * 2, h * 2 + Math.max(0, M - h) * 0.5);
  }
  cue('Heart Container! Health boosted', true, 'hHeart');
}
// the Assist Trophy: its CPU joins from hordeFrame (outside the simulation). Online the host brings it in (arena.js NETBOT:
// every machine builds it, it comes into play together) and sends it home.
let assistQ = null;
const assistAt = new Map();   // (host, online: seat -> where its trophy landed)
function assistTrophy(D) {
  if (isQuiet()) return;
  const used = new Set(FIGHTERS.map(C => C === ACTIVE ? S.charId : C.charId)),   // (the bound fighter's charId lives in S until it's unbound)
    ids = CHAR_IDS.filter(c => !WIP_IDS.has(c) && !used.has(c));
  if (!ids.length) { cue('Assist Trophy: nobody free to help', false, 'hDeny'); return; }
  assistQ = { id: ids[(rnd() * ids.length) | 0], x: D.x, y: D.y, z: D.z, until: H.round + 1 };
  sfxAt('hDropLand', new THREE.Vector3(D.x, D.y, D.z), 0.9);
}
// the Primids, as targets for a CPU (arena.js BOT_HOOK): a stand-in per Primid, kept on it. A CPU teammate only goes for
// the ones it could know about, the way a player does: within NOTICE_R (or on a teammate), and only after it has noticed
// each one (NOTICE frames after it came near, longer behind it); the Assist Trophy's CPU sees them all.
// A CPU teammate only knows about the Primids it has SEEN, the way a player does: one in its view (VIEW_COS: about 60
// degrees either side of where it's looking), within SIGHT m, with a clear line to it (lineClear, against the map;
// each Primid rechecked every 6 frames). It reacts NOTICE frames after first seeing one, and remembers it MEMORY frames
// out of sight. One it never looked at is only found when it's right on top of it (FEEL m: heard, or hit). Between
// fights CPUs look round the entrances (botWatch), so a window they aren't watching can let Primids sneak up on them.
const SIGHT = 30, VIEW_COS = 0.5, NOTICE = [16, 40], MEMORY = 240, FEEL = 1.8;
function primidTargets(C) {
  if (C && C.hBoss) return gkTargets();   // (Giga Bowser goes after the players on the stage)
  const out = [], me = C && !C.hAssist ? C : null, now = PR.tick;
  const K = me && (me.hSeen || (me.hSeen = new Map()));
  const ay = me && (me.bot ? me.bot.ay : me.ft.yaw), h = me && ((CHARS[me.charId] || {}).height || 1.72) * 0.88;
  for (const P of PR.list) {
    if (P.st === 'dead' || P.st === 'spawn' || !P.inside && !(P.bar >= 0 && flat(P.pos, L().barriers[P.bar].c) < 12)) { if (K) K.delete(P.id); continue; }   // (outside: only in its window's yard, coming in)
    if (me) {
      const dx = P.pos.x - me.pos.x, dz = P.pos.z - me.pos.z, d = Math.hypot(dx, dz);
      let k = K.get(P.id);
      if (d < FEEL && Math.abs(P.pos.y - me.pos.y) < 2) { if (!k) K.set(P.id, k = { at: now + 8, last: now, vis: false }); else k.last = now; }   // right on it: felt, after a beat
      else if (d < SIGHT && (now + P.id + me.slot) % 6 === 0) {   // (sight checks, spread over frames)
        const look = (dx * Math.sin(ay) + dz * Math.cos(ay)) / (d || 1);
        const vis = look > VIEW_COS && lineClear(me.pos.x, me.pos.y + h, me.pos.z, P.pos.x, P.pos.y + 1, P.pos.z);
        if (vis) { if (!k) K.set(P.id, k = { at: now + NOTICE[0] + (rnd() * (NOTICE[1] - NOTICE[0]) | 0), last: now }); else k.last = now; }
      }
      if (!k) continue;
      if (now - k.last > MEMORY) { K.delete(P.id); continue; }
      if (now < k.at) continue;
    }
    out.push(P.px || (P.px = { P, pos: P.pos, vel: P.vel, charId: null, get thru() { return !P.inside && P.bar >= 0 ? L().barriers[P.bar] : null; }, ft: { dying: 0, get state() { return P.st === 'attack' ? 'attack' : 'idle'; }, get dead() { return P.st === 'dead'; } } }));
  }
  const mh = H.phase === 'boss' && bossTarget(me); if (mh) out.push(mh);   // (Master Hand: always known)
  const gk = H.phase === 'boss' && gkFoe(); if (gk && C !== gk) out.push(gk);   // (Giga Bowser too)
  return out;
}
// Where a CPU looks while it isn't fighting: the way Primids come in (the open rooms' barrier windows and floor
// spawners, open doors), one at a time for 1-3 s, the nearer ones more often, never the same one twice running
function botWatch(C) {
  const now = PR.tick, W = C.hWatch;
  if (W && now < W.t) return W.pt;
  const z = openZones(), pts = [];
  for (const B of L().barriers) if (z.has(B.zone)) pts.push(B.c);
  for (const S of L().spawners || []) if (z.has(S.zone)) pts.push(S.at);
  for (const D of L().doors) if (H.open[D.id]) pts.push(D.c);
  const cand = pts.filter(q => q !== (W && W.pt) && flat(q, C.pos) < 40 && flat(q, C.pos) > 1.5);
  if (!cand.length) return null;
  let tot = 0; const w = cand.map(q => (tot += 1 / (1 + flat(q, C.pos) / 8)));
  const r = rnd() * tot, pt = cand[w.findIndex(x => x >= r)] || cand[0];
  C.hWatch = { pt, t: now + 60 + (rnd() * 120 | 0) };
  return pt;
}
function assistFrame() {
  if (assistQ) {
    const Q = assistQ; assistQ = null;
    if (NET.on) {
      if (NET.host) {
        const n = Math.max(1, (CHARS[Q.id].skins || []).filter(s => !s.ach).length), sk = (Math.random() * n) | 0;
        const s = NETBOT.join(Q.id, sk, CHARS[Q.id].name, 'assist'); if (s >= 0) assistAt.set(s, Q);
      }
    } else {
      const C = addBot(Q.id, null);
      if (C) { C.hAssist = { until: Q.until, goneT: 0 }; assistPlace(C, Q); }
    }
  }
  for (const C of assists()) {
    const A = C.hAssist;
    if (A.wait) { if (C.ft.dead) continue; A.wait = false; }   // (online: built, out of play until every machine has it)
    if (!A.seen) { A.seen = true; spawnRing(C.ft.pos.clone(), 1.5); cue(CHARS[C.charId].name + ' joins the fight!', true, 'hAssist'); }
    if (NET.on && !NET.host) continue;   // (the host sends it home: online.js 'botLeave')
    const fell = C.ft.dying || C.ft.dead;
    if (fell && !A.goneT) A.goneT = performance.now() + 1500;   // K.O.'d: gone once it's fallen
    if (H.round > A.until || A.goneT && performance.now() > A.goneT || H.phase === 'over' || H.phase === 'won') {
      if (NET.on) { NETBOT.leave(C.slot); continue; }
      assistHome(C); removeBot(C.slot);
    }
  }
}
function assistPlace(C, Q) { withFighter(C, () => { FT.pos.set(Q.x, Q.y + 0.3, Q.z); FT.prev.copy(FT.pos); FT.vel.set(0, 0, 0); }); }
function assistHome(C) { if (!(C.ft.dying || C.ft.dead)) { sfxAt('hCrateVanish', C.ft.pos, 0.8); spawnRing(C.ft.pos, 1.5); say(CHARS[C.charId].name + ' heads home'); } }
// online (arena.js NETBOT): built on every machine, out of play; in play (host: put it where its trophy landed); leaving
function netAdded(C, m) {
  if (m.kind === 'assist') C.hAssist = { until: Infinity, goneT: 0, wait: true };
  else if (m.kind === 'boss') gkAdded(C);
}
function netJoined(C) {
  if (C.netKind === 'assist') { const Q = assistAt.get(C.slot); assistAt.delete(C.slot); if (Q) { C.hAssist.until = Q.until; assistPlace(C, Q); } }
  else if (C.netKind === 'boss') gkJoined(C);
}
function netLeft(C) { if (C.hAssist) assistHome(C); }
function maxAmmo() {
  for (const C of players()) withFighter(C, () => { if (FT.pick && WEAPONS[FT.pick.id]) FT.pick = { ...FT.pick, n: usesOf(FT.pick.id) }; FT.ammo = null; FT.res = null; });
  cue('Max Ammo!', false, 'hMetalBox');
}
function buyWall(B, me) {
  const D = WEAPONS[B.id], own = FT.pick && FT.pick.id === B.id;
  if (own && D.inf) { if (ACTIVE === LOCAL && !isQuiet()) say(D.name + ': never runs out'); return; }
  const cost = own ? B.cost / 2 : B.cost;
  if (!pay(me, cost)) return;
  FT.pick = { id: B.id, n: usesOf(B.id) }; FT.wpn = 2; sfxAt('hGet', FT.pos, 0.8);
  if (ACTIVE === LOCAL && !isQuiet()) say(own ? D.name + ' ammo' : D.name);
}
// Primids are solid to players: pushed out of each one, your speed into it gone (so a surrounding crowd pins you)
function bodies() {
  const p = FT.pos;
  for (const P of PR.list) {
    if (P.st === 'dead' || P.st === 'spawn' || Math.abs(P.pos.y - p.y) > 1.6) continue;
    const dx = p.x - P.pos.x, dz = p.z - P.pos.z, d2 = dx * dx + dz * dz, m = 0.42 + BODY; if (d2 >= m * m || d2 < 1e-6) continue;
    const d = Math.sqrt(d2), nx = dx / d, nz = dz / d; p.x += nx * (m - d); p.z += nz * (m - d);
    const into = FT.vel.x * nx + FT.vel.z * nz; if (into < 0) { FT.vel.x -= nx * into; FT.vel.z -= nz * into; }
  }
}
// after the body's wall collision too (physics.js BODY_HOOK), not only before the move: a dash is held at the door the
// frame it reaches it
function afterBody() { if (H.on && !ACTIVE.hAssist && !ACTIVE.hBoss && !H.down[ACTIVE.slot] && !H.out[ACTIVE.slot] && !FT.dying && !(H.boss && H.boss.in[ACTIVE.slot])) blockPlayer();   /* (not on the boss stage: the facility's door lines reach out past it) */ if (H.on && H.phase === 'boss') bossAfterBody(); }
// players can't go through windows (to the room's side) or closed doors (back to their own side)
function blockPlayer() {
  const p = FT.pos;
  const push = (c, n, w, side) => {
    const dx = p.x - c.x, dz = p.z - c.z, s = dx * n[0] + dz * n[1], lat = Math.abs(dx * -n[1] + dz * n[0]);
    if (lat > w / 2 + 0.3 || Math.abs(s) > 0.75) return;
    const want = (side ?? (s >= 0 ? 1 : -1)) * 0.75, d = want - s;
    p.x += n[0] * d; p.z += n[1] * d;
    const into = FT.vel.x * n[0] + FT.vel.z * n[1]; if (into * want < 0) { FT.vel.x -= n[0] * into; FT.vel.z -= n[1] * into; }
  };
  // Swept, from where the fighter was last frame: a fast move (Fox's and Falco's Illusion, Falcon's Raptor Boost, any
  // dash or launch) covers more than the 0.75 m band above in one frame and used to pass clean through a closed door or
  // into a barrier's yard. Crossing one's line within its width puts it back on the side it may be on.
  const x0 = FT.hpx, z0 = FT.hpz;
  if (x0 != null && Math.hypot(p.x - x0, p.z - z0) < 6) {   // (a longer jump is a respawn or a revive: not a move)
    const sweep = (c, n, w, side) => {
      const s0 = (x0 - c.x) * n[0] + (z0 - c.z) * n[1], s1 = (p.x - c.x) * n[0] + (p.z - c.z) * n[1];
      const want = side ?? (s0 >= 0 ? 1 : -1);
      if (s1 * want >= 0.75 || s0 * want < 0 && side == null) return;   // (still on its side; or a door it was already past)
      if (s0 * want < 0.75 && Math.abs(s1) < 0.75) return;   // (inside the band: push() has it)
      const t = s0 === s1 ? 1 : Math.max(0, Math.min(1, s0 / (s0 - s1))), lx = x0 + (p.x - x0) * t - c.x, lz = z0 + (p.z - z0) * t - c.z;
      if (Math.abs(lx * -n[1] + lz * n[0]) > w / 2 + 0.3) return;   // (crossed the line beside the opening: the wall's own collision)
      const d = want * 0.75 - s1; p.x += n[0] * d; p.z += n[1] * d;
      const into = FT.vel.x * n[0] + FT.vel.z * n[1]; if (into * want < 0) { FT.vel.x -= n[0] * into; FT.vel.z -= n[1] * into; }
    };
    for (const B of L().barriers) sweep(B.c, B.n, B.w, 1);
    for (const D of L().doors) if (!H.open[D.id]) sweep(D.c, D.axis === 'z' ? [1, 0] : [0, 1], D.w, null);
  }
  for (const B of L().barriers) push(B.c, B.n, B.w, 1);
  for (const D of L().doors) if (!H.open[D.id]) push(D.c, D.axis === 'z' ? [1, 0] : [0, 1], D.w, null);
  FT.hpx = p.x; FT.hpz = p.z;   // (plain numbers on FT: rolled back with the fighter)
}
function nearBarrier(p) {
  let best = -1, bd = 2.2;
  L().barriers.forEach((B, i) => { const d = Math.hypot(p.x - B.in.x, p.z - B.in.z); if (d < bd) { bd = d; best = i; } });
  return best;
}
function nearThing(p) {
  for (const D of L().doors) if (!H.open[D.id] && Math.hypot(p.x - D.c.x, p.z - D.c.z) < 3) return { door: D };
  for (const B of L().wallbuys) if (Math.hypot(p.x - B.at.x, p.z - B.at.z) < 1.8) return { buy: B };
  const bx = L().boxSpots[H.box.spot].at; if (H.box.st !== 'moving' && Math.hypot(p.x - bx.x, p.z - bx.z) < 2.2) return { box: true };
  for (const Mc of L().machines || []) if (Math.hypot(p.x - Mc.at.x, p.z - Mc.at.z) < 1.6) return { machine: Mc };
  return null;
}
// the nav nodes in a closed door's opening: Primids plan round them
function blockDoors() {
  const nav = navFor(ARENA); if (!nav) return;
  const B = PR.blocked = new Uint8Array(nav.X.length);
  for (const D of L().doors) {
    if (H.open[D.id]) continue;
    const n = D.axis === 'z' ? [1, 0] : [0, 1];
    for (let a = 0; a < nav.X.length; a++) {
      const dx = nav.X[a] - D.c.x, dz = nav.Z[a] - D.c.z;
      if (Math.abs(dx * n[0] + dz * n[1]) < 1.2 && Math.abs(dx * -n[1] + dz * n[0]) < D.w / 2 + 0.6) B[a] = 1;
    }
  }
  for (const P of PR.list) P.path = null;
  // CPU teammates: the closed doors, and the barrier windows (players can't climb through them: blockPlayer)
  botBlk = B.slice(); reach.clear();
  for (const W of L().barriers) for (let a = 0; a < nav.X.length; a++) {
    const dx = nav.X[a] - W.c.x, dz = nav.Z[a] - W.c.z;
    if (Math.abs(dx * W.n[0] + dz * W.n[1]) < 1.0 && Math.abs(dx * -W.n[1] + dz * W.n[0]) < W.w / 2 + 0.5 && Math.abs(nav.Y[a] - W.c.y) < 2) botBlk[a] = 1;
  }
}

// ---------- CPU teammates: what to do besides fighting (arena.js botInput asks; BOT_HOOK.task) ----------
// They play the mode the way a player does: fight the Primids that are in (and at the windows) with their moves and
// guns; drop everything to revive a downed teammate (once no Primid is standing over them, or the revive is half done);
// leave power-ups to the players (they never pick one up); rebuild broken windows between fights (in a break, anywhere near; mid-round, close by and calm);
// buy the wall gun they can afford, or its ammo when low; spin the Mystery Crate with spare coins between rounds; open
// a door once rich (from round 3, in a break, the richest CPU only); and stay with the team when the fight is elsewhere.
let botBlk = null;
const HELP_N = 3, HELP_T = 300;
// Windows, by sight too: a CPU knows a window's boards as it last SAW them (from within BAR_SIGHT m, in its view, a clear
// line to the opening; or standing at it), and acts on a newly broken one BAR_NOTICE frames later. Everyone starts
// thinking they're whole. One CPU fixes a window at a time (fixClaim: slot, kept while it's on the way / at it).
const BAR_SIGHT = 25, BAR_NOTICE = [20, 50];
let fixClaim = {};
function barsSeen(C) {
  const K = C.hBars || (C.hBars = []), now = PR.tick, p = C.pos, ay = C.bot ? C.bot.ay : C.ft.yaw, h = ((CHARS[C.charId] || {}).height || 1.72) * 0.88;
  L().barriers.forEach((B, i) => {
    if ((now + i + C.slot) % 10) return;   // (each window checked every 10 frames)
    const dx = B.c.x - p.x, dz = B.c.z - p.z, d = Math.hypot(dx, dz);
    const sees = d < 3 || d < BAR_SIGHT && (dx * Math.sin(ay) + dz * Math.cos(ay)) / d > VIEW_COS && lineClear(p.x, p.y + h, p.z, B.c.x - B.n[0] * 0.3, B.c.y + 1, B.c.z - B.n[1] * 0.3);
    if (!sees) return;
    const k = K[i] || (K[i] = { n: BOARDS, at: 0 }), n = H.boards[i];
    if (n < BOARDS && k.n >= BOARDS) k.at = now + BAR_NOTICE[0] + (rnd() * (BAR_NOTICE[1] - BAR_NOTICE[0]) | 0);   // (just noticed it's broken)
    k.n = n;
  });
  return K;
}   // swarmed: this many Primids within 4 m of a teammate; how long a CPU commits to helping
const reach = new Map();   // goal (a wall-buy / crate spot) -> whether a path gets there (cleared when doors open)
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function primidsNear(p, r) { let n = 0; for (const P of PR.list) if (P.st !== 'dead' && P.st !== 'spawn' && P.inside && flat(P.pos, p) < r && Math.abs(P.pos.y - p.y) < 2.5) n++; return n; }
function canReach(p, g) {
  if (reach.has(g)) return reach.get(g);
  const nav = navFor(ARENA), ok = !!nav && !!navPath(nav, p.x, p.y, p.z, g.x, g.y, g.z, 15000, botBlk);
  reach.set(g, ok); return ok;
}
// which room a point is in (L().rooms, from the map: a corridor counts as the nearest room); null if the map has none
function zoneAt(q) {
  const R = L().rooms; if (!R) return null; let best = null, bd = Infinity;
  for (const r of R) { const d = Math.hypot(Math.max(r.x0 - q.x, 0, q.x - r.x1), Math.max(r.z0 - q.z, 0, q.z - r.z1)); if (d < bd) { bd = d; best = r.zone; } }
  return best;
}
// Whether a CPU buys a wall gun (or its ammo) it can afford: decided once a round for each, not always. A new gun is
// likelier with more coins to spare and in later rounds, less so with a gun already in hand (trading up); ammo for the
// gun it has, when it's low, more often than not. Kept in C.hBuy (local: offline only, as CPUs are).
function wantsBuy(C, W, own, coins) {
  const k = W.id + (own ? ':ammo' : ''), M = C.hBuy && C.hBuy.round === H.round ? C.hBuy : (C.hBuy = { round: H.round });
  if (M[k] == null) {
    const spare = (coins - (own ? W.cost / 2 : W.cost)) / 1000;
    M[k] = rnd() < (own ? 0.6 : Math.min(0.85, 0.2 + spare * 0.5 + (H.round >= 3 ? 0.15 : 0) - (C.ft.pick ? 0.15 : 0)));
  }
  return M[k];
}
const front = (W, k = 0.9) => ({ x: W.at.x + W.n[0] * k, y: W.at.y - 1.6, z: W.at.z + W.n[1] * k });   // the floor before a wall gun
// helping a swarmed teammate: the Primids round them count as this much nearer (metres) when picking a target
function botPrefer(C, T) {
  const m = C.hHelp && players().find(D => D.slot === C.hHelp.slot);
  return m && T.pos && flat(T.pos, m.pos) < 4.5 ? 12 : 0;
}
function botTask(C) {
  const K = botJob(C); if (!K || K.wait || H.phase !== 'wave' && H.phase !== 'break') return K;
  const w = botWatch(C); if (!w) return K.goal ? K : null;
  if (!K.goal) return { watchOnly: true, watch: w };
  K.watch = w; return K;
}
function botJob(C) {
  if (!H.on || C.hAssist || C.hBoss) return null;
  const me = C.slot, p = C.pos, F = C.ft, coins = H.free ? 1e9 : H.coins[me] || 0;
  if (H.down[me] || H.out[me] || H.phase === 'over' || H.phase === 'won') return { wait: true };
  const brk = H.phase === 'break' || H.train, calm = brk || primidsNear(p, 7) === 0;
  // a downed teammate: revive (hold G beside them)
  let rv = null, rd = 45;
  for (const D of players()) if (D !== C && H.down[D.slot]) { const d = flat(D.pos, p); if (d < rd) { rd = d; rv = D; } }
  if (rv && (primidsNear(rv.pos, 2.5) === 0 || (H.rev[rv.slot] || 0) > REVIVE * 0.5)) return { now: true, goal: rv.pos, at: 1.1, act: 'hold', face: rv.pos };
  if (H.phase === 'boss') { const g = bossDodge(C); if (g) return { now: true, goal: g, at: 1.5 }; }   // (Master Hand's attack about to land on it: out of the way)
  if (H.phase === 'boss') return null;   // (the boss stage: nothing to buy or rebuild)
  // a teammate being swarmed (HELP_N+ Primids round them, fewer when they're low): go and help, as a teammate hearing
  // the call-out would, unless it's swarmed worse itself. It sticks with it HELP_T frames or until they're clear;
  // there, it goes after the Primids round them first (BOT_HOOK.prefer)
  const hm = C.hHelp && players().find(D => D.slot === C.hHelp.slot);
  let mate = hm && PR.tick < C.hHelp.until && !H.down[hm.slot] && !H.out[hm.slot] ? hm : null;
  if (!mate && !brk && (PR.tick + me * 7) % 20 === 0) {   // (looked for 3 times a second)
    let best = 0; const mine = primidsNear(p, 4);
    for (const D of players()) {
      if (D === C || H.down[D.slot] || H.out[D.slot] || D.ft.dead) continue;
      const n = primidsNear(D.pos, 4), d = flat(D.pos, p);
      if (n < (D.ft.hp < D.ft.hpMax * 0.4 ? HELP_N - 1 : HELP_N) || n <= mine || d > 40) continue;
      const sc = n * 10 - d * 0.3 + (D.botName ? 0 : 5);   // (the human first, at a tie)
      if (sc > best) { best = sc; mate = D; }
    }
    if (mate) { C.hHelp = { slot: mate.slot, until: PR.tick + HELP_T }; if (C.bot) C.bot.pickT = 0; }
  }
  if (mate && (primidsNear(mate.pos, 5) === 0 || primidsNear(p, 4) >= HELP_N + 1)) { C.hHelp = null; mate = null; }   // (cleared; or it's in trouble itself)
  if (mate) {
    let cx = 0, cz = 0, k = 0; for (const P of PR.list) if (P.st !== 'dead' && P.inside && flat(P.pos, mate.pos) < 4) { cx += P.pos.x; cz += P.pos.z; k++; }
    const d = flat(mate.pos, p);
    const big = k >= 6;   // (a big crowd: help from its edge, shooting in, not from the middle of it)
    return { now: d > (big ? 9 : 7) && primidsNear(p, 2.5) === 0, goal: mate.pos, at: big ? 6 : 2.5, fightR: 99, face: k ? { x: cx / k, z: cz / k } : mate.pos };
  }
  // the Mystery Crate's gun, waiting
  const X = H.box, bx = L().boxSpots[X.spot].at;
  if (X.st === 'ready' && X.user === me && X.pick) return { now: true, goal: bx, at: 1.5, act: 'press', face: bx };
  if (calm) {
    // a broken window: rebuild it
    // a broken window: rebuild it, if it has SEEN it's broken (barsSeen) and no one else is at it (fixClaim, or a player there)
    const z = openZones(), kb = barsSeen(C); let bb = null, bi = -1, bd = brk ? 30 : 12;
    L().barriers.forEach((B, i) => {
      const k = kb[i]; if (H.boards[i] >= BOARDS || !z.has(B.zone) || !k || k.n >= BOARDS || PR.tick < k.at) return;
      const cl = fixClaim[i]; if (cl && cl.slot !== me && PR.tick < cl.until) return;
      if (players().some(D => D !== C && !H.down[D.slot] && flat(D.pos, B.in) < 2.5)) return;
      const d = flat(B.in, p); if (d < bd) { bd = d; bb = B; bi = i; } });
    if (bb) { fixClaim[bi] = { slot: me, until: PR.tick + 30 }; return { now: true, goal: bb.in, at: 0.8, act: 'hold', face: bb.c }; }
    // a wall gun: buy one (none in hand, or trading the Blaster up), or its ammo when low
    // a wall gun in the room it's in (never one across the map, or behind a locked door), if it can pay and decides to
    // (wantsBuy): one in hand to trade the Blaster up, or its ammo when low
    const pk = F.pick, here = zoneAt(p);
    if (brk || primidsNear(p, 12) === 0) for (const W of L().wallbuys) {
      if (zoneAt(W.at) !== here) continue;
      const D = WEAPONS[W.id], own = pk && pk.id === W.id, g = front(W);
      const can = own ? !D.inf && pk.n < usesOf(W.id) * 0.3 && coins >= W.cost / 2 + 100
        : (!pk || pk.id === 'sfaBlaster' && coins >= W.cost + 500) && coins >= W.cost;
      if (can && wantsBuy(C, W, own, coins) && canReach(p, g)) return { now: true, goal: g, at: 0.7, act: 'press', face: W.at };
    }
    // a Mystery Crate spin with coins to spare, between rounds
    if (brk && !H.train && X.st === 'idle' && H.round >= 2 && coins >= BOX_COST + 300 && (!pk || WEAPONS[pk.id].inf || pk.id === 'sfaMachineGun') && canReach(p, bx))
      return { now: true, goal: bx, at: 1.5, act: 'press', face: bx };
    // a door, once rich: only the richest CPU, between rounds, from round 3
    if (brk && !H.train && H.round >= 3 && cpus().every(c => c === C || (H.coins[c.slot] || 0) <= coins)) {
      for (const D of L().doors) {
        if (H.open[D.id] || D.exit && !exitReady() || coins < D.cost + 1000 || !D.zones.some(q => z.has(q))) continue;
        const n = D.axis === 'z' ? [1, 0] : [0, 1], a = { x: D.c.x + n[0] * 1.6, y: D.c.y, z: D.c.z + n[1] * 1.6 }, b = { x: D.c.x - n[0] * 1.6, y: D.c.y, z: D.c.z - n[1] * 1.6 };
        const g = flat(a, p) < flat(b, p) ? a : b;
        if (canReach(p, g)) return { now: true, goal: g, at: 1.2, act: 'press', face: D.c };
      }
    }
  }
  // stay with the team: the nearest standing human (else teammate), when they're off away from here
  let ld = null, ldd = Infinity;
  for (const D of players()) { if (D === C || H.down[D.slot] || H.out[D.slot] || D.ft.dead) continue; const d = flat(D.pos, p) - (D.botName ? 0 : 1e3); if (d < ldd) { ldd = d; ld = D; } }
  // hurt, mid-round: back off toward the team for the health to come back (not every time: players push their luck)
  if (!brk && F.hp < F.hpMax * 0.3 && primidsNear(p, 4) > 0 && ld && flat(ld.pos, p) > 3 && (F.t + me * 97) % 600 < 400) return { now: true, goal: ld.pos, at: 2.5 };
  if (ld && flat(ld.pos, p) > (brk ? 9 : 10)) return { goal: ld.pos, at: brk ? 4 : 6, fightR: 12 };
  // between rounds: mill about near the team (a spot a few metres off, a new one every few seconds), not frozen in place
  if (brk) {
    const W = C.hWander, nav = navFor(ARENA);
    if (nav && (!W || F.t > W.t)) {
      // (a spot on the team's own floor, in a straight walk from them: not up on a catwalk overhead or through a wall)
      const c = ld ? ld.pos : p; let at = null;
      for (let k = 0; k < 10 && !at; k++) { const a = rnd() * 6.283, r = 2 + rnd() * 4, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
        if (navSafe(nav, x, c.y, z) && walkLine(nav, c.x, c.y, c.z, x, c.y, z)) at = { x, y: c.y, z }; }
      C.hWander = at && { ...at, t: F.t + 150 + (rnd() * 240 | 0) };   // (F.t: the fighter's clock, which runs in Training too)
    }
    if (C.hWander) return { goal: C.hWander, at: 0.8 };
  }
  return {};   // (nothing to do: botTask adds where to look)
}

// ---------- the Mystery Crate ----------
function useBox(me) {
  const X = H.box;
  if (X.st === 'idle') { if (!pay(me, BOX_COST)) return; X.st = 'spin'; X.t = BOX_SPIN; X.user = me; X.uses++;
    const bearP = X.uses > 4 ? (X.uses > 8 ? 0.5 : 0.17) : 0;
    X.bear = L().boxSpots.length > 1 && srnd() < bearP;
    if (!X.bear) { const pool = BOX_POOL.filter(([id]) => !(FT.pick && FT.pick.id === id)), tot = pool.reduce((s, e) => s + e[1], 0); let r = srnd() * tot; X.pick = pool.find(e => (r -= e[1]) < 0)[0]; }
    sfxAt('hCrateOpen', L().boxSpots[X.spot].at, 0.8); return; }
  if (X.st === 'ready' && X.user === me && X.pick) { const D = WEAPONS[X.pick]; FT.pick = { id: X.pick, n: usesOf(X.pick) }; FT.wpn = 2; X.st = 'idle'; X.pick = null; sfxAt('hGet', FT.pos, 0.8); if (ACTIVE === LOCAL && !isQuiet()) say(D.name + '!'); vo('crate', me); }
}
function boxTick() {
  const X = H.box; if (X.st === 'idle') return;
  if (--X.t > 0) return;
  if (X.st === 'spin') {
    if (X.bear) { X.st = 'bear'; X.t = 150; H.coins[X.user] += BOX_COST; cue('Mr. Saturn! The crate moves on', false, null, true); sfxAt('hSaturn', L().boxSpots[X.spot].at, 0.9); }
    else { X.st = 'ready'; X.t = BOX_OFFER; }
  } else if (X.st === 'ready') { X.st = 'idle'; X.pick = null; }
  else if (X.st === 'bear') { X.st = 'moving'; X.t = BOX_MOVE; sfxAt('hCrateVanish', L().boxSpots[X.spot].at, 0.8); }   // (a bad draw: the crate goes)
  else if (X.st === 'moving') { let s = X.spot; while (s === X.spot) s = (srnd() * L().boxSpots.length) | 0; X.spot = s; X.st = 'idle'; X.uses = 0; X.bear = false; }
}

// ---------- the looks: boards, doors, wall-buys, the crate, drops ----------
// closed doors: metal shutters, in the map's own door texture when it has one (DOOR_TEX, taken from the map's loaded
// textures: the Research Facility's sliding door, 2801kd_door01), turned grey (a desaturated copy) and darkened by the
// material, else plain dark steel. The panel (doorMat) is recessed in a bevelled frame (doorFrameMat, darker still).
const DOOR_TEX = '2801kd_door01', DOOR_C = 0x8a8e94, DOOR_FRAME_C = 0x5a5e64;
// The boards: one slat of Brawl's Crate (brawl-crate.glb's ItmCommonBoxB00, the lower panel's second slat, PLANK px),
// cut out, turned to run along the board and tiled (mirrored, so the repeats don't seam) every PLANK_LEN metres
const PLANK = [27, 124, 21, 94], PLANK_LEN = 1.0;   // (x, y, w, h in the 128x256 texture; a tile's length along a board)
const boardMat = new THREE.MeshLambertMaterial({ color: 0x9a6a3a });
function plankTex() {
  if (boardMat.map) return;
  loadGlb('models/arena/brawl-crate.glb', g => {
    let im = null; g.scene.traverse(o => { if (o.isMesh && !im) for (const mt of [].concat(o.material)) if (mt.map && mt.map.image) im = mt.map.image; });
    if (!im) return;
    const [sx, sy, sw, sh] = PLANK, k = im.width / 128, cv = document.createElement('canvas'); cv.width = sh * k * 2; cv.height = sw * k * 2;
    const x = cv.getContext('2d'); x.translate(cv.width / 2, cv.height / 2); x.rotate(-Math.PI / 2);   // (the slat runs up the crate: along the board here)
    x.drawImage(im, sx * k, sy * k, sw * k, sh * k, -cv.height / 2, -cv.width / 2, cv.height, cv.width);
    const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.MirroredRepeatWrapping; t.anisotropy = 4;
    boardMat.map = t; boardMat.color.set(0xffffff); boardMat.needsUpdate = true;
  }, () => console.info('brawl-crate.glb not loaded (barricade boards)'));
}
// a board's box with its faces' u in tiles (one per PLANK_LEN along it, from `off`) rather than the whole texture stretched over it
function boardGeo(len, off) {
  const geo = new THREE.BoxGeometry(len, 0.22, 0.08), uv = geo.attributes.uv;
  for (let i = 8; i < 24; i++) uv.setX(i, off + uv.getX(i) * len / PLANK_LEN);   // (faces 2-5: top, bottom, front, back; the ends stay as they are)
  return geo;
}const doorMat = new THREE.MeshStandardMaterial({ color: 0x3a3e44, metalness: 0.55, roughness: 0.45 }), doorFrameMat = doorMat.clone();
function doorTex() {
  if (doorMat.map) return;
  const Mp = MAPS[ARENA.id] || ARENA, t = Mp.tex && Mp.tex[DOOR_TEX];   // (the map itself: its textures load after ARENA copied it)
  if (!t || !t.image || !t.image.width) return;
  const im = t.image, cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
  const x = cv.getContext('2d'); x.drawImage(im, 0, 0); const px = x.getImageData(0, 0, cv.width, cv.height), d = px.data;
  for (let i = 0; i < d.length; i += 4) { const g = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = g; }
  x.putImageData(px, 0, 0);
  const g = new THREE.CanvasTexture(cv); g.encoding = t.encoding; g.wrapS = g.wrapT = THREE.ClampToEdgeWrapping; g.anisotropy = 4;
  for (const [m, c] of [[doorMat, DOOR_C], [doorFrameMat, DOOR_FRAME_C]]) { m.map = g; m.color.set(c); m.needsUpdate = true; }
}
// One door, built along x (w wide, h tall, T thick, centred on its middle) and the same from both sides: a frame
// round it with its edges bevelled (inside and out), a thinner panel recessed in it, and a bevelled rib across the
// panel's middle. Every face's texture is placed by its x and y on the door, so both faces read the same.
function doorModel(w, h, T = 0.5) {
  const g = new THREE.Group(), B = 0.05, rim = Math.min(0.32, w * 0.12), inT = T * 0.45;
  const uv = geo => { const p = geo.attributes.position, a = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { a[i * 2] = p.getX(i) / w + 0.5; a[i * 2 + 1] = p.getY(i) / h + 0.5; }
    geo.setAttribute('uv', new THREE.BufferAttribute(a, 2)); return geo; };
  const ext = (shape, depth) => { const e = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * B, bevelEnabled: true, bevelThickness: B, bevelSize: B, bevelSegments: 1, curveSegments: 1 }); e.translate(0, 0, -(depth - 2 * B) / 2); return uv(e); };
  const rect = (x0, y0, x1, y1) => { const s = new THREE.Shape(); s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.lineTo(x0, y0); return s; };
  const fr = rect(-w / 2 + B, -h / 2 + B, w / 2 - B, h / 2 - B), hole = new THREE.Path(), hx = w / 2 - rim - B, hy = h / 2 - rim - B;
  hole.moveTo(-hx, -hy); hole.lineTo(-hx, hy); hole.lineTo(hx, hy); hole.lineTo(hx, -hy); hole.lineTo(-hx, -hy); fr.holes.push(hole);
  g.add(new THREE.Mesh(ext(fr, T), doorFrameMat));   // the frame
  g.add(new THREE.Mesh(uv(new THREE.BoxGeometry(2 * hx + 2 * B + 0.02, 2 * hy + 2 * B + 0.02, inT)), doorMat));   // the recessed panel
  g.add(new THREE.Mesh(ext(rect(-hx + B, -0.14 + B, hx - B, 0.14 - B), inT + 0.16), doorFrameMat));   // the rib across it
  return g;
}
const goldMat = new THREE.MeshBasicMaterial({ color: 0xffc83a });
const LK = { boards: [], doors: [], box: null, spin: [], bear: null, drops: [], st: [] };
// The Mystery Crate: Brawl's own Crate item (ItmCommonBrres.pac, ItmBox00: models/arena/brawl-crate.glb from
// tools/brawl-rip/stage2glb.py; 16 units across, centred), at the Primids' scale (K), lit from within a little (its own
// texture as a soft warm glow) so it reads in a dark map. Opened, it shakes while the guns spin above it.
const crateMats = [];
function crate(box) {
  const inner = new THREE.Group(); box.add(inner); box.userData.m = inner;
  loadGlb('models/arena/brawl-crate.glb', g => {
    const m = g.scene; m.scale.setScalar(K); m.position.y = 8 * K;
    m.traverse(o => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true;
      for (const mt of [].concat(o.material)) { if (mt.map) mt.emissiveMap = mt.map; mt.emissive = new THREE.Color(0xffc27a); mt.emissiveIntensity = 0.22; mt.metalness = 0; mt.roughness = 0.85; mt.needsUpdate = true; crateMats.push(mt); } });
    inner.add(m);
    // its shadow: the crate's own meshes again, squashed flat onto the floor from a lamp (crateShadow), each frame
    m.updateMatrixWorld(true);
    m.traverse(o => { if (!o.isMesh) return; const s = new THREE.Mesh(o.geometry, shadowMat); s.matrixAutoUpdate = false; s.updateMatrixWorld = () => {}; s.frustumCulled = false;   // (its matrixWorld is set by crateShadow: kept from the scene's update)
      s.renderOrder = 2; s.userData.src = o; LK.crateShadow.push(s); G.add(s); });
  }, () => console.info('brawl-crate.glb not loaded'));
}
// The Mystery Crate's shadow, live (it moves between spots, so it can't be baked with the map): its meshes projected
// onto the floor from the nearest lamp above it within 10 m (the map's lamps: Ly.lamps), else from straight overhead.
// A stencil keeps overlapping faces from darkening one spot twice.
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
const _lp = new THREE.Vector3(), _pm = new THREE.Matrix4();
function crateShadow(Ly, at, on) {
  for (const s of LK.crateShadow) s.visible = on;
  if (!on || !LK.crateShadow.length) return;
  let best = null, bd = 100;
  for (const p of Ly.lamps || []) { const d = (p.x - at.x) ** 2 + (p.z - at.z) ** 2; if (p.y > at.y + 2.6 && d < bd) { bd = d; best = p; } }
  // (from the lamp's side, but no more than 1.2 m off the crate's top for each 6 m up: a soft room light, not a
  // long raking one)
  if (best) { _lp.copy(best); const dx = _lp.x - at.x, dz = _lp.z - at.z, h = Math.hypot(dx, dz), mx = (_lp.y - at.y) * 0.2; if (h > mx) { _lp.x = at.x + dx * mx / h; _lp.z = at.z + dz * mx / h; } }
  else _lp.set(at.x + 0.3, at.y + 6, at.z + 0.2);
  // onto the plane y = y0 (n = (0, 1, 0), d = -y0) from the point light L: M = (n.L + d) I - L (x) (n, d)
  const y0 = at.y + 0.02, k = _lp.y - y0;
  _pm.set(k, -_lp.x, 0, _lp.x * y0,  0, k - _lp.y, 0, _lp.y * y0,  0, -_lp.z, k, _lp.z * y0,  0, -1, 0, k + y0);
  LK.box.updateMatrixWorld(true);
  for (const s of LK.crateShadow) s.matrixWorld.multiplyMatrices(_pm, s.userData.src.matrixWorld);
}
// the wall guns' halo: a radial fade, additive, so it only ever brightens the wall
let haloM = null;
function haloMat() {
  if (haloM) return haloM;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,214,150,0.55)'); g.addColorStop(0.45, 'rgba(255,190,110,0.18)'); g.addColorStop(1, 'rgba(255,170,80,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return haloM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
}
// Mr. Saturn (original, built here): a big pale head, dot eyes, a pink nose, little feet, a red bow
function saturn() {
  const g = new THREE.Group(), skin = new THREE.MeshLambertMaterial({ color: 0xf4dcc0 }), blk = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), skin); head.scale.set(1, 0.9, 0.95); head.position.y = 0.55; g.add(head);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), blk); e.position.set(s * 0.14, 0.62, 0.38); g.add(e);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), skin); f.scale.set(1, 0.6, 1.5); f.position.set(s * 0.13, 0.06, 0.08); g.add(f); }
  const n = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshLambertMaterial({ color: 0xf08aa0 })); n.position.set(0, 0.5, 0.42); g.add(n);
  const b = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.03, 6, 10), new THREE.MeshLambertMaterial({ color: 0xd02030 })); b.position.set(0.05, 0.98, 0); g.add(b);
  return g;
}
function buildLooks() {
  for (const m of [doorMat, doorFrameMat]) { m.map = null; m.color.set(m === doorMat ? 0x3a3e44 : 0x2a2d32); m.needsUpdate = true; }
  plankTex(); G.visible = true; LK.boards = []; LK.doors = []; LK.drops = []; LK.crateShadow = [];
  for (const B of L().barriers) {   // six boards across each window (from outside in: the last one on is the first one off)
    const set = [], perp = [-B.n[1], B.n[0]];
    for (let k = 0; k < BOARDS; k++) {
      const m = new THREE.Mesh(boardGeo(B.w + 0.3, ((LK.boards.length * 7 + k * 3) % 10) / 10), boardMat);   // (each starts at a different place in the grain)
      m.position.set(B.c.x + B.n[0] * 0.35, 0.35 + k * 0.38, B.c.z + B.n[1] * 0.35);   // (in the opening)
      m.rotation.set(0, Math.atan2(perp[0], perp[1]) + Math.PI / 2, (k % 2 ? 1 : -1) * 0.12); G.add(m); set.push(m);
    }
    LK.boards.push(set);
  }
  for (const D of L().doors) {
    const m = doorModel(D.w, D.h); m.position.set(D.c.x, D.h / 2, D.c.z); if (D.axis === 'z') m.rotation.y = Math.PI / 2; G.add(m);
    const t = new THREE.Mesh(new THREE.BoxGeometry(D.axis === 'z' ? 0.55 : D.w + 0.1, 0.12, D.axis === 'z' ? D.w + 0.1 : 0.55), goldMat); t.position.set(D.c.x, D.h - 0.3, D.c.z); G.add(t);
    LK.doors.push([m, t]);
  }
  for (const B of L().wallbuys) {   // the gun on the wall in a gold frame (a trophy stand's trim)
    const w = weaponMesh(B.id), ry = Math.atan2(B.n[0], B.n[1]) + Math.PI / 2;
    w.position.set(B.at.x + B.n[0] * 0.25, B.at.y, B.at.z + B.n[1] * 0.25); w.rotation.y = ry; G.add(w);
    const f = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.04), new THREE.MeshBasicMaterial({ color: 0xffc83a, wireframe: true }));
    f.position.set(B.at.x + B.n[0] * 0.05, B.at.y, B.at.z + B.n[1] * 0.05); f.rotation.y = Math.atan2(B.n[0], B.n[1]); G.add(f);
    // a soft glow so the gun reads in a dark map: a warm halo on the wall behind it, and the gun lit from within a little
    const hl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), haloMat());
    hl.position.set(B.at.x + B.n[0] * 0.03, B.at.y, B.at.z + B.n[1] * 0.03); hl.rotation.y = Math.atan2(B.n[0], B.n[1]); hl.renderOrder = 1; G.add(hl);
    w.traverse(o => { if (!o.isMesh) return; o.material = [].concat(o.material).map(mt => { const c = mt.clone(); if (c.emissive) { c.emissive.set(0xffd9a0); c.emissiveIntensity = 0.35; if (c.map) c.emissiveMap = c.map; } return c; }); if (o.material.length === 1) o.material = o.material[0]; });
  }
  LK.st = []; for (const Mc of L().machines || []) stationLook(Mc); if (LK.st.length) stationItems();
  const box = new THREE.Group(); crate(box);
  LK.box = box; G.add(box); LK.bear = saturn(); LK.bear.visible = false; G.add(LK.bear);
  LK.spin = BOX_POOL.map(([id]) => { const m = weaponMesh(id); m.visible = false; G.add(m); return m; });
  // the power-ups: Brawl's items (models/items/brawl-powerups.glb, tools/brawl-rip/item2glb.py): Max Ammo = the metal
  // crate (ItmBox01), small; the Smash Ball (ItmSmashBall: drawn facing the camera, its rainbow shell scrolling, as
  // Brawl's texture animation does); the Assist Trophy (ItmAssist); the Heart Container (ItmHeart, phase 2 of the boss). Self-lit a little, so they read in the dark.
  LK.pu = {};
  loadGlb('models/items/brawl-powerups.glb', g => {
    for (const [kind, name, size] of [['ammo', 'ItmBox01', 0.6], ['smash', 'ItmSmashBall', 0.8], ['assist', 'ItmAssist', 1.0], ['heart', 'ItmHeart', 0.9]]) {
      const src = g.scene.getObjectByName(name); if (!src) continue;
      const b = new THREE.Box3().setFromObject(src), s = size / Math.max(...b.getSize(new THREE.Vector3()).toArray());
      const wrap = new THREE.Group(); src.scale.setScalar(s); wrap.add(src);
      src.traverse(o => { if (!o.isMesh) return; const mt = o.material;
        if (mt.transparent) { mt.depthWrite = false; if (kind === 'smash') mt.blending = THREE.AdditiveBlending; }
        if (mt.map) { mt.emissiveMap = mt.map; mt.emissive = new THREE.Color(0xffffff); mt.emissiveIntensity = kind === 'smash' ? 1 : 0.35; }
        if (kind === 'smash' && /_0$/.test(mt.name)) wrap.userData.core = mt.map;   // (the rainbow shell)
        if (kind === 'smash' && /_2$/.test(mt.name)) wrap.userData.ring = o; });
      wrap.visible = false; G.add(wrap); LK.pu[kind] = wrap;
    }
  }, () => console.info('brawl-powerups.glb not loaded'));
}
// ---------- the stations: a glass case on a pedestal, the Brawl item turning inside, lit in the perk's colour ----------
const ST_TURN = Math.PI * 2 / 7;   // the item: a full turn every 7 s
const stMetal = new THREE.MeshStandardMaterial({ color: 0x2b3038, metalness: 0.7, roughness: 0.38 });
let stGlow = null;
function glowTex() {   // a soft round glow (additive, tinted per station)
  if (stGlow) return stGlow;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.4, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return stGlow = new THREE.CanvasTexture(cv);
}
const infoOf = Mc => Mc.id === 'pap' ? PAP : PERKS[Mc.id];
function stationLook(Mc) {
  const P = infoOf(Mc), col = new THREE.Color(P.color), r = Mc.r, pap = Mc.id === 'pap';
  const ped = pap ? 0.75 : 0.85, glass = Mc.h - ped - 0.18, g = new THREE.Group(); g.position.copy(Mc.c); g.rotation.y = Math.atan2(Mc.n[0], Mc.n[1]);
  const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; g.add(m); return m; };
  const lit = new THREE.MeshBasicMaterial({ color: col }), add2 = new THREE.MeshBasicMaterial({ color: col, map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  add(new THREE.CylinderGeometry(r * 1.02, r * 1.12, ped, 28), stMetal, ped / 2).castShadow = true;               // the pedestal
  add(new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.06, 28), lit, 0.12);                                      // a lit band low on it
  const gl = add(new THREE.CylinderGeometry(r * 0.86, r * 0.86, glass, 32, 1, true), new THREE.MeshPhongMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.6),
    transparent: true, opacity: 0.16, shininess: 120, specular: 0xffffff, depthWrite: false, side: THREE.DoubleSide }), ped + glass / 2); gl.renderOrder = 2;
  for (const y of [ped + 0.03, ped + glass - 0.03]) add(new THREE.TorusGeometry(r * 0.86, 0.022, 6, 40), lit, y).rotation.x = Math.PI / 2;   // rings at the glass's ends
  add(new THREE.CylinderGeometry(r * 1.0, r * 0.94, 0.18, 28), stMetal, ped + glass + 0.09);                    // the cap
  { const u = add(new THREE.CircleGeometry(r * 0.8, 32), add2.clone(), ped + glass - 0.01); u.rotation.x = Math.PI / 2; u.material.opacity = 0.5; }   // a glow under the cap
  const fl = add(new THREE.CircleGeometry(r * 0.8, 32), add2, ped + 0.025); fl.rotation.x = -Math.PI / 2; fl.material.opacity = 0.4;   // light pooled on the floor of the case
  const halo = add(new THREE.PlaneGeometry(r * 2.4, glass * 1.1), add2.clone(), ped + glass / 2); halo.material.opacity = 0.35; halo.renderOrder = 1;
  const base = add(new THREE.CircleGeometry(r * 2.2, 32), add2.clone(), 0.02); base.rotation.x = -Math.PI / 2; base.material.opacity = 0.45;   // a glow on the floor round it
  const spin = new THREE.Group(); spin.position.y = ped + glass / 2; g.add(spin);
  G.add(g); LK.st.push({ Mc, g, spin, halo, size: pap ? 1.05 : 0.62 });
}
function stationItems() {   // the Brawl items (tools/brawl-rip/item2glb.py), each centred and scaled into its case
  loadGlb('models/items/brawl-perks.glb', gl => {
    for (const S_ of LK.st) {
      const src = gl.scene.getObjectByName(infoOf(S_.Mc).item); if (!src) continue;
      const o = src.clone(); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrixWorld(true);
      const b = new THREE.Box3(); o.traverse(m => { if (m.isMesh && !/Grow/.test(m.name)) b.expandByObject(m); }); if (b.isEmpty()) b.setFromObject(o);   // (sized by its body: the Team Healer's glow shell, Grow, is far wider)
      const sz = b.getSize(new THREE.Vector3()), k = S_.size / Math.max(sz.x, sz.y, sz.z), c = b.getCenter(new THREE.Vector3());
      o.scale.setScalar(k); o.position.copy(c).multiplyScalar(-k);
      const two = S_.Mc.id === 'healer';   // (the Team Healer's ring and shell are single faces in Brawl: both sides drawn)
      o.traverse(m => { if (!m.isMesh) return; m.material = [].concat(m.material).map(mt => { const q = mt.clone(); if (q.map && q.emissive) { q.emissiveMap = q.map; q.emissive = new THREE.Color(0xffffff); q.emissiveIntensity = 0.4; } if (q.transparent) q.depthWrite = false; if (two) q.side = THREE.DoubleSide; return q; }); if (m.material.length === 1) m.material = m.material[0]; });
      S_.spin.add(o);
    }
  }, () => console.info('brawl-perks.glb not loaded'));
}
// ---------- the station panel: what the station under the crosshair does (its own overlay, apart from the small prompt) ----------
const stPanel = document.createElement('div'); stPanel.className = 'st-panel'; stPanel.hidden = true; document.body.append(stPanel);
const _ro = new THREE.Vector3(), _rd = new THREE.Vector3();
function stationAimed() {   // the station the crosshair is on (a ray from the camera; not through a wall: no farther than the aim point)
  camera.getWorldPosition(_ro); camera.getWorldDirection(_rd);
  const ap = S.aimPt, lim = ap ? Math.hypot(ap[0] - _ro.x, ap[1] - _ro.y, ap[2] - _ro.z) + 0.6 : 14;
  let best = null, bt = Math.min(14, lim);
  for (const T of LK.st) {
    const { c, r, h } = T.Mc, ox = _ro.x - c.x, oz = _ro.z - c.z, a = _rd.x * _rd.x + _rd.z * _rd.z; if (a < 1e-6) continue;
    const bq = ox * _rd.x + oz * _rd.z, cq = ox * ox + oz * oz - r * r * 1.1, disc = bq * bq - a * cq; if (disc < 0) continue;
    const t = (-bq - Math.sqrt(disc)) / a, y = _ro.y + _rd.y * t;
    if (t > 0 && t < bt && y > c.y && y < c.y + h) { bt = t; best = T; }
  }
  return best;
}
let stKey = '';
function stationPanel() {
  const T = S.arena && H.on && LOCAL && !LOCAL.ft.dying && !LOCAL.ft.hDown && !S.board ? stationAimed() : null;
  if (!T) { if (!stPanel.hidden) { stPanel.hidden = true; stKey = ''; } return; }
  const Mc = T.Mc, P = infoOf(Mc), me = LOCAL.slot, mine = H.perks[me] || [], near = Math.hypot(LOCAL.pos.x - Mc.at.x, LOCAL.pos.z - Mc.at.z) < 1.6;
  const key = keyName(keysOfAct('use')[0]), coins = H.free ? Infinity : H.coins[me] || 0;
  let cost = Mc.id === 'pap' ? PAP.cost : perkCost(Mc.id), st, ok = false;
  if (Mc.id === 'pap') {
    const g = withFighter(LOCAL, gunInHand);
    st = !g ? 'Hold a gun to upgrade it' : upgraded(me, g.key) ? g.name + ': upgraded' : (ok = true, 'Upgrade the ' + g.name);
  } else if (mine.includes(Mc.id)) st = 'Yours';
  else if (mine.length >= PERK_MAX) st = `You hold ${PERK_MAX} perks already`;
  else if (Mc.id === 'healer' && solo() && (H.healN[me] || 0) >= HEAL_BUYS) st = 'All used up this match';
  else { ok = true; st = 'Buy'; }
  const can = ok && coins >= cost, act = ok ? (near ? (can ? `<kbd>${key}</kbd> ${st}` : 'Not enough coins') : 'Walk up to it') : st;
  const html = `<i class="st-tag">${Mc.id === 'pap' ? 'Upgrade' : 'Perk'}${Mc.id === 'pap' ? '' : ` · ${mine.length}/${PERK_MAX}`}</i><b class="st-name">${P.name}</b>` +
    P.info.map(l => `<p>${l}</p>`).join('') + `<div class="st-foot"><span class="st-cost${ok && !can ? ' no' : ''}">◉ ${cost.toLocaleString()}</span><span class="st-act${can && near ? ' go' : ''}">${act}</span></div>`;
  if (html !== stKey) { stPanel.innerHTML = html; stPanel.style.setProperty('--c', P.color); stKey = html; }
  stPanel.hidden = false;
}
export function hordeFrame(dt, t) {
  if (!H.on) return;
  primidsFrame(dt);
  if (!doorMat.map && LK.doors.length) doorTex();
  const Ly = L();
  LK.boards.forEach((set, i) => set.forEach((m, k) => { m.visible = k < H.boards[i]; }));
  LK.doors.forEach(([m, tr], i) => { const d = Ly.doors[i], o = !!H.open[d.id]; m.position.y = o ? Math.max(-d.h / 2, m.position.y - 0.06) : d.h / 2; tr.visible = !o; m.visible = m.position.y > -d.h / 2 + 0.05; });   // (an opened door sinks into the floor)
  const X = H.box, sp = Ly.boxSpots[X.spot];
  LK.box.visible = X.st !== 'moving'; LK.box.position.copy(sp.at); LK.box.rotation.y = sp.ry;
  if (X.st === 'bear') LK.box.position.y += Math.max(0, 1.5 - X.t / 100) * 2;
  const open = X.st === 'spin' || X.st === 'ready' || X.st === 'bear', cm = LK.box.userData.m;
  cm.rotation.z = X.st === 'spin' ? Math.sin(t * 38) * 0.035 : 0; cm.rotation.x = X.st === 'spin' ? Math.cos(t * 31) * 0.03 : 0;
  for (const mt of crateMats) mt.emissiveIntensity = open ? 0.4 + 0.1 * Math.sin(t * 8) : 0.22;
  const showI = X.st === 'spin' ? Math.floor(t * 10) % LK.spin.length : X.st === 'ready' ? BOX_POOL.findIndex(e => e[0] === X.pick) : -1;
  LK.spin.forEach((m, i) => { m.visible = i === showI; if (m.visible) { m.position.set(sp.at.x, sp.at.y + 2.2 + (X.st === 'spin' ? (1 - X.t / BOX_SPIN) * 0.6 : 0.6), sp.at.z); m.rotation.y = t * 2; } });
  LK.bear.visible = X.st === 'bear'; if (LK.bear.visible) { LK.bear.position.set(sp.at.x, sp.at.y + 1.9, sp.at.z); LK.bear.rotation.y = Math.sin(t * 6) * 0.4; }
  crateShadow(Ly, sp.at, LK.box.visible && !!LK.box.userData.m.children.length);
  for (const kind in LK.pu) {   // the first drop of each kind (blinking in its last 5 s), floating
    const m = LK.pu[kind], D = H.drops.find(d => d.kind === kind);
    m.visible = !!D && (D.t > 300 || Math.floor(t * 6) % 2 === 0); if (!D) continue;
    const y = D.y + (kind === 'assist' ? 0.35 : 0.9) + Math.sin(t * 3) * 0.1;
    m.position.set(D.x, y, D.z);
    if (kind === 'smash') { m.quaternion.copy(camera.quaternion); if (m.userData.core) m.userData.core.offset.y = (t * 0.35) % 1; if (m.userData.ring) m.userData.ring.rotation.z = t * 1.5; }
    else m.rotation.y = t * (kind === 'ammo' ? 1.5 : 0.8);
  }
  for (const T of LK.st) { T.spin.rotation.y = t * ST_TURN; T.halo.rotation.y = Math.atan2(camera.position.x - T.g.position.x, camera.position.z - T.g.position.z) - T.g.rotation.y; }   // (the halo turns to face the camera)
  stationPanel();
  assistFrame();
  bossFrame(dt, t);
  drawHud();
}

// ---------- prompts and the HUD ----------
export function hordePrompt(F) {
  if (!H.on) return null;
  const C = FIGHTERS.find(c => c.ft === F); if (!C || F.dying || F.hDown) return H.down[C && C.slot] ? `Down: bleeding out ${Math.ceil(H.down[C.slot].t / 60)} s` : null;
  for (const D of players()) if (D !== C && H.down[D.slot] && D.pos.distanceTo(C.pos) < 2) return `Hold G: revive ${'▮'.repeat(Math.round((H.rev[D.slot] || 0) / REVIVE * 10)).padEnd(10, '▯')}`;
  const bi = nearBarrier(C.pos); if (bi >= 0 && H.boards[bi] < BOARDS) return `Hold G: rebuild the barrier (${H.boards[bi]}/${BOARDS})`;
  const w = nearThing(C.pos); if (!w) return null;
  if (w.door && w.door.exit && !exitReady()) return 'The Exit: open every other door first';
  if (w.door) return `G: open the way to ${L().zones[w.door.zones[1]]} (${w.door.cost} coins)`;
  if (w.buy) { const D = WEAPONS[w.buy.id], own = F.pick && F.pick.id === w.buy.id; return own ? (D.inf ? D.name + ' (yours)' : `G: ${D.name} ammo (${w.buy.cost / 2} coins)`) : `G: ${D.name} (${w.buy.cost} coins)`; }
  if (w.box) { const X = H.box; return X.st === 'idle' ? `G: Mystery Crate (${BOX_COST} coins)` : X.st === 'ready' && X.user === C.slot ? `G: take the ${WEAPONS[X.pick].name}` : null; }
  if (w.machine) return null;   // (the station panel: stationPanel)
  return null;
}
const hud = document.createElement('div'); hud.className = 'horde-hud'; hud.hidden = true;
hud.innerHTML = '<b class="hh-round"></b><ol class="hh-coins"></ol><ul class="hh-perks"></ul><p class="hh-msg" hidden></p>';
document.body.append(hud);
const hudRound = hud.querySelector('.hh-round'), hudCoins = hud.querySelector('.hh-coins'), hudMsg = hud.querySelector('.hh-msg'), hudPerks = hud.querySelector('.hh-perks');
// your own coins: big, on your player card above your name (teammates' stay in the list by the round number)
const myCoins = document.createElement('div'); myCoins.className = 'hh-mine'; myCoins.hidden = true;
document.getElementById('pcName').before(myCoins);
let msgT = 0;
// snd: its own sound (Brawl's, audio.js h* keys), else Brawl's info-window blip (quiet: none)
function cue(text, big, snd, quiet) {   // (quiet: no sound when snd is null)
  if (isQuiet()) return;   // (a rollback / snapshot re-run: it was shown the first time)
  hudMsg.textContent = text; hudMsg.hidden = false; hudMsg.classList.toggle('big', !!big); hudMsg.classList.toggle('count', /^Match starts in/.test(text)); msgT = performance.now() + (big ? 3500 : 2200);
  if (snd) sfxAt(snd, LOCAL ? LOCAL.pos : FT.pos, 0.8);
  else if (!quiet) sfxAt('hNotice', LOCAL ? LOCAL.pos : FT.pos, 0.7);
}
function drawHud() {
  hud.hidden = myCoins.hidden = !S.arena || !H.on;
  if (hud.hidden) return;
  const mine = '◉ ' + (H.free ? '∞' : ((LOCAL && H.coins[LOCAL.slot]) || 0).toLocaleString()); if (myCoins.textContent !== mine) myCoins.textContent = mine;
  hudRound.textContent = H.round || '';
  hudRound.classList.toggle('metal', !!H.special && H.phase === 'wave');
  hudRound.classList.toggle('blink', H.phase === 'break' && H.round > 0);
  const rows = players().filter(C => C !== LOCAL).map(C => `<li${C === LOCAL ? ' class="me"' : ''}><i>${H.down[C.slot] ? '✚' : H.out[C.slot] ? '✖' : '◉'}</i>${(H.coins[C.slot] || 0).toLocaleString()}</li>`).join('');
  if (hudCoins.innerHTML !== rows) hudCoins.innerHTML = rows;
  const pk = LOCAL ? (H.perks[LOCAL.slot] || []).map(k => `<li style="--c:${PERKS[k].color}">${PERKS[k].name}</li>`).join('') + ((H.pap[LOCAL.slot] || []).length ? '<li style="--c:#ffc83a">Upgraded gun</li>' : '') : '';
  if (hudPerks.innerHTML !== pk) hudPerks.innerHTML = pk;
  if (!hudMsg.hidden && performance.now() > msgT) hudMsg.hidden = true;
}

// ---------- rollback / snapshots (with the world: saveWorld / loadWorld / hashWorld) ----------
const cl = o => JSON.parse(JSON.stringify(o));
export function hordeSave() { if (!H.on) return null; const { on, ...rest } = H; return { h: cl(rest), p: savePrimids() }; }
export function hordeLoad(s) { if (!s || !H.on) return; const open = JSON.stringify(H.open); Object.assign(H, cl(s.h)); loadPrimids(s.p); if (JSON.stringify(H.open) !== open) blockDoors(); }
export function hordeHash(add) { if (!H.on) return; add(H.round); add(H.killed); add(H.spawned); for (const b of H.boards) add(b); for (const k in H.coins) add(H.coins[k]); for (const k in H.perks) add(H.perks[k].length); hashPrimids(add); }
