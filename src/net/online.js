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
import { fanfare, initAudio, narrate, sfx, SOUNDS_COMMON, stageMusic } from '../core/audio.js';
import { countdownFrame, countdownHide, countdownShow } from '../countdown.js';
import { setSeed } from '../core/util.js';
import { NO_AIM, arenaHooks } from '../core/input.js';
import { SPAWNS } from '../world/stage.js';
import { SPAWNS2, Z2 } from '../world/stage2d.js';
import { set2D } from '../mode2d.js';
import { RELAY, RelayPeer } from './relay.js';
import { glyphs } from '../hud-glyphs.js';
import { ARENA_KILLS, arenaExit, arenaOnlineStart, arenaReady, arenaWinSpot } from '../arena/arena.js';
import { MAPS } from '../arena/map.js';
import { v1 } from '../core/util.js';

const STOCKS = 3, MATCH_MS = 8 * 60 * 1000;
const $ = id => document.getElementById(id);
const overlay = $('overlay'), menuEl = $('menu'), lobbyEl = $('lobby'), netMsgEl = $('netMsg'), lobbyMsgEl = $('lobbyMsg');
const codeEl = $('roomCode'), slotsEl = $('slots'), readyBtn = $('readyBtn'), joinInput = $('joinCode');
const timerEl = $('timer'), cardsEl = $('cards'), bannerEl = $('banner'), fStat = $('fStat');

let peer = null, conns = {}, peerSlot = {}, bannerT = 0, camSave = null, cardsT = 0;
const ID = code => 'pfgt-' + code.toLowerCase();
const netMsg = t => { netMsgEl.textContent = t; };
const CALLS = { 'Game!': 'game', 'Time!': 'time' };   // Melee's own match calls (IfAll ScInfCnt, textures/hud/call-*.png)
function banner(t, ms) {
  bannerEl.classList.toggle('call', !!CALLS[t]);
  if (CALLS[t]) { const im = new Image(); im.src = 'textures/hud/call-' + CALLS[t] + '.png'; im.alt = t; bannerEl.replaceChildren(im); } else bannerEl.textContent = t;
  bannerEl.hidden = false; bannerT = ms ? performance.now() + ms : Infinity;
}

// ---------- Connections ----------
function sendTo(slot, m, unreliable) {
  const c = conns[slot]; if (!c) return;
  const ch = unreliable && c.u && c.u.open ? c.u : c.r;
  if (ch && ch.open) ch.send(m);
}
// Host: deliver to one slot (m.to) or to everyone but the sender; the host's own copy is handled locally
// Big rooms (over 4 players): inputs are gathered and sent on once per host tick, one packet per player, instead of
// forwarding every packet to everyone (32 players would be ~60,000 sends a second through the host)
let inQ = [];
const roomCap = () => NET.mode === 'arena' ? 32 : 4;
function route(m) {
  const un = m.t === 'in';
  if (m.to != null) { if (m.to === 0) handle(m); else sendTo(m.to, m, un); return; }
  if (un && NET.players.filter(Boolean).length > 4) {
    if (inQ.length < 1024) inQ.push(m); handle(m);
    if (m.from === 0) {   // the host's own tick: flush
      for (const k in conns) { const s = +k; if (!s) continue; const a = inQ.filter(q => q.from !== s); if (a.length) sendTo(s, { t: 'ins', a, from: 0 }, true); }
      inQ = [];
    }
    return;
  }
  for (let s = 1; s < NET.players.length; s++) if (s !== m.from) sendTo(s, m, un);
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
  if (createBtnEl.getAttribute('aria-disabled') === 'true') { netMsg('This mode is offline only.'); return; }
  if (NET.on || !needPeer()) return;
  removeOthers();
  initAudio(); netMsg('Creating a room…');
  const code = mkCode();
  peer = newPeer(ID(code));
  peer.on('open', () => {
    Object.assign(NET, { on: true, host: true, me: 0, code, phase: 'lobby', players: [{ char: S.charId, skin: S.skin, ready: false }, ...Array(31).fill(null)] });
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
      if (slot < 0 || slot >= roomCap() || NET.phase !== 'lobby') { c.send({ t: 'full' }); setTimeout(() => c.close(), 400); return; }
      NET.players[slot] = { char: 'falcon', ready: false }; peerSlot[c.peer] = slot;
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
  if (NET.phase === 'countdown' || NET.phase === 'match' || NET.phase === 'end') narrate('choose your character');   // back to the main menu from a match
  countdownHide();
  Object.assign(NET, { on: false, host: false, me: 0, phase: 'off' });
  endOnline(); setLocalSlot(0);
  restoreCam();
  fStat.hidden = false; dRoot.visible = false;   // (back on the menu, which hides the dummy; Training's startMatch shows it again)
  S.playing = false; overlay.hidden = false; menuEl.hidden = false; lobbyEl.hidden = true;
  netMsg(t || '');
}

// ---------- Lobby ----------
function pushLobby() { if (NET.host) NET.send({ t: 'lobby', mode: NET.mode, map: NET.map, players: NET.players.map(p => p && { char: p.char, skin: p.skin | 0, ready: p.ready, sk: p.sk }) }); }
// In the lobby a skin click goes to the host like a fighter pick (and is shown to everyone)
skinHooks.pick = n => { setCharacter(S.charId, n); if (NET.on && NET.phase === 'lobby') NET.send({ t: 'pick', char: S.charId, skin: n }); };
// The match type, picked by the host: 'platform' (3 stocks on the floating stage) or 'arena' (third person, first to 10 K.O.s)
// and for arena, the map ('foundry' | 'mesa')
NET.mode = NET.mode || 'arena'; NET.map = NET.map || 'foundry';   // (Platform and 2D are phased out: rooms are Arena; the mode row is hidden)
const modeBtns = [...document.querySelectorAll('[data-mode]')], mapBtns = [...document.querySelectorAll('[data-map]')], mapPickEl = $('mapPick');
for (const b of modeBtns) b.addEventListener('click', () => {
  if (!NET.on || !NET.host || NET.phase !== 'lobby' || NET.mode === b.dataset.mode) return;
  if (b.dataset.mode !== 'arena' && NET.players.some((p, i) => p && i >= 4)) { lobbyMsgEl.textContent = 'Only Arena fits more than 4 players. Players 5 and up need to leave first.'; return; }
  NET.mode = b.dataset.mode; for (const p of NET.players) if (p) p.ready = false;   // everyone confirms the new mode
  pushLobby();
});
for (const b of mapBtns) b.addEventListener('click', () => {
  if (!NET.on || !NET.host || NET.phase !== 'lobby' || NET.map === b.dataset.map) return;
  NET.map = b.dataset.map; for (const p of NET.players) if (p) p.ready = false;
  pushLobby();
});
function showLobby() { overlay.hidden = false; menuEl.hidden = true; lobbyEl.hidden = false; renderLobby(); }
function renderLobby() {
  codeEl.textContent = NET.code;
  slotsEl.textContent = '';
  const cap = roomCap(), big = cap > 4;
  $('roomFriends').textContent = cap - 1;
  slotsEl.classList.toggle('many', big);
  for (let i = 0; i < cap; i++) {
    const p = NET.players[i];
    if (big && !p) continue;   // Arena: list who's in, then one line for the open seats
    const li = document.createElement('li');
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
  if (big) { const li = document.createElement('li'), open = cap - NET.players.filter(Boolean).length; li.className = 'open'; li.textContent = `${open} open seat${open === 1 ? '' : 's'} (up to ${cap} players)`; slotsEl.append(li); }
  const mine = NET.players[NET.me], n = NET.players.filter(Boolean).length;
  readyBtn.textContent = mine && mine.ready ? 'Not ready' : 'Ready';
  for (const b of modeBtns) { b.setAttribute('aria-pressed', String(b.dataset.mode === NET.mode)); b.disabled = !NET.host; }
  for (const b of mapBtns) { b.setAttribute('aria-pressed', String(b.dataset.map === NET.map)); b.disabled = !NET.host; }
  mapPickEl.hidden = NET.mode !== 'arena';
  const what = NET.mode === 'arena' ? `Arena (${(MAPS[NET.map] || MAPS.foundry).name}), third person: first to ${ARENA_KILLS} K.O.s in 8 minutes.` : NET.mode === '2d' ? '2D, side view: 3 stocks, 8 minutes.' : 'Platform: 3 stocks, 8 minutes.';
  lobbyMsgEl.textContent = (n < 2 ? 'Waiting for at least one more player. ' : 'The match starts when everyone is ready. ') + what + (NET.host ? '' : ' The host picks the mode.');
}
function maybeStart() {
  const ps = NET.players.filter(Boolean);
  if (NET.phase === 'lobby' && ps.length >= 2 && ps.every(p => p.ready)) {
    NET.send({ t: 'start', chars: NET.players.map(p => p && p.char), skins: NET.players.map(p => p && p.skin | 0), mode: NET.mode, map: NET.map, music: Math.random() });   // music: one roll for the stage's song, so all play the same
  }
}

// ---------- Messages ----------
function handle(m) {
  switch (m.t) {
    case 'welcome': NET.me = m.slot; renderLobby(); showLobby(); break;
    case 'full': leave('That room is full or already in a match.'); break;
    case 'lobby': NET.players = m.players; NET.mode = m.mode || 'arena'; NET.map = m.map || 'foundry'; if (NET.phase === 'lobby') renderLobby(); break;
    case 'pick': if (NET.host && NET.players[m.from] && CHARS[m.char]) { const p = NET.players[m.from]; p.char = m.char; p.skin = (m.skin | 0) < skinsOf(m.char).length ? m.skin | 0 : 0; pushLobby(); } break;
    case 'ready': if (NET.host && NET.players[m.from] && NET.phase === 'lobby') { NET.players[m.from].ready = !!m.v; pushLobby(); maybeStart(); } break;
    case 'in': rbOnInput(m); break;
    case 'ins': for (const q of m.a) rbOnInput(q); break;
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
  NET.phase = 'countdown'; NET.t0 = performance.now(); NET.cd = 0; NET.winner = -1; endSeen = -1;
  const chars = m.chars || NET.players.map(p => p && p.char);
  removeOthers(); setLocalSlot(NET.me);
  const skins = m.skins || [];
  if (chars[NET.me] && (chars[NET.me] !== S.charId || (skins[NET.me] | 0) !== S.skin)) setCharacter(chars[NET.me], skins[NET.me] | 0);
  for (let s = 0; s < chars.length; s++) if (chars[s] && s !== NET.me) addTag(addFighter(s, chars[s], skins[s] | 0), 'P' + (s + 1));
  if (m.mode !== '2d') set2D(false); else { arenaExit(); set2D(true); }
  for (const C of FIGHTERS) withFighter(C, () => {
    resetFighter();
    if (S.d2) { const x = SPAWNS2[C.slot % SPAWNS2.length]; fighterSpawnAt(x, 0, Z2, x < 0 ? Math.PI / 2 : -Math.PI / 2); }
    else { const [x, z] = SPAWNS[C.slot % SPAWNS.length]; fighterSpawnAt(x, 0, z, Math.atan2(-x, -z)); }
    fRoot.visible = true;
  });
  const [x, z] = SPAWNS[NET.me % SPAWNS.length];
  S.camYaw = Math.atan2(-x, -z) - Math.PI;    // camera behind me, facing the middle
  if (m.mode === 'arena') arenaOnlineStart(m.map, m.music); else if (m.mode !== '2d') arenaExit();
  setSeed(12345);
  S.lockOn = false; S.playing = false; overlay.hidden = true;
  dRoot.visible = false; dmgEl.hidden = true; DM.held = false; DM.pos.set(0, -100, 0); DM.prev.copy(DM.pos); DM.vel.set(0, 0, 0);
  fStat.hidden = true; timerEl.hidden = false; cardsEl.hidden = S.arena; glyphs(timerEl, '8:00', 'tim');   // arena: its own scoreboard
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
  NET.phase = 'end'; NET.winner = m.w; NET.backAt = performance.now() + 11000; S.playing = false; stageMusic(null);   // the song stops for the result, as in Melee
  timerEl.hidden = true;
  const p = NET.players[m.w], name = p && CHARS[p.char] ? CHARS[p.char].name : 'Nobody';
  banner(m.why, 1400); NET.winText = m.w >= 0 ? `P${m.w + 1} ${name} wins!` : 'No contest';
  // "This game's winner is... <name>!", then the winner's fanfare
  const WC = p && CHARS[p.char];
  if (WC) setTimeout(() => narrate('this games winner is', () => narrate(WC.announce, () => fanfare(WC.victory))), 1200);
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
const createBtnEl = $('createBtn');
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
  if (arenaHooks.cpuMenu) arenaHooks.cpuMenu();   // (training: the CPU picker, arena/cpupick.js)
  sfx(SOUNDS_COMMON.mPause, 0.55, 1, null, false);
  $('gmResume').focus();
}
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) gameMenu(false); else gameMenu(true); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !document.pointerLockElement && inGame()) gameMenu(gmEl.hidden); });
$('gmResume').addEventListener('click', () => {
  gameMenu(false);
  const c = $('game'); try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
});
gmEnd.addEventListener('click', () => { if (NET.on && NET.host && NET.phase === 'match') decide('Match ended'); gameMenu(false); });
gmLeave.addEventListener('click', () => { gameMenu(false); if (NET.on) leave(''); else { try { sessionStorage.setItem('toMenu', '1'); } catch (e) {} location.reload(); } });   // (the menu then says "Choose your character")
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
  countdownFrame(now);
  if (now > bannerT) bannerEl.hidden = true;
  if (NET.phase === 'countdown') {
    // GO waits for every fighter's model and animations, however long they take: the hitboxes ride on the bones and
    // the clips drive movement, so a machine without them would simulate a different match (a desync). The other
    // machines don't run ahead meanwhile: the rollback session holds everyone until each one is sending inputs.
    const ids = FIGHTERS.map(C => C === ACTIVE ? S.charId : C.charId);
    const done = ids.filter((id, i) => FIGHTERS[i].glbs[id]?.ready || !CHARS[id].model).length, ready = done === ids.length;
    // Once everything has loaded: "Ready" (the narrator says it) over a counter from 2.99, then "Go!" right as it hits zero
    if (!ready) banner(`Loading fighters… ${done} / ${ids.length}`);
    else if (!arenaReady()) banner('Loading the map…');
    else {
      if (!NET.cd) { NET.cd = now; bannerEl.hidden = true; narrate('ready'); }
      const left = 3 - (now - NET.cd) / 1000;
      if (left > 0) countdownShow(left);   // (Melee's Ready counter: the time left)
      else {
        NET.phase = 'match'; S.playing = true; countdownShow(0); narrate('go');
        rbStart(FIGHTERS.map(C => C.slot));
      }
    }
  }
  if (NET.phase === 'match') {
    if (RB.desync >= 0 && NET.desyncShown !== RB.desync) { NET.desyncShown = RB.desync; banner(`Drifted out of sync at frame ${RB.desync}: correcting from the host`, 3000); }   // the periodic state check disagreed (session.js corrects it)
    const sec = Math.ceil(Math.max(0, MATCH_FRAMES - RB.frame) / 60);
    glyphs(timerEl, Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), 'tim'); timerEl.setAttribute('aria-label', timerEl.dataset.g);   // (Melee's timer digits)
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
  for (let s = 0; s < NET.players.length; s++) {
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
