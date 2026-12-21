// Online play: rooms by code over PeerJS (the host connects directly to up to 3 others), the lobby with
// character select and ready-up, 3-stock / 8-minute matches, hits and K.O.s between players, the victory screen.
// The host is the hub: every message goes through it, and it decides when a match starts and who won.
import { S } from '../state.js';
import { NET } from './net.js';
import { COLORS, TEAM_COLORS, TEAM_NAMES } from '../fighter/targets.js';
import { CTF, CTF_CAPS, CTF_MAPS } from '../arena/ctf.js';
import { AU, auBotGo, auBotLeave, auGone, auOnInput, auOnSnap, auStart, auStop, auSwap, auTick } from './authority.js';
import { RB, DELAY, MAX_RB, rbBotGo, rbFrame, rbGone, rbGoneInfo, rbOnHash, rbOnInput, rbOnSync, rbStart, rbStop, rbSwap, rbTick } from './session.js';
import { FT, setState } from '../fighter/state.js';
import { CHARS, CHAR_IDS, WIP_IDS, savedSkin, setCharacter, skinHooks, skinsOf } from '../fighter/registry.js';
import { botName } from '../arena/botnames.js';
import { addTag, fighterSpawnAt, simTick } from '../fighter/fighter.js';
import { cleanName, myName } from '../core/username.js';
import { ACTIVE, FIGHTERS, LOCAL, addFighter, fighterBySlot, removeFighter, removeOthers, resetFighter, setLocalSlot, withFighter } from '../fighter/context.js';
import { DM, dRoot, dmgEl } from '../fighter/dummy.js';
import { fRoot } from '../fighter/body.js';
import { GRIP } from '../fighter/grabs.js';
import { fanfare, initAudio, narrate, sfx, SOUNDS_COMMON, stageMusic } from '../core/audio.js';
import { countdownFrame, countdownHide, countdownShow } from '../countdown.js';
import { setSeed } from '../core/util.js';
import { NO_AIM, arenaHooks, lockPointer } from '../core/input.js';
import { SPAWNS } from '../world/stage.js';
import { SPAWNS2, Z2 } from '../world/stage2d.js';
import { set2D } from '../mode2d.js';
import { RELAY, RelayPeer } from './relay.js';
import { nsFrame, nsPing, nsPong, nsSim } from './netstats.js';
import { glyphs } from '../hud-glyphs.js';
import { H, DIFFS } from '../arena/horde.js';
import { ARENA_KILLS, TEAM_KILLS, teamScore, arenaExit, arenaOnlineStart, arenaReady, arenaWinSpot, botDormant, NETBOT, CPU_PICK } from '../arena/arena.js';
import { MAPS, TEST_MAPS } from '../arena/map.js';
import { keys } from '../core/input.js';
import { v1 } from '../core/util.js';
import { MODES, lobbyMapReset, lobbyMapShow, stageGrid } from '../menu.js';
import { achMatchEnd, achMatchStart, skinUnlocked } from '../achievements.js';
const mySkin = () => skinUnlocked(skinsOf(S.charId)[S.skin]) ? S.skin : savedSkin(S.charId);   // (a locked achievement skin's menu preview is never sent)

const STOCKS = 3, MATCH_MS = 8 * 60 * 1000;
const $ = id => document.getElementById(id);
const createBtnEl = $('createBtn');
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
const roomCap = () => NET.mode === 'arena' && NET.gm !== 'horde' ? 8 : 4;   // (Primid Horde: 4-player co-op)   // (arena was 32: capped at 8 until the networking is ready)
function route(m) {
  const un = m.t === 'in' || m.t === 'snap' || m.t === 'ai';
  if (m.to != null) { if (m.to === 0) handle(m); else sendTo(m.to, m, un); return; }
  if (un && NET.players.filter(p => p && !p.bot).length > 4) {
    if (inQ.length < 1024) inQ.push(m); handle(m);
    if (m.from === 0) {   // the host's own tick: flush
      for (const k in conns) { const s = +k; if (!s) continue; const a = inQ.filter(q => q.from !== s); if (a.length) sendTo(s, { t: 'ins', a, from: 0 }, true); }
      inQ = [];
    }
    return;
  }
  for (let s = 1; s < NET.players.length; s++) if (s !== m.from || m.t === 'chat') sendTo(s, m, un);   // (chat comes back to its sender too)
  handle(m);
}
NET.send = (m, unreliable) => {
  m.from = NET.me;
  if (NET.host) route(m);
  else { const c = unreliable && conns.u && conns.u.open ? conns.u : conns.r; if (c && c.open) c.send(m); }
};
// How a player's inputs travel, for the network readout: 'direct' (WebRTC) or 'relay' (serve.py, TCP)
NET.link = s => { if (!RELAY) return 'direct'; const c = NET.host ? conns[s] && conns[s].u : conns.u; return c && c.direct ? 'direct' : 'relay'; };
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
  hostOpen(code, false);
  peer.on('error', e => {
    if (e.type === 'unavailable-id' && !NET.on) { peer.destroy(); peer = null; createRoom(); }
    else if (!NET.on) fail('Could not create a room (' + e.type + ').');
  });
}
function hostOpen(code, queue) {
  peer.on('open', () => {
    Object.assign(NET, { on: true, host: true, me: 0, code, queue, phase: 'lobby', players: [{ char: S.charId, skin: S.skin, ready: false, name: myName() }, ...Array(7).fill(null)] });
    showLobby(); pushLobby();
  });
  peer.on('connection', hostConn);
}
function hostConn(c) {
  c.on('open', () => {
    let slot = peerSlot[c.peer];
    if (slot == null) {
      slot = NET.players.findIndex(p => !p);
      if ((slot < 0 || slot >= roomCap()) && NET.phase === 'lobby') { const b = NET.players.findLastIndex((p, i) => p && p.bot && i < roomCap()); if (b > 0) { NET.players[b] = null; slot = b; } }   // a full lobby: a bot makes room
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
  if (VOTE) { delete VOTE.votes[slot]; voteCheck(); }
  if (NET.phase === 'countdown' || NET.phase === 'match') NET.send({ t: 'gone', ...rbGoneInfo(slot) });
  pushLobby(); loadCheck();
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
    guestWire(code, () => clearTimeout(timer));
  });
  peer.on('error', e => {
    if (e.type === 'peer-unavailable') fail('No room with that code.');
    else if (!NET.on) fail('Could not connect (' + e.type + ').');
  });
}
// Connect to a room's host as a guest. onFull (Find match): the room was full or in a match, so move on.
function guestWire(code, onOpen, onFull) {
  const r = peer.connect(ID(code), { label: 'r', reliable: true, serialization: 'binary' });
  const u = peer.connect(ID(code), { label: 'u', reliable: false, serialization: 'binary' });
  conns = { r, u };
  r.on('open', () => { onOpen(); Object.assign(NET, { on: true, host: false, me: -1, code, phase: 'lobby' }); NET.send({ t: 'pick', char: S.charId, skin: mySkin(), name: myName() }); });
  for (const c of [r, u]) c.on('data', d => {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'full' && onFull) { conns = {}; Object.assign(NET, { on: false, phase: 'off' }); r.close(); u.close(); onFull(); return; }
    handle(d);
  });
  r.on('close', () => { if (conns.r === r) leave('You left the room, or the host closed it.'); });
}

// ---------- Find match: a queue with no server of its own ----------
// Queue rooms have fixed codes (QA01..QA20) on the same PeerJS broker as coded rooms. The player tries each in turn:
// a host in its lobby takes them in; a full room or one in a match answers 'full', so try the next; 'peer-unavailable'
// means nobody hosts that code, so they claim it and host it. If two claim one code at once, the loser
// (unavailable-id) scans again and joins the winner. A queue room starts by itself Q_WAIT after a second player joins.
const Q_ROOMS = 20, Q_WAIT = 20000, Q_STEP = 8000;
const qCode = n => 'QA' + String(n).padStart(2, '0');
let qGen = 0;
function findMatch() {
  if (createBtnEl.getAttribute('aria-disabled') === 'true') { netMsg('This mode is offline only.'); return; }
  if (NET.on || peer || !needPeer()) return;
  removeOthers(); initAudio();
  qScan(0);
}
function qScan(tries) {
  const gen = ++qGen;
  netMsg('Finding a match: reaching the matchmaking server…');
  peer = newPeer(null);
  const me = peer;
  let n = 0, timer = setTimeout(() => { if (qGen === gen && !NET.on) fail("Couldn't reach the matchmaking server (check the internet connection, or a firewall / ad blocker blocking 0.peerjs.com)."); }, 20000);
  const next = () => {
    clearTimeout(timer);
    if (qGen !== gen || peer !== me) return;
    if (++n > Q_ROOMS) { fail('Every matchmaking room is full right now. Try again in a minute.'); return; }
    netMsg(`Finding a match: checking room ${n} of ${Q_ROOMS}…`);
    timer = setTimeout(() => { if (qGen === gen && !NET.on) { const c = conns; conns = {}; try { c.r.close(); c.u.close(); } catch (e) {} next(); } }, Q_STEP);   // a host that never answers
    guestWire(qCode(n), () => clearTimeout(timer), next);
  };
  peer.on('open', next);
  peer.on('error', e => {
    if (qGen !== gen || NET.on) return;
    if (e.type === 'peer-unavailable') { clearTimeout(timer); me.destroy(); peer = null; conns = {}; qClaim(n, tries); }
    else fail('Could not find a match (' + e.type + ').');
  });
}
function qClaim(n, tries) {
  const gen = ++qGen, code = qCode(n);
  netMsg('Finding a match: no one waiting, opening room ' + code + '…');
  peer = newPeer(ID(code));
  hostOpen(code, true);
  peer.on('error', e => {
    if (qGen !== gen || NET.on) return;
    if (e.type === 'unavailable-id' && tries < 4) { peer.destroy(); peer = null; qScan(tries + 1); }   // someone claimed it first
    else fail('Could not find a match (' + e.type + ').');
  });
}
// Host of a queue room: start by itself Q_WAIT after there are two players (sooner if everyone readies up)
let qT = 0;
function qAuto() {
  const n = NET.players.filter(Boolean).length;
  if (!NET.host || !NET.queue || NET.phase !== 'lobby' || VOTE || n < 2) { clearTimeout(qT); qT = 0; NET.qAt = 0; return; }
  if (qT) return;
  NET.qAt = Date.now() + Q_WAIT;
  qT = setTimeout(() => {
    qT = 0; NET.qAt = 0;
    if (NET.phase !== 'lobby' || NET.players.filter(Boolean).length < 2) return;
    for (const p of NET.players) if (p) p.ready = true;
    maybeStart();
  }, Q_WAIT);
}
function fail(t) { leave(t); }
export function netKill(t) { if (NET.on || peer) leave(t); }   // (killswitch.js: out of any room or match)
function leave(t) {
  try { if (peer) peer.destroy(); } catch (e) {}
  peer = null; conns = {}; peerSlot = {}; qGen++; clearTimeout(qT); qT = 0; voteStop(); voteSeen(null); chatClose(); chatEl.hidden = true;
  if (NET.phase === 'countdown' || NET.phase === 'match' || NET.phase === 'end') narrate('choose your character');   // back to the main menu from a match
  countdownHide();
  Object.assign(NET, { on: false, host: false, queue: false, qAt: 0, me: 0, phase: 'off' });
  endOnline(); setLocalSlot(0);
  restoreCam();
  fStat.hidden = false; dRoot.visible = false;   // (back on the menu, which hides the dummy; Training's startMatch shows it again)
  S.playing = false; overlay.hidden = false; menuEl.hidden = false; lobbyEl.hidden = true;
  netMsg(t || '');
}

// ---------- Lobby ----------
function pushLobby() { if (!NET.host) return; fixTeams(); qAuto(); NET.send({ t: 'lobby', mode: NET.mode, map: NET.map, q: NET.qAt ? NET.qAt - Date.now() : 0, gm: NET.gm, hd: NET.hdiff || 'endless', qr: NET.queue ? 1 : 0, vote: voteInfo(), players: NET.players.map(p => p && { char: p.char, skin: p.skin | 0, ready: p.ready, sk: p.sk, name: p.name || '', bot: p.bot ? 1 : 0, team: p.team | 0 }) }); }
// In the lobby a skin click goes to the host like a fighter pick (and is shown to everyone)
skinHooks.pick = n => { setCharacter(S.charId, n); if (NET.on && NET.phase === 'lobby') NET.send({ t: 'pick', char: S.charId, skin: n }); };
// The match type, picked by the host: 'platform' (3 stocks on the floating stage) or 'arena' (third person, first to 10 K.O.s)
// and for arena, the map ('foundry' | 'mesa')
NET.mode = NET.mode || 'arena'; NET.map = NET.map || 'foundry';   // (Platform and 2D are phased out: rooms are Arena; the mode row is hidden)
const modeBtns = [...document.querySelectorAll('[data-mode]')], mapPickEl = $('mapPick');
for (const b of modeBtns) b.addEventListener('click', () => {
  if (!NET.on || !NET.host || NET.phase !== 'lobby' || NET.mode === b.dataset.mode) return;
  if (b.dataset.mode !== 'arena' && NET.players.some((p, i) => p && i >= 4)) { lobbyMsgEl.textContent = 'Only Arena fits more than 4 players. Players 5 and up need to leave first.'; return; }
  NET.mode = b.dataset.mode; for (const p of NET.players) if (p) p.ready = false;   // everyone confirms the new mode
  pushLobby();
});
// The map: the same icon grid as the main menu's stage select (menu.js stageGrid), test maps included
const mapBtns = stageGrid(mapPickEl, MODES.arena.maps, id => {
  if (!NET.on || !NET.host || NET.queue || NET.phase !== 'lobby' || NET.map === id || !mapOK(NET.gm, id)) return;
  NET.map = id; for (const p of NET.players) if (p) p.ready = false;
  pushLobby();
});
// The game mode (host; matchmaking rooms vote on it instead): Free for all or Teams. Switching to Teams deals out balanced random teams.
// Primid Horde's difficulty (the host's pick; horde.js DIFFS), under the game modes
const hdPickEl = document.createElement('div'); hdPickEl.className = 'pick hordediff'; hdPickEl.hidden = true;
for (const [id, D] of Object.entries(DIFFS)) {
  const b = document.createElement('button'); b.type = 'button'; b.dataset.diff = id; b.textContent = D.name + (D.cap ? ` (${D.cap})` : '');
  b.addEventListener('click', () => { if (!NET.on || !NET.host || NET.phase !== 'lobby') return; NET.hdiff = id; for (const p of NET.players) if (p && !p.bot) p.ready = false; pushLobby(); });
  hdPickEl.append(b);
}
$('gmPick').after(hdPickEl);
const gmPickEl = $('gmPick'), teamPickEl = $('teamPick'), teamRandBtn = $('teamRandBtn');
function gmButtons() {
  gmPickEl.textContent = '';
  for (const id in GAMEMODES) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.gm = id; b.textContent = GAMEMODES[id].name;
    b.addEventListener('click', () => {
      if (!NET.on || !NET.host || NET.queue || NET.phase !== 'lobby' || NET.gm === id) return;
      NET.gm = id; for (const p of NET.players) if (p && !p.bot) p.ready = false;
      if (GAMEMODES[id].teams) shuffleTeams();
      if (!mapOK(id, NET.map)) NET.map = GAMEMODES[id].maps[0];
      pushLobby();
    });
    gmPickEl.append(b);
  }
}
for (const b of teamPickEl.querySelectorAll('[data-team]')) b.addEventListener('click', () => { if (NET.on && NET.phase === 'lobby') NET.send({ t: 'team', v: +b.dataset.team }); });
teamRandBtn.addEventListener('click', () => { if (NET.on && NET.host && NET.phase === 'lobby') { shuffleTeams(); pushLobby(); } });
function showLobby() { lobbyMapReset(); overlay.hidden = false; menuEl.hidden = true; lobbyEl.hidden = false; renderLobby(); }
function renderLobby() {
  codeEl.textContent = NET.code;
  slotsEl.textContent = '';
  const cap = roomCap(), big = cap > 4;
  $('roomFriends').textContent = cap - 1;
  slotsEl.classList.toggle('many', big);
  for (let i = 0; i < cap; i++) {
    const p = NET.players[i];
    if (big && !p) continue;   // Arena: list who's in, then one line for the open seats
    const li = document.createElement('li'), tm = p && GAMEMODES[NET.gm] && GAMEMODES[NET.gm].teams;
    li.style.setProperty('--c', tm ? TEAM_COLORS[p.team | 0] : COLORS[i]);
    const name = document.createElement('b'); name.textContent = 'P' + (i + 1); li.append(name);
    const who = document.createElement('span');
    const skn = p && p.skin ? skinsOf(p.char)[p.skin] : null;
    who.textContent = p ? (p.name ? p.name + (p.bot ? ' (CPU)' : '') + ' · ' : '') + (CHARS[p.char] ? CHARS[p.char].name : '?') + (skn ? ` (${skn.name})` : '') + (i === NET.me ? ' (you)' : '') + (i === 0 ? ' · host' : '') : 'Open';
    if (!p) li.className = 'open';
    const st = document.createElement('i'); st.textContent = p ? (p.ready ? 'Ready' : 'Picking') : '';
    if (p && p.ready) st.className = 'ok';
    if (tm) {   // Teams: the player's team; the host clicks it to move them to the other team
      const tb = document.createElement('button'); tb.type = 'button'; tb.className = 'teamchip'; tb.textContent = TEAM_NAMES[p.team | 0]; tb.disabled = !NET.host;
      tb.title = NET.host ? 'Move to the other team' : ''; tb.addEventListener('click', () => NET.send({ t: 'team', s: i, v: 1 - (p.team | 0) }));
      li.append(tb);
    }
    li.append(who, st); slotsEl.append(li);
  }
  if (big) { const li = document.createElement('li'), open = cap - NET.players.filter(Boolean).length; li.className = 'open'; li.textContent = `${open} open seat${open === 1 ? '' : 's'} (up to ${cap} players)`; slotsEl.append(li); }
  const mine = NET.players[NET.me], n = NET.players.filter(Boolean).length;
  readyBtn.textContent = mine && mine.ready ? 'Not ready' : 'Ready';
  for (const b of modeBtns) { b.setAttribute('aria-pressed', String(b.dataset.mode === NET.mode)); b.disabled = !NET.host; }
  if (!gmPickEl.children.length) gmButtons();
  const teams = !!(GAMEMODES[NET.gm] || {}).teams;
  gmPickEl.hidden = NET.mode !== 'arena';
  for (const b of gmPickEl.children) { b.setAttribute('aria-pressed', String(b.dataset.gm === NET.gm)); b.disabled = !NET.host || NET.queue; }   // (matchmaking rooms vote on it)
  teamPickEl.hidden = !teams; teamRandBtn.hidden = !NET.host;
  for (const b of teamPickEl.querySelectorAll('[data-team]')) b.setAttribute('aria-pressed', String(!!mine && (mine.team | 0) === +b.dataset.team));
  for (const b of mapBtns) { b.setAttribute('aria-pressed', String(b.dataset.map === NET.map)); b.disabled = !NET.host || NET.queue || !mapOK(NET.gm, b.dataset.map); }   // (matchmaking rooms vote on the map; CTF: its maps only)
  mapPickEl.hidden = NET.mode !== 'arena';
  if (NET.mode === 'arena') lobbyMapShow(NET.map);   // the map still and description follow the room's map (everyone sees the host's pick)
  botAddBtn.hidden = !NET.host || NET.mode !== 'arena'; botClearBtn.hidden = !NET.host || NET.mode !== 'arena';
  hdPickEl.hidden = NET.gm !== 'horde'; for (const b of hdPickEl.children) { b.setAttribute('aria-pressed', String(b.dataset.diff === (NET.hdiff || 'endless'))); b.disabled = !NET.host; } botClearBtn.disabled = !NET.players.some(p => p && p.bot);
  const hp = NET.players.filter(Boolean), hd = DIFFS[NET.hdiff] || DIFFS.endless;
  const what = NET.mode === 'arena' && NET.gm === 'horde' ? `Primid Horde (${hd.name}${hd.cap ? `: survive ${hd.cap} rounds` : ': endless'}), co-op on ${(MAPS[NET.map] || {}).name || 'The Research Facility'}: hold out against the Primids together, round after round.${hp.length > 4 ? ' Up to 4 players: someone has to leave.' : ''}${NET.host ? ' Pick the difficulty below.' : ''}`
    : NET.mode === 'arena' && NET.gm === 'ctf' ? `Capture the Flag, Arena (${(MAPS[NET.map] || MAPS.foundry).name}): take the other team's flag from their fort to your own flag; the first team to ${CTF_CAPS} captures wins (8 minutes). Carriers are slower and can't use their secondary. Pick Red or Blue below.${teamsOneSided() ? ' Both teams need a player to start.' : ''}`
    : NET.mode === 'arena' && teams ? `Teams, Arena (${(MAPS[NET.map] || MAPS.foundry).name}): the first team to ${TEAM_KILLS} K.O.s wins (8 minutes). Pick Red or Blue below.${teamsOneSided() ? ' Both teams need a player to start.' : ''}`
    : NET.mode === 'arena' ? `Arena (${(MAPS[NET.map] || MAPS.foundry).name}), third person: first to ${ARENA_KILLS} K.O.s in 8 minutes.` : NET.mode === '2d' ? '2D, side view: 3 stocks, 8 minutes.' : 'Platform: 3 stocks, 8 minutes.';
  const qs = NET.qAt ? Math.max(1, Math.round((NET.qAt - Date.now()) / 1000)) : 0;
  lobbyMsgEl.textContent = SEEN ? 'Vote for the next ' + (SEEN.stage === 'gm' ? 'game mode' : 'map') + '. ' : '';
  lobbyMsgEl.textContent += (n < 2 ? 'Waiting for at least one more player. ' : qs ? `Matchmaking: the match starts in about ${qs} s, or when everyone is ready. ` : 'The match starts when everyone is ready. ') + what + (NET.host ? (NET.queue ? '' : ' Pick the map below.') : NET.queue ? '' : ' The host picks the map.');
}
function maybeStart() {
  const ps = NET.players.filter(Boolean);
  if (NET.phase === 'lobby' && !VOTE && ps.length >= 2 && ps.every(p => p.ready)) {
    if (NET.gm === 'horde' && ps.length > 4) return;   // (Primid Horde: a team of 4, CPU teammates included)
    if (teamsOneSided()) { if (!NET.queue) return; shuffleTeams(); }   // Teams: someone to fight (a matchmaking room deals the teams again)
    NET.send({ t: 'start', chars: NET.players.map(p => p && p.char), skins: NET.players.map(p => p && p.skin | 0), names: NET.players.map(p => p && p.name || ''), bots: NET.players.map(p => p && p.bot ? 1 : 0), gm: NET.gm, diff: NET.hdiff || 'endless', teams: teamsFor(), mode: NET.mode, map: NET.map, music: Math.random() });   // music: one roll for the stage's song, so all play the same
  }
}

// ---------- Messages ----------
function handle(m) {
  switch (m.t) {
    case 'welcome': NET.me = m.slot; renderLobby(); showLobby(); break;
    case 'full': leave('That room is full or already in a match.'); break;
    case 'lobby': if (!NET.host) { NET.qAt = m.q > 0 ? Date.now() + m.q : 0; NET.gm = m.gm || 'ffa'; NET.hdiff = m.hd || 'endless'; NET.queue = !!m.qr; } voteSeen(m.vote); NET.players = m.players; NET.mode = m.mode || 'arena'; NET.map = m.map || 'foundry'; if (NET.phase === 'lobby') renderLobby(); break;
    case 'pick': if (NET.host && NET.players[m.from] && CHARS[m.char]) { const p = NET.players[m.from]; p.char = m.char; p.skin = (m.skin | 0) < skinsOf(m.char).length ? m.skin | 0 : 0; if ('name' in m) p.name = cleanName(m.name); pushLobby(); } break;
    case 'team': if (NET.host && NET.phase === 'lobby' && (m.v === 0 || m.v === 1)) { const s = m.from === 0 && m.s != null ? m.s : m.from, p = NET.players[s]; if (p) { p.team = m.v; pushLobby(); } } break;   // (the host may move anyone; a player moves themself, no cap)
    case 'cast': if (NET.host && VOTE && NET.players[m.from] && m.i >= 0 && m.i < VOTE.opts.length) { VOTE.votes[m.from] = m.i | 0; voteCheck(); } break;
    case 'chat': chatShow(m); break;
    case 'ready': if (NET.host && NET.players[m.from] && NET.phase === 'lobby') { NET.players[m.from].ready = !!m.v; pushLobby(); maybeStart(); } break;
    case 'ping': nsPing(m); break;
    case 'pong': nsPong(m); break;
    case 'in': rbOnInput(m); break;
    case 'ins': for (const q of m.a) if (q && q.t !== 'ins') handle(q); break;   // a big room's batch: inputs, AI inputs and snapshots
    case 'hash': rbOnHash(m); break;
    case 'sync': rbOnSync(m); break;
    case 'ai': auOnInput(m); break;
    case 'snap': auOnSnap(m); break;
    case 'swap': if (AU.on) auSwap(m); else if (NET.mode === 'arena') rbSwap(m); break;
    case 'botAdd': if (m.from === 0) botAdd(m); break;
    case 'botReady': if (NET.host) { const p = pendBots.find(p => p.s === m.s); if (p) p.by.add(m.from); } break;
    case 'botLeave': if (m.from === 0) botLeave(m.s); break;
    case 'botGo': if (m.from === 0) { pendBots = pendBots.filter(p => p.s !== m.s); if (AU.on) auBotGo(m.s); else rbBotGo(m); } break;
    case 'gone': if (NET.phase === 'countdown') { const C = fighterBySlot(m.s); if (C && C !== LOCAL) removeFighter(C); } else if (AU.on) { if (NET.host) auGone(m.s); } else rbGone(m); break;
    case 'start': startCountdown(m); break;
    case 'loaded': if (NET.host && NET.phase === 'countdown') { loadedBy.add(m.from); loadCheck(); } break;
    case 'ldn': if (NET.phase === 'countdown') { NET.ld = { n: m.n, of: m.of }; if (m.go) NET.ldGo = true; } break;
    case 'end': endMatch(m); break;
    case 'back': backToLobby(); break;
  }
}

// ---------- Post-match vote (Halo-style) ----------
// After every match the lobby votes on the next game mode, then the next map, each from up to 3 random picks (the
// test maps never). The host runs it: it rolls the options, counts 'cast' messages, and closes a stage when its time
// runs out or everyone has voted (most votes wins, ties and no votes are a random pick). The state rides in the
// 'lobby' message (voteInfo), so a player who joins mid-vote sees it. A game mode stage with a single option is skipped.
// Teams modes (teams: true) get random teams at the start of every round ('start' carries NET.teams: a team per slot).
const HORDE_MAPS = ['research', 'fortress'];   // (Primid Horde's maps: they have M.horde)
export const GAMEMODES = { ffa: { name: 'Free for all', text: `First to ${ARENA_KILLS} K.O.s` }, teams: { name: 'Teams', text: `First team to ${TEAM_KILLS} K.O.s`, teams: true },
  ctf: { name: 'Capture the Flag', text: `First team to ${CTF_CAPS} captures`, teams: true, maps: CTF_MAPS },
  horde: { name: 'Primid Horde', text: 'Co-op survival, 2-4 players', coop: true, maps: HORDE_MAPS } };   // (coop: not in matchmaking votes)   // maps: the only maps it's played on
const mapOK = (gm, id) => { const ms = (GAMEMODES[gm] || {}).maps; return ms ? ms.includes(id) : !HORDE_MAPS.includes(id); };   // (the horde's maps: the horde only)
NET.gm = NET.gm || 'ffa';
const VOTE_MS = 12000;
let VOTE = null, voteT = 0, SEEN = null, myVote = -1, voteTick = 0;
const pick3 = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, 3); };
function voteStart() { voteStage(pick3(Object.keys(GAMEMODES).filter(k => !GAMEMODES[k].coop)).length > 1 ? 'gm' : 'map'); }
function voteStage(stage) {
  const opts = stage === 'gm' ? pick3(Object.keys(GAMEMODES).filter(k => !GAMEMODES[k].coop)) : pick3(Object.keys(MAPS).filter(id => !TEST_MAPS.has(id) && mapOK(NET.gm, id)));
  VOTE = { stage, opts, votes: {}, end: Date.now() + VOTE_MS };
  clearTimeout(voteT); voteT = setTimeout(voteClose, VOTE_MS);
  pushLobby();
}
function voteCheck() {
  if (!VOTE) return;
  const ps = NET.players.map((p, i) => p ? i : -1).filter(i => i >= 0);
  if (ps.length && ps.every(i => i in VOTE.votes)) voteClose(); else pushLobby();
}
function voteClose() {
  if (!VOTE) return;
  clearTimeout(voteT); voteT = 0;
  const n = VOTE.opts.map((_, i) => Object.values(VOTE.votes).filter(v => v === i).length), top = Math.max(...n);
  const best = VOTE.opts.filter((_, i) => n[i] === top), won = best[Math.floor(Math.random() * best.length)];
  const stage = VOTE.stage; VOTE = null;
  if (stage === 'gm') { NET.gm = won; if (GAMEMODES[won].teams) shuffleTeams(); voteStage('map'); return; }
  NET.map = won; pushLobby(); maybeStart();
  chatLocal(`Next: ${GAMEMODES[NET.gm].name} on ${MAPS[won].name}.`);
}
function voteStop() { clearTimeout(voteT); voteT = 0; VOTE = null; }
function voteInfo() {
  if (!VOTE) return null;
  return { stage: VOTE.stage, opts: VOTE.opts, n: VOTE.opts.map((_, i) => Object.values(VOTE.votes).filter(v => v === i).length), left: VOTE.end - Date.now() };
}
// Everyone (the host too, through its own 'lobby' message): show the vote
function voteSeen(v) {
  if (!v) { SEEN = null; myVote = -1; votePanel.hidden = true; clearInterval(voteTick); voteTick = 0; return; }
  if (!SEEN || SEEN.stage !== v.stage || SEEN.opts.join() !== v.opts.join()) myVote = -1;
  SEEN = v; SEEN.end = Date.now() + v.left;
  votePanel.hidden = false;
  voteOpts.textContent = '';
  v.opts.forEach((id, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(i === myVote));
    if (v.stage === 'map') { const img = document.createElement('img'); img.src = 'previews/maps/' + id + '.jpg'; img.alt = ''; b.append(img); }
    const t = document.createElement('span'); t.textContent = v.stage === 'gm' ? GAMEMODES[id].name : MAPS[id].name;
    const c = document.createElement('b'); c.textContent = v.n[i] ? v.n[i] + (v.n[i] === 1 ? ' vote' : ' votes') : '';
    b.append(t, c);
    b.addEventListener('click', () => { myVote = i; NET.send({ t: 'cast', i }); for (const o of voteOpts.children) o.setAttribute('aria-pressed', String(o === b)); });
    voteOpts.append(b);
  });
  const tick = () => { if (SEEN) voteTitle.textContent = `Vote: next ${SEEN.stage === 'gm' ? 'game mode' : 'map'} (${Math.max(0, Math.ceil((SEEN.end - Date.now()) / 1000))} s)`; };
  tick(); if (!voteTick) voteTick = setInterval(tick, 250);
}
const votePanel = $('votePanel'), voteOpts = $('voteOpts'), voteTitle = $('voteTitle');
// Teams (host): every lobby entry has p.team (0 Red, 1 Blue). A newcomer (a player or a bot) goes to the smaller team;
// switching to Teams, the host's Random teams button and a matchmaking vote for Teams deal balanced random teams.
// Players move themselves with Join Red / Join Blue ('team'), with no cap; the host can move anyone. 'start' carries
// them as NET.teams (a team per slot, -1 for empty): fixed for the match, so the simulation agrees everywhere.
const teamCount = t => NET.players.filter(p => p && p.team === t).length;
function fixTeams() { for (const p of NET.players) if (p && p.team !== 0 && p.team !== 1) p.team = teamCount(1) < teamCount(0) ? 1 : 0; }
function shuffleTeams() {
  const ps = NET.players.filter(Boolean);
  for (let i = ps.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ps[i], ps[j]] = [ps[j], ps[i]]; }
  const r = Math.random() < 0.5 ? 1 : 0; ps.forEach((p, k) => { p.team = (k + r) % 2; });   // (an odd player out lands on either side)
}
function teamsOneSided() { if (!(GAMEMODES[NET.gm] || {}).teams) return false; fixTeams(); return !teamCount(0) || !teamCount(1); }
function teamsFor() {
  if (!(GAMEMODES[NET.gm] || {}).teams) return null;
  fixTeams(); return NET.players.map(p => p ? p.team : -1);
}

// ---------- Text chat ----------
// In the lobby: its own box. In a match: Y opens the box to type (Enter sends, Esc cancels); a new message pops the
// window up for CHAT_SHOW ms. Messages go through the host like everything else: { t: 'chat', s }.
const CHAT_MAX = 120, CHAT_SHOW = 7000;
const chatEl = $('chat'), chatLog = $('chatLog'), chatIn = $('chatIn'), lChatLog = $('lobbyChatLog'), lChatIn = $('lobbyChatIn');
let chatT = 0, lastChat = {};
function chatLine(name, color, text) {
  for (const log of [chatLog, lChatLog]) {
    const d = document.createElement('div');
    if (name) { const b = document.createElement('b'); b.textContent = name + ': '; b.style.color = color; d.append(b); } else d.className = 'sys';
    d.append(text); log.append(d);
    while (log.children.length > 60) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  }
  if (NET.phase !== 'lobby' && NET.phase !== 'off') { chatEl.hidden = false; chatEl.classList.add('pop'); clearTimeout(chatT); if (chatIn.hidden) chatT = setTimeout(chatFade, CHAT_SHOW); }
}
function chatShow(m) {
  const s = String(m.s || '').slice(0, CHAT_MAX).trim(); if (!s) return;
  if (NET.host) { const now = Date.now(); if (now - (lastChat[m.from] || 0) < 300) return; lastChat[m.from] = now; }   // (flood guard)
  if (m.sys && m.from === 0) { chatLine('', '', s); return; }
  const p = NET.players[m.from];
  chatLine((p && p.name) || 'P' + (m.from + 1), COLORS[m.from], s);
}
function chatLocal(t) { NET.send({ t: 'chat', sys: 1, s: t }); }   // (host: a system line, in yellow)
function chatSend(inp) { const s = inp.value.trim().slice(0, CHAT_MAX); inp.value = ''; if (s && NET.on) NET.send({ t: 'chat', s }); }
function chatFade() { if (chatIn.hidden) chatEl.classList.remove('pop'); }
function chatOpen() { keys.clear(); chatEl.hidden = false; chatEl.classList.add('pop'); chatIn.hidden = false; clearTimeout(chatT); chatIn.focus(); }
function chatClose() { chatIn.value = ''; chatIn.hidden = true; chatIn.blur(); clearTimeout(chatT); chatT = setTimeout(chatFade, CHAT_SHOW); }
addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'y' || e.repeat || !NET.on || NET.phase === 'lobby' || !overlay.hidden) return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  e.preventDefault(); chatOpen();
});
chatIn.addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Enter') { chatSend(chatIn); chatClose(); }
  else if (e.key === 'Escape') chatClose();
});
chatIn.addEventListener('blur', () => { if (!chatIn.hidden) chatClose(); });
lChatIn.addEventListener('keydown', e => { if (e.key === 'Enter') chatSend(lChatIn); });

// ---------- Match flow ----------
// The host sends 'start' with everyone's fighter. Each machine builds the same set of fighters in slot order, resets
// them, and on GO starts the rollback session (net/session.js). K.O.s, stocks and respawns happen inside the
// simulation; the host watches it and calls the result once it can no longer be rolled back.
const MATCH_FRAMES = MATCH_MS / 1000 * 60;
let endSeen = -1;
// Before the countdown: the host counts the players whose machines have loaded everything, tells everyone the count,
// and says go once all of them have (a player who leaves meanwhile stops being waited for)
let loadedBy = new Set();
const humans = () => NET.players.map((p, i) => p && !p.bot ? i : -1).filter(i => i >= 0);
function loadCheck() {
  if (!NET.host || NET.phase !== 'countdown') return;
  const hs = humans(), n = hs.filter(i => loadedBy.has(i)).length;
  NET.send({ t: 'ldn', n, of: hs.length, go: n >= hs.length ? 1 : 0 });
}
function startCountdown(m) {
  NET.phase = 'countdown'; NET.t0 = performance.now(); NET.gm = m.gm || 'ffa'; NET.hdiff = m.diff || 'endless'; NET.teams = m.teams || null; voteSeen(null); NET.cd = 0; NET.winner = -1; endSeen = -1;
  NET.ldSent = false; NET.ldGo = false; NET.ld = { n: 0, of: humans().length }; loadedBy = new Set();
  const chars = m.chars || NET.players.map(p => p && p.char);
  removeOthers(); setLocalSlot(NET.me); pendBots = [];
  NET.botSlots = (m.bots || []).map((b, s) => b ? s : -1).filter(s => s >= 0);
  const skins = m.skins || [];
  if (chars[NET.me] && (chars[NET.me] !== S.charId || (skins[NET.me] | 0) !== S.skin)) setCharacter(chars[NET.me], skins[NET.me] | 0);
  for (let s = 0; s < chars.length; s++) if (chars[s] && s !== NET.me) addTag(addFighter(s, chars[s], skins[s] | 0), (cleanName((m.names || [])[s]) || 'P' + (s + 1)) + ((m.bots || [])[s] ? ' (CPU)' : ''));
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
  achMatchStart(m.mode === 'arena' && m.gm !== 'horde');   // (achievements.js: whether this match counts)
  setSeed(12345);
  S.lockOn = false; S.playing = false; overlay.hidden = true;
  dRoot.visible = false; dmgEl.hidden = true; DM.held = false; DM.pos.set(0, -100, 0); DM.prev.copy(DM.pos); DM.vel.set(0, 0, 0);
  fStat.hidden = true; timerEl.hidden = false; cardsEl.hidden = S.arena; glyphs(timerEl, '8:00', 'tim');   // arena: its own scoreboard
}
// Host: most stocks wins, then lowest damage (arena: most K.O.s, then fewest deaths)
function decide(why) {
  if (NET.phase !== 'match') return;
  if (NET.gm === 'horde') { NET.send({ t: 'end', w: -1, why, horde: { won: H.phase === 'won' ? 1 : 0, round: H.round, diff: H.diff, coins: H.coins, kills: H.kills } }); return; }
  if (NET.teams && S.arena) {   // Teams: the team with more K.O.s (a tie at time is no contest); its top scorer takes the win spot
    const r = CTF.on ? CTF.caps[0] : teamScore(0), b = CTF.on ? CTF.caps[1] : teamScore(1), team = r > b ? 0 : b > r ? 1 : -1;   // (CTF: captures)
    let w = -1, best = -Infinity;
    for (const C of FIGHTERS) if (team >= 0 && NET.teams[C.slot] === team && NET.players[C.slot]) { const sc = (C.ft.kills || 0) * 1000 - (C.ft.deaths || 0); if (sc > best) { best = sc; w = C.slot; } }
    NET.send({ t: 'end', w, team, sc: [r, b], why }); return;   // (sc: the host's final score, for everyone's result)
  }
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
  rbStop(); auStop();
  NET.phase = 'end'; NET.winner = m.w; NET.backAt = performance.now() + 11000; S.playing = false; stageMusic(null);   // the song stops for the result, as in Melee
  achMatchEnd(m, FIGHTERS.filter(C => NET.players[C.slot]).map(C => ({ slot: C.slot, kills: C.ft.kills || 0, deaths: C.ft.deaths || 0 })));   // (achievements.js: a win)
  timerEl.hidden = true;
  const p = NET.players[m.w], name = p && CHARS[p.char] ? CHARS[p.char].name : 'Nobody';
  banner(m.why, 1400); NET.winText = m.horde ? (m.horde.won ? `Victory! ${m.horde.round} rounds survived (${(DIFFS[m.horde.diff] || DIFFS.endless).name})` : `Game over: ${Math.max(0, m.horde.round - 1)} rounds survived`) : m.team === 0 || m.team === 1 ? `${TEAM_NAMES[m.team]} Team wins! (${(m.sc || [])[m.team] | 0} - ${(m.sc || [])[1 - m.team] | 0})` : m.w >= 0 ? (p && p.name ? `${p.name} (${name}) wins!` : `P${m.w + 1} ${name} wins!`) : 'No contest';
  // "This game's winner is... <name>!", then the winner's fanfare
  const WC = p && CHARS[p.char];
  if (WC && !m.horde) setTimeout(() => narrate('this games winner is', () => narrate(m.team === 0 || m.team === 1 ? (m.team ? 'blue team' : 'red team') : WC.announce, () => fanfare(WC.victory))), 1200);
  camSave = camSave || { p: S.camPitch, d: S.camDist };
  // Teams: the whole winning team lines up, its top scorer (m.w, whose fanfare plays) in the middle, the rest out to
  // either side by score; the camera backs off to fit them
  const team = m.horde ? FIGHTERS.filter(C => NET.players[C.slot] && !NET.players[C.slot].kind).sort((a, b) => ((m.horde.kills || {})[b.slot] || 0) - ((m.horde.kills || {})[a.slot] || 0) || a.slot - b.slot)   // (the horde: everyone lines up, most K.O.s in the middle)
    : (m.team === 0 || m.team === 1) && NET.teams ? FIGHTERS.filter(C => NET.teams[C.slot] === m.team && NET.players[C.slot])
    .sort((a, b) => (a.slot === m.w ? -1 : b.slot === m.w ? 1 : 0) || (b.ft.kills || 0) - (a.ft.kills || 0) || a.slot - b.slot) : [];
  const row = new Map(team.map((C, i) => [C.slot, (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 1.7]));   // (metres right of the middle)
  S.camPitch = 0.16; S.camDist = Math.min(15, 6 + Math.max(0, team.length - 1) * 1.4); S.lockOn = false;
  // the winner (Teams: the winning team) walks to centre stage and plays the win animation, facing my camera; everyone else steps off
  const rx = Math.cos(S.camYaw), rz = -Math.sin(S.camYaw);   // the camera's right, along the ground
  for (const C of FIGHTERS) withFighter(C, () => {
    if (C.slot !== m.w && !row.has(C.slot)) { FT.dead = true; return; }
    FT.dead = false; FT.inv = 0; FT.dying = 0; GRIP.P = null;
    const o = row.get(C.slot) || 0;
    if (S.arena) { arenaWinSpot(v1); fighterSpawnAt(v1.x + rx * o, v1.y + 0.5, v1.z + rz * o, S.camYaw); } else if (S.d2) fighterSpawnAt(0, 0, Z2, 0); else fighterSpawnAt(0, 0, 0, S.camYaw);
    setState('victory');
  });
}
function restoreCam() { if (camSave) { S.camPitch = camSave.p; S.camDist = camSave.d; camSave = null; } }
function backToLobby() {
  if (NET.phase !== 'end') return;
  NET.phase = 'lobby'; restoreCam();
  NET.players.forEach((p, i) => { if (p && p.kind) NET.players[i] = null; });   // (the horde's own CPUs end with the match)
  for (const p of NET.players) if (p && !p.bot) p.ready = false;   // (bots are always ready)
  pendBots = []; endOnline(); showLobby();
  if (NET.host && NET.queue) voteStart(); else pushLobby();   // (the vote is for matchmaking rooms: in a room-code room the host picks the map)
}
// Back to just my own fighter, alive
function endOnline() {
  rbStop(); auStop(); removeOthers(); arenaExit();
  FT.dead = false; FT.stocks = STOCKS; FT.inv = 0; fRoot.visible = true;
  bannerEl.hidden = true; cardsEl.hidden = true; timerEl.hidden = true;
}

// ---------- Bots (Arena) ----------
// The host adds them in the lobby (Add bot / Remove bots) or during a match (B). The host's machine runs their AI and sends
// their inputs like a player's (net/session.js). Mid-match: 'botAdd' builds the bot everywhere, out of play; each machine
// says 'botReady' once it has the model; then the host sends 'botGo' with the frame it comes into play on (10 s at most).
let pendBots = [];   // { s, id, at, sent, by: slots that have it loaded (host) }
const botAddBtn = $('botAddBtn'), botClearBtn = $('botClearBtn');
const seatFree = s => !NET.players[s] && !fighterBySlot(s) && !pendBots.some(p => p.s === s);
const freeSeat = () => { for (let s = 1; s < roomCap(); s++) if (seatFree(s)) return s; return -1; };
function newBotEntry(pick) {   // pick: as the pause menu's CPU picker is set (arena.js CPU_PICK; random where it says Random)
  const ids = CHAR_IDS.filter(c => !WIP_IDS.has(c)), id = pick && ids.includes(CPU_PICK.id) ? CPU_PICK.id : ids[(Math.random() * ids.length) | 0], sk = skinsOf(id);
  const skin = pick && CPU_PICK.id === id && CPU_PICK.skin != null && CPU_PICK.skin < sk.length ? CPU_PICK.skin : (Math.random() * Math.max(1, sk.length)) | 0;
  return { char: id, skin, ready: true, name: botName(NET.players.filter(Boolean).map(p => p.name), id, (sk[skin] || {}).name), bot: true, dummy: !!(pick && CPU_PICK.dummy) };
}
botAddBtn.addEventListener('click', () => {
  if (!NET.on || !NET.host || NET.phase !== 'lobby') return;
  const s = freeSeat(); if (s < 0) { lobbyMsgEl.textContent = 'The room is full.'; return; }
  NET.players[s] = newBotEntry(); pushLobby();
});
botClearBtn.addEventListener('click', () => {
  if (!NET.on || !NET.host || NET.phase !== 'lobby') return;
  NET.players.forEach((p, i) => { if (p && p.bot) NET.players[i] = null; }); pushLobby();
});
arenaHooks.netBot = () => {
  if (!NET.on || !NET.host || NET.phase !== 'match' || !S.arena) return;
  const s = freeSeat(); if (s < 0) { banner('The room is full', 1500); return; }
  const b = newBotEntry(true);
  const team = NET.teams ? (NET.teams.filter(t => t === 1).length < NET.teams.filter(t => t === 0).length ? 1 : 0) : -1;   // (Teams: the smaller team)
  NET.send({ t: 'botAdd', s, char: b.char, skin: b.skin, name: b.name, team, dummy: b.dummy ? 1 : 0 });
  chatLocal(b.name + ' (CPU) is joining');
};
function botAdd(m) {
  if (NET.phase !== 'match' || fighterBySlot(m.s) || !CHARS[m.char]) return;
  NET.players[m.s] = { char: m.char, skin: m.skin | 0, ready: true, name: cleanName(m.name), bot: true, team: m.team >= 0 ? m.team : undefined, kind: m.kind || undefined, dummy: m.dummy ? 1 : undefined };
  if (NET.teams && (m.team === 0 || m.team === 1)) NET.teams[m.s] = m.team;   // (before its tag and its first frame)
  const C = addFighter(m.s, m.char, m.skin | 0); C.netKind = m.kind || null; C.dummy = !!m.dummy; C.cpuSkin = m.skin | 0; C.botName = cleanName(m.name); botDormant(C);
  if (m.kind !== 'boss') addTag(C, cleanName(m.name) + (m.dummy ? ' (Dummy)' : ' (CPU)'));   // (Giga Bowser: no tag, his bar is the HUD's)
  if (m.kind && NETBOT.added) NETBOT.added(C, m);   // (the horde's own CPUs: horde.js marks them)
  pendBots.push({ s: m.s, id: m.char, at: performance.now(), sent: false, by: new Set() });
}
// A CPU the game itself brings in mid-match (Primid Horde: the Assist Trophy's helper, phase 2's Giga Bowser; the host
// asks, through horde.js): a seat past the players' (4-7; else any free one), the same handshake as a bot, and 'botLeave'
// when it goes, which frees the seat for the next one
NETBOT.join = (char, skin, name, kind) => {
  if (!NET.on || !NET.host || NET.phase !== 'match') return -1;
  let s = -1; for (let k = roomCap(); k < 8 && s < 0; k++) if (seatFree(k)) s = k;
  if (s < 0) s = freeSeat(); if (s < 0) return -1;
  NET.send({ t: 'botAdd', s, char, skin: skin | 0, name, team: -1, kind }); return s;
};
NETBOT.leave = s => { if (NET.on && NET.host) NET.send({ t: 'botLeave', s }); };   // (also the CPU picker's Remove: any bot)
// the pause menu's CPU picker online (host, mid-match; arena/cpupick.js): the room's bots, and whether there's a seat for one more
NETBOT.cpus = () => NET.players.map((p, s) => p && p.bot && !p.kind ? { slot: s, id: p.char, skin: p.skin | 0, name: p.name, dummy: !!p.dummy } : null).filter(Boolean);
NETBOT.room = () => freeSeat() >= 0;
function botLeave(s) {
  const C = fighterBySlot(s); if (!C || C === LOCAL || !(NET.players[s] && NET.players[s].bot)) return;
  if (NETBOT.left) NETBOT.left(C);
  pendBots = pendBots.filter(p => p.s !== s); NET.players[s] = null; auBotLeave(s); removeFighter(C);
}
function botsFrame(now) {
  for (const p of pendBots) if (!p.sent) {
    const C = fighterBySlot(p.s);
    if (C && (C.glbs[p.id]?.ready || !CHARS[p.id].model)) { p.sent = true; NET.send({ t: 'botReady', s: p.s }); }
  }
  if (NET.host) for (const p of pendBots) if (!p.go) {
    const need = NET.players.map((q, i) => q && !q.bot ? i : -1).filter(i => i >= 0);
    if (need.every(i => p.by.has(i)) || now - p.at > 10000) { p.go = true; NET.send({ t: 'botGo', s: p.s, f: rbFrame() + DELAY + 10 }); }
  }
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
  if (arenaHooks.cpuMenu) arenaHooks.cpuMenu();   // (training: the CPU picker, arena/cpupick.js)
  sfx(SOUNDS_COMMON.mPause, 0.55, 1, null, false);
  $('gmResume').focus();
}
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) gameMenu(false); else gameMenu(true); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !document.pointerLockElement && inGame()) gameMenu(gmEl.hidden); });
$('gmResume').addEventListener('click', () => {
  gameMenu(false);
  lockPointer($('game'));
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
  const t0 = performance.now(); if (AU.on) auTick(); else rbTick(); nsSim(performance.now() - t0);
  if (!NET.host || NET.phase !== 'match') return;
  // the result stands once it's older than any rollback could reach (Arena: the host's match is the real one, so at once)
  if (NET.gm === 'horde') {   // Primid Horde: no clock, no last one standing; it ends when everyone's down (or the cap's survived)
    if (H.on && (H.phase === 'over' || H.phase === 'won')) { if (endSeen < 0) endSeen = matchFrame(); else if (matchFrame() - endSeen > 150) decide(H.phase === 'won' ? 'Victory!' : 'Game over'); }
    return;
  }
  const alive = FIGHTERS.filter(C => !C.ft.dead).length, won = S.arena && (CTF.on ? CTF.caps[0] >= CTF_CAPS || CTF.caps[1] >= CTF_CAPS : NET.teams ? teamScore(0) >= TEAM_KILLS || teamScore(1) >= TEAM_KILLS : FIGHTERS.some(C => (C.ft.kills || 0) >= ARENA_KILLS)), fr = matchFrame();
  if (alive <= 1 || won) { if (endSeen < 0) endSeen = fr; else if (fr - endSeen > (AU.on ? 6 : MAX_RB + DELAY + 2)) decide('Game!'); }
  else endSeen = -1;
  if (fr >= MATCH_FRAMES) decide('Time!');
}
const matchFrame = () => AU.on ? AU.frame : RB.frame;
export function camFocus() {
  if (!NET.on || NET.phase === 'lobby') return null;
  if (NET.phase === 'end') { const W = fighterBySlot(NET.winner); return W && W !== LOCAL ? W.rpos : null; }
  if (FT.dead) { const C = FIGHTERS.find(C => C !== LOCAL && !C.ft.dead); return C ? C.rpos : null; }
  return null;
}
export function onlineFrame() {
  if (!NET.on) return;
  const now = performance.now();
  nsFrame(now);
  countdownFrame(now);
  if (now > bannerT) bannerEl.hidden = true;
  if (NET.phase === 'countdown') {
    // GO waits for every fighter's model and animations, however long they take: the hitboxes ride on the bones and
    // the clips drive movement, so a machine without them would simulate a different match (a desync). The other
    // machines don't run ahead meanwhile: the rollback session holds everyone until each one is sending inputs.
    const ids = FIGHTERS.map(C => C === ACTIVE ? S.charId : C.charId);
    const done = ids.filter((id, i) => FIGHTERS[i].glbs[id]?.ready || !CHARS[id].model).length, ready = done === ids.length;
    // Each machine tells the host once its fighters and map have loaded; the countdown waits for every player's machine.
    // Once everyone has: "Ready" (the narrator says it) over a counter from 2.99, then "Go!" right as it hits zero
    if (ready && arenaReady() && !NET.ldSent) { NET.ldSent = true; NET.send({ t: 'loaded' }); }
    if (!NET.ldGo) banner(`Waiting for players to download assets (${NET.ld.n}/${NET.ld.of})`);
    else {
      if (!NET.cd) { NET.cd = now; bannerEl.hidden = true; narrate('ready'); }
      const left = 3 - (now - NET.cd) / 1000;
      if (left > 0) countdownShow(left);   // (Melee's Ready counter: the time left)
      else {
        NET.phase = 'match'; S.playing = true; countdownShow(0); narrate('go');
        if (NET.mode === 'arena') auStart(NET.botSlots || []); else rbStart(FIGHTERS.map(C => C.slot), NET.botSlots || []);   // Arena: host-authoritative (authority.js)
      }
    }
  }
  if (NET.phase === 'match') botsFrame(now);
  if (NET.phase === 'match') {
    if (RB.desync >= 0 && NET.desyncShown !== RB.desync) { NET.desyncShown = RB.desync; banner(`Drifted out of sync at frame ${RB.desync}: correcting from the host`, 3000); }   // the periodic state check disagreed (session.js corrects it)
    const sec = Math.ceil(Math.max(0, MATCH_FRAMES - matchFrame()) / 60);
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
    const p = NET.players[s], C = fighterBySlot(s); if (!p || !C || p.kind) continue;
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
$('findBtn').addEventListener('click', findMatch);
joinInput.addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });
readyBtn.addEventListener('click', () => { const p = NET.players[NET.me]; if (p) NET.send({ t: 'ready', v: !p.ready }); });
$('leaveBtn').addEventListener('click', () => leave(''));
for (const b of document.querySelectorAll('[data-char]')) b.addEventListener('click', () => { if (NET.on && NET.phase === 'lobby') NET.send({ t: 'pick', char: b.dataset.char, skin: mySkin() }); });
