// Online play: rooms by code over PeerJS (the host connects directly to up to 3 others), the lobby with
// character select and ready-up, 3-stock / 8-minute matches, hits and K.O.s between players, the victory screen.
// The host is the hub: every message goes through it, and it decides when a match starts and who won.
import { S } from '../state.js';
import { NET } from './net.js';
import { COLORS } from '../fighter/targets.js';
import { RB, DELAY, MAX_RB, rbGone, rbGoneInfo, rbOnHash, rbOnInput, rbOnSync, rbStart, rbStop, rbTick } from './session.js';
import { FT, setState } from '../fighter/state.js';
import { CHARS, setCharacter, skinHooks, skinsOf } from '../fighter/registry.js';
import { addTag, fighterSpawnAt, simTick } from '../fighter/fighter.js';
import { ACTIVE, FIGHTERS, LOCAL, addFighter, fighterBySlot, removeFighter, removeOthers, resetFighter, setLocalSlot, withFighter } from '../fighter/context.js';
import { DM, dRoot, dmgEl } from '../fighter/dummy.js';
import { fRoot } from '../fighter/body.js';
import { GRIP } from '../fighter/grabs.js';
import { initAudio } from '../core/audio.js';
import { setSeed } from '../core/util.js';
import { NO_AIM } from '../core/input.js';
import { SPAWNS } from '../world/stage.js';
import { SPAWNS2, Z2 } from '../world/stage2d.js';
import { set2D } from '../mode2d.js';
import { RELAY, RelayPeer } from './relay.js';
import { ARENA_KILLS, arenaExit, arenaOnlineStart, arenaWinSpot } from '../arena/arena.js';
import { v1 } from '../core/util.js';

const STOCKS = 3, MATCH_MS = 8 * 60 * 1000;
const $ = id => document.getElementById(id);
const overlay = $('overlay'), menuEl = $('menu'), lobbyEl = $('lobby'), netMsgEl = $('netMsg'), lobbyMsgEl = $('lobbyMsg');
const codeEl = $('roomCode'), slotsEl = $('slots'), readyBtn = $('readyBtn'), joinInput = $('joinCode');
const timerEl = $('timer'), cardsEl = $('cards'), bannerEl = $('banner'), fStat = $('fStat');

let peer = null, conns = {}, peerSlot = {}, bannerT = 0, camSave = null, cardsT = 0;
const ID = code => 'pfgt-' + code.toLowerCase();
const netMsg = t => { netMsgEl.textContent = t; };
function banner(t, ms) { bannerEl.textContent = t; bannerEl.hidden = false; bannerT = ms ? performance.now() + ms : Infinity; }

// ---------- Connections ----------
function sendTo(slot, m, unreliable) {
  const c = conns[slot]; if (!c) return;
  const ch = unreliable && c.u && c.u.open ? c.u : c.r;
  if (ch && ch.open) ch.send(m);
}
// Host: deliver to one slot (m.to) or to everyone but the sender; the host's own copy is handled locally
function route(m) {
  const un = m.t === 'in';
  if (m.to != null) { if (m.to === 0) handle(m); else sendTo(m.to, m, un); return; }
  for (let s = 1; s < 4; s++) if (s !== m.from) sendTo(s, m, un);
  handle(m);
}
NET.send = (m, unreliable) => {
  m.from = NET.me;
  if (NET.host) route(m);
  else { const c = unreliable && conns.u && conns.u.open ? conns.u : conns.r; if (c && c.open) c.send(m); }
};
// Through serve.py's relay when the page came from it, else peer-to-peer over PeerJS
const newPeer = id => RELAY ? new RelayPeer(id) : id ? new window.Peer(id, PEER_OPTS) : new window.Peer(PEER_OPTS);
function needPeer() { if (RELAY || window.Peer) return true; netMsg('Online play could not load (the PeerJS script was blocked).'); return false; }
// How two players' browsers find a path to each other: STUN servers (most home networks), then PeerJS's public TURN
// relays for networks that block direct connections (strict routers, mobile data, some ISPs)
const PEER_OPTS = { debug: 0, config: { iceServers: [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
] } };
function mkCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }

function createRoom() {
  if (NET.on || !needPeer()) return;
  removeOthers();
  initAudio(); netMsg('Creating a room…');
  const code = mkCode();
  peer = newPeer(ID(code));
  peer.on('open', () => {
    Object.assign(NET, { on: true, host: true, me: 0, code, phase: 'lobby', players: [{ char: S.charId, skin: S.skin, ready: false }, null, null, null] });
    showLobby(); pushLobby();
  });
  peer.on('connection', hostConn);
  peer.on('error', e => {
    if (e.type === 'unavailable-id' && !NET.on) { peer.destroy(); peer = null; createRoom(); }
    else if (!NET.on) fail('Could not create a room (' + e.type + ').');
  });
}
function hostConn(c) {
  c.on('open', () => {
    let slot = peerSlot[c.peer];
    if (slot == null) {
      slot = NET.players.findIndex(p => !p);
      if (slot < 0 || NET.phase !== 'lobby') { c.send({ t: 'full' }); setTimeout(() => c.close(), 400); return; }
      NET.players[slot] = { char: 'donny', ready: false }; peerSlot[c.peer] = slot;
    }
    (conns[slot] = conns[slot] || {})[c.label === 'u' ? 'u' : 'r'] = c;
    c.on('data', d => { if (d && typeof d === 'object') { d.from = slot; route(d); } });
    c.on('close', () => dropSlot(slot, c.peer));
    if (c.label !== 'u') { c.send({ t: 'welcome', slot, from: 0 }); pushLobby(); }
  });
}
function dropSlot(slot, pid) {
  if (peerSlot[pid] !== slot) return;
  delete peerSlot[pid]; delete conns[slot];
  NET.players[slot] = null;
  if (NET.phase === 'countdown' || NET.phase === 'match') NET.send({ t: 'gone', ...rbGoneInfo(slot) });
  pushLobby();
}
function joinRoom() {
  if (NET.on || !needPeer()) return;
  removeOthers();
  const code = joinInput.value.trim().toUpperCase();
  if (code.length < 4) { netMsg('Type the room code first.'); return; }
  initAudio(); netMsg('Joining ' + code + ': reaching the matchmaking server…');
  peer = newPeer(null);
  const me = peer;
  let stage = 'server';
  // Give up after 20 s with the reason, instead of hanging on "Joining"
  const timer = setTimeout(() => {
    if (peer !== me || NET.on) return;
    const pc = conns.r && conns.r.peerConnection, ice = pc ? pc.iceConnectionState : 'none';
    fail(stage === 'server' ? "Couldn't reach the matchmaking server (check the internet connection, or a firewall / ad blocker blocking 0.peerjs.com)."
      : `Found the room but couldn't connect to the host (connection: ${ice}). One of your networks is blocking direct connections and the relay didn't get through: try again, or another network (e.g. a phone hotspot).`);
  }, 20000);
  peer.on('open', () => {
    stage = 'host'; netMsg('Joining ' + code + ': found the server, connecting to the host…');
    const r = peer.connect(ID(code), { label: 'r', reliable: true, serialization: 'binary' });
    const u = peer.connect(ID(code), { label: 'u', reliable: false, serialization: 'binary' });
    conns = { r, u };
    r.on('open', () => { clearTimeout(timer); Object.assign(NET, { on: true, host: false, me: -1, code, phase: 'lobby' }); NET.send({ t: 'pick', char: S.charId, skin: S.skin }); });
    for (const c of [r, u]) c.on('data', d => { if (d && typeof d === 'object') handle(d); });
    r.on('close', () => leave('You left the room, or the host closed it.'));
  });
  peer.on('error', e => {
    if (e.type === 'peer-unavailable') fail('No room with that code.');
    else if (!NET.on) fail('Could not connect (' + e.type + ').');
  });
}
function fail(t) { leave(t); }
function leave(t) {
  try { if (peer) peer.destroy(); } catch (e) {}
  peer = null; conns = {}; peerSlot = {};
  Object.assign(NET, { on: false, host: false, me: 0, phase: 'off' });
  endOnline(); setLocalSlot(0);
  restoreCam();
  fStat.hidden = false; dRoot.visible = true;
  S.playing = false; overlay.hidden = false; menuEl.hidden = false; lobbyEl.hidden = true;
  netMsg(t || '');
}

// ---------- Lobby ----------
function pushLobby() { if (NET.host) NET.send({ t: 'lobby', mode: NET.mode, players: NET.players.map(p => p && { char: p.char, skin: p.skin | 0, ready: p.ready, sk: p.sk }) }); }
// In the lobby a skin click goes to the host like a fighter pick (and is shown to everyone)
skinHooks.pick = n => { setCharacter(S.charId, n); if (NET.on && NET.phase === 'lobby') NET.send({ t: 'pick', char: S.charId, skin: n }); };
// The match type, picked by the host: 'platform' (3 stocks on the floating stage) or 'arena' (third person, first to 10 K.O.s)
NET.mode = 'platform';
const modeBtns = [...document.querySelectorAll('[data-mode]')];
for (const b of modeBtns) b.addEventListener('click', () => {
  if (!NET.on || !NET.host || NET.phase !== 'lobby' || NET.mode === b.dataset.mode) return;
  NET.mode = b.dataset.mode; for (const p of NET.players) if (p) p.ready = false;   // everyone confirms the new mode
  pushLobby();
});
function showLobby() { overlay.hidden = false; menuEl.hidden = true; lobbyEl.hidden = false; renderLobby(); }
function renderLobby() {
  codeEl.textContent = NET.code;
  slotsEl.textContent = '';
  for (let i = 0; i < 4; i++) {
    const p = NET.players[i], li = document.createElement('li');
    li.style.setProperty('--c', COLORS[i]);
    const name = document.createElement('b'); name.textContent = 'P' + (i + 1); li.append(name);
    const who = document.createElement('span');
    const skn = p && p.skin ? skinsOf(p.char)[p.skin] : null;
    who.textContent = p ? (CHARS[p.char] ? CHARS[p.char].name : '?') + (skn ? ` (${skn.name})` : '') + (i === NET.me ? ' (you)' : '') + (i === 0 ? ' · host' : '') : 'Open';
    if (!p) li.className = 'open';
    const st = document.createElement('i'); st.textContent = p ? (p.ready ? 'Ready' : 'Picking') : '';
    if (p && p.ready) st.className = 'ok';
    li.append(who, st); slotsEl.append(li);
  }
  const mine = NET.players[NET.me], n = NET.players.filter(Boolean).length;
  readyBtn.textContent = mine && mine.ready ? 'Not ready' : 'Ready';
  for (const b of modeBtns) { b.setAttribute('aria-pressed', String(b.dataset.mode === NET.mode)); b.disabled = !NET.host; }
  const what = NET.mode === 'arena' ? `Arena, third person: first to ${ARENA_KILLS} K.O.s in 8 minutes.` : NET.mode === '2d' ? '2D, side view: 3 stocks, 8 minutes.' : 'Platform: 3 stocks, 8 minutes.';
  lobbyMsgEl.textContent = (n < 2 ? 'Waiting for at least one more player. ' : 'The match starts when everyone is ready. ') + what + (NET.host ? '' : ' The host picks the mode.');
}
function maybeStart() {
  const ps = NET.players.filter(Boolean);
  if (NET.phase === 'lobby' && ps.length >= 2 && ps.every(p => p.ready)) {
    NET.send({ t: 'start', chars: NET.players.map(p => p && p.char), skins: NET.players.map(p => p && p.skin | 0), mode: NET.mode });
  }
}

// ---------- Messages ----------
function handle(m) {
  switch (m.t) {
    case 'welcome': NET.me = m.slot; renderLobby(); showLobby(); break;
    case 'full': leave('That room is full or already in a match.'); break;
    case 'lobby': NET.players = m.players; NET.mode = m.mode || 'platform'; if (NET.phase === 'lobby') renderLobby(); break;
    case 'pick': if (NET.host && NET.players[m.from] && CHARS[m.char]) { const p = NET.players[m.from]; p.char = m.char; p.skin = (m.skin | 0) < skinsOf(m.char).length ? m.skin | 0 : 0; pushLobby(); } break;
    case 'ready': if (NET.host && NET.players[m.from] && NET.phase === 'lobby') { NET.players[m.from].ready = !!m.v; pushLobby(); maybeStart(); } break;
    case 'in': rbOnInput(m); break;
    case 'hash': rbOnHash(m); break;
    case 'sync': rbOnSync(m); break;
    case 'gone': if (NET.phase === 'countdown') { const C = fighterBySlot(m.s); if (C && C !== LOCAL) removeFighter(C); } else rbGone(m); break;
    case 'start': startCountdown(m); break;
    case 'end': endMatch(m); break;
    case 'back': backToLobby(); break;
  }
}

// ---------- Match flow ----------
// The host sends 'start' with everyone's fighter. Each machine builds the same set of fighters in slot order, resets
// them, and on GO starts the rollback session (net/session.js). K.O.s, stocks and respawns happen inside the
// simulation; the host watches it and calls the result once it can no longer be rolled back.
const MATCH_FRAMES = MATCH_MS / 1000 * 60;
let endSeen = -1;
function startCountdown(m) {
  NET.phase = 'countdown'; NET.t0 = performance.now(); NET.winner = -1; endSeen = -1;
  const chars = m.chars || NET.players.map(p => p && p.char);
  removeOthers(); setLocalSlot(NET.me);
  const skins = m.skins || [];
  if (chars[NET.me] && (chars[NET.me] !== S.charId || (skins[NET.me] | 0) !== S.skin)) setCharacter(chars[NET.me], skins[NET.me] | 0);
  for (let s = 0; s < 4; s++) if (chars[s] && s !== NET.me) addTag(addFighter(s, chars[s], skins[s] | 0), 'P' + (s + 1));
  if (m.mode !== '2d') set2D(false); else { arenaExit(); set2D(true); }
  for (const C of FIGHTERS) withFighter(C, () => {
    resetFighter();
    if (S.d2) { const x = SPAWNS2[C.slot]; fighterSpawnAt(x, 0, Z2, x < 0 ? Math.PI / 2 : -Math.PI / 2); }
    else { const [x, z] = SPAWNS[C.slot]; fighterSpawnAt(x, 0, z, Math.atan2(-x, -z)); }
    fRoot.visible = true;
  });
  const [x, z] = SPAWNS[NET.me] || SPAWNS[0];
  S.camYaw = Math.atan2(-x, -z) - Math.PI;    // camera behind me, facing the middle
  if (m.mode === 'arena') arenaOnlineStart(); else if (m.mode !== '2d') arenaExit();
  setSeed(12345);
  S.lockOn = false; S.playing = false; overlay.hidden = true;
  dRoot.visible = false; dmgEl.hidden = true; DM.held = false; DM.pos.set(0, -100, 0); DM.prev.copy(DM.pos); DM.vel.set(0, 0, 0);
  fStat.hidden = true; timerEl.hidden = false; cardsEl.hidden = S.arena; timerEl.textContent = '8:00';   // arena: its own scoreboard
}
// Host: most stocks wins, then lowest damage (arena: most K.O.s, then fewest deaths)
function decide(why) {
  if (NET.phase !== 'match') return;
  let w = -1, best = -Infinity;
  for (const C of FIGHTERS) {
    if (C.ft.dead || !NET.players[C.slot]) continue;
    const score = S.arena ? (C.ft.kills || 0) * 1000 - (C.ft.deaths || 0) : C.ft.stocks * 1000 - C.ft.pct;
    if (score > best) { best = score; w = C.slot; }
  }
  NET.send({ t: 'end', w, why });
}
function endMatch(m) {
  if (NET.phase === 'end') return;
  rbStop();
  NET.phase = 'end'; NET.winner = m.w; NET.backAt = performance.now() + 11000; S.playing = false;
  timerEl.hidden = true;
  const p = NET.players[m.w], name = p && CHARS[p.char] ? CHARS[p.char].name : 'Nobody';
  banner(m.why, 1400); NET.winText = m.w >= 0 ? `P${m.w + 1} ${name} wins!` : 'No contest';
  camSave = camSave || { p: S.camPitch, d: S.camDist };
  S.camPitch = 0.16; S.camDist = 6; S.lockOn = false;
  // the winner walks to centre stage and plays the win animation, facing my camera; everyone else steps off
  for (const C of FIGHTERS) withFighter(C, () => {
    if (C.slot !== m.w) { FT.dead = true; return; }
    FT.dead = false; FT.inv = 0; FT.dying = 0; GRIP.P = null;
    if (S.arena) { arenaWinSpot(v1); fighterSpawnAt(v1.x, v1.y + 0.5, v1.z, S.camYaw); } else if (S.d2) fighterSpawnAt(0, 0, Z2, 0); else fighterSpawnAt(0, 0, 0, S.camYaw);
    setState('victory');
  });
}
function restoreCam() { if (camSave) { S.camPitch = camSave.p; S.camDist = camSave.d; camSave = null; } }
function backToLobby() {
  if (NET.phase !== 'end') return;
  NET.phase = 'lobby'; restoreCam();
  for (const p of NET.players) if (p) p.ready = false;
  endOnline(); showLobby();
}
// Back to just my own fighter, alive
function endOnline() {
  rbStop(); removeOthers(); arenaExit();
  FT.dead = false; FT.stocks = STOCKS; FT.inv = 0; fRoot.visible = true;
  bannerEl.hidden = true; cardsEl.hidden = true; timerEl.hidden = true;
}

// ---------- Every frame: countdown, timer, HUD ----------
// ---------- In-match menu (Esc, or the mouse let go): resume, end the match early (online: the host), leave ----------
const gmEl = $('gameMenu'), gmInfo = $('gmInfo'), gmEnd = $('gmEnd'), gmLeave = $('gmLeave');
const inGame = () => NET.on ? NET.phase === 'match' : S.playing;
function gameMenu(on) {
  if (on && (!inGame() || !overlay.hidden)) on = false;
  gmEl.hidden = !on;
  if (!on) return;
  if (NET.on) {
    gmEnd.hidden = false; gmEnd.disabled = !NET.host;
    gmInfo.textContent = NET.host ? 'The match keeps running. End it now and the current leader wins.' : 'The match keeps running. Only the host can end it early.';
    gmLeave.textContent = 'Leave room';
  } else { gmEnd.hidden = true; gmInfo.textContent = 'Paused.'; gmLeave.textContent = 'Quit to main menu'; }
  $('gmResume').focus();
}
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) gameMenu(false); else gameMenu(true); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !document.pointerLockElement && inGame()) gameMenu(gmEl.hidden); });
$('gmResume').addEventListener('click', () => {
  gameMenu(false);
  const c = $('game'); try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
});
gmEnd.addEventListener('click', () => { if (NET.on && NET.host && NET.phase === 'match') decide('Match ended'); gameMenu(false); });
gmLeave.addEventListener('click', () => { gameMenu(false); if (NET.on) leave(''); else location.reload(); });
export function tickOK() {
  if (!NET.on) return S.playing && gmEl.hidden;   // offline, the menu pauses
  return NET.phase === 'match' || NET.phase === 'end';
}
// One 60 Hz step online: the rollback session during the match; the victory pose afterwards (local only)
const STILL = { x: 0, z: 0, held: 0, press: 0, aim: NO_AIM, lock: 0 };
export function onlineTick() {
  if (NET.phase === 'end') { simTick(FIGHTERS.map(() => STILL)); return; }
  rbTick();
  if (!NET.host || NET.phase !== 'match') return;
  // the result stands once it's older than any rollback could reach
  const alive = FIGHTERS.filter(C => !C.ft.dead).length, won = S.arena && FIGHTERS.some(C => (C.ft.kills || 0) >= ARENA_KILLS);
  if (alive <= 1 || won) { if (endSeen < 0) endSeen = RB.frame; else if (RB.frame - endSeen > MAX_RB + DELAY + 2) decide('Game!'); }
  else endSeen = -1;
  if (RB.frame >= MATCH_FRAMES) decide('Time!');
}
export function camFocus() {
  if (!NET.on || NET.phase === 'lobby') return null;
  if (NET.phase === 'end') { const W = fighterBySlot(NET.winner); return W && W !== LOCAL ? W.rpos : null; }
  if (FT.dead) { const C = FIGHTERS.find(C => C !== LOCAL && !C.ft.dead); return C ? C.rpos : null; }
  return null;
}
export function onlineFrame() {
  if (!NET.on) return;
  const now = performance.now();
  if (now > bannerT) bannerEl.hidden = true;
  if (NET.phase === 'countdown') {
    const s = 3 - Math.floor((now - NET.t0) / 1000);
    // GO waits for every fighter's model and animations, however long they take: the hitboxes ride on the bones and
    // the clips drive movement, so a machine without them would simulate a different match (a desync). The other
    // machines don't run ahead meanwhile: the rollback session holds everyone until each one is sending inputs.
    const ids = FIGHTERS.map(C => C === ACTIVE ? S.charId : C.charId);
    const done = ids.filter((id, i) => FIGHTERS[i].glbs[id]?.ready || !CHARS[id].model).length, ready = done === ids.length;
    if (s > 0) banner(String(s));
    else if (!ready) banner(`Loading fighters… ${done} / ${ids.length}`);
    else {
      NET.phase = 'match'; S.playing = true; banner('GO!', 700);
      rbStart(FIGHTERS.map(C => C.slot));
    }
  }
  if (NET.phase === 'match') {
    if (RB.desync >= 0 && NET.desyncShown !== RB.desync) { NET.desyncShown = RB.desync; banner(`Drifted out of sync at frame ${RB.desync}: correcting from the host`, 3000); }   // the periodic state check disagreed (session.js corrects it)
    const sec = Math.ceil(Math.max(0, MATCH_FRAMES - RB.frame) / 60);
    timerEl.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    timerEl.classList.toggle('low', sec <= 30);
  }
  if (NET.phase === 'end') {
    if (now > bannerT - 0 && bannerEl.hidden) banner(NET.winText);
    if (NET.host && now > NET.backAt) NET.send({ t: 'back' });
  }
  if (now > cardsT && NET.phase !== 'lobby') { cardsT = now + 100; renderCards(); }
}
function renderCards() {
  cardsEl.textContent = '';
  for (let s = 0; s < 4; s++) {
    const p = NET.players[s], C = fighterBySlot(s); if (!p || !C) continue;
    const pct = C.ft.pct, sk = Math.max(0, C.ft.stocks);
    const d = document.createElement('div'); d.className = 'pcard' + (sk <= 0 ? ' out' : ''); d.style.setProperty('--c', COLORS[s]);
    const n = document.createElement('span'); n.textContent = `P${s + 1} ${CHARS[p.char] ? CHARS[p.char].name : ''}`;
    const b = document.createElement('b'); b.textContent = Math.round(pct) + '%';
    const k = document.createElement('i'); k.textContent = 'â—'.repeat(sk) + '○'.repeat(Math.max(0, STOCKS - sk));
    d.append(n, b, k); cardsEl.append(d);
  }
}

// ---------- Buttons ----------
$('createBtn').addEventListener('click', createRoom);
$('joinBtn').addEventListener('click', joinRoom);
joinInput.addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });
readyBtn.addEventListener('click', () => { const p = NET.players[NET.me]; if (p) NET.send({ t: 'ready', v: !p.ready }); });
$('leaveBtn').addEventListener('click', () => leave(''));
for (const b of document.querySelectorAll('[data-char]')) b.addEventListener('click', () => { if (NET.on && NET.phase === 'lobby') NET.send({ t: 'pick', char: b.dataset.char, skin: S.skin }); });
