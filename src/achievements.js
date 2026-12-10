// Achievements (the goals are data: achievements-data.js). Progress is per fighter, saved in localStorage 'achievements':
// { [id]: { win: n, dom: n, own: n } }. Only online Arena matches with another human count, and only K.O.s and
// dominations on humans. The host's K.O. step (arena.js die) calls achKO; online it also sends the K.O. to the clients
// (ty 'k' in the host's fx list, net/authority.js playFx), so a client counts its own K.O.s from the host's word, never
// from its own predicted ones. The match's start and end come from net/online.js.
import { ACH_GENERIC, ACH_OWN, ACH_SKINS } from './achievements-data.js';
import { NET } from './net/net.js';
import { CHARS } from './fighter/registry.js';
import { SOUNDS_COMMON, sfxCue } from './core/audio.js';

const KEY = 'achievements';
let P = {};
try { P = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { P = {}; }
let stamp = 0;   // (counts changes: the menu's fighter display redraws on a new one)
export const achStamp = () => stamp;
const save = () => { stamp++; try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} };
const rec = id => P[id] || (P[id] = {});

// A fighter's three achievements: { id, name, text, goal, n, done }
export function achList(id) {
  const r = rec(id), own = ACH_OWN[id];
  const L = ACH_GENERIC.map(a => ({ id: a.id, name: a.name, text: a.text, goal: a.goal, n: Math.min(a.goal, r[a.id] | 0) }));
  if (own) L.push({ id: 'own', name: own.name, text: own.text, goal: own.goal || 1, n: Math.min(own.goal || 1, r.own | 0) });
  for (const a of L) a.done = a.n >= a.goal;
  return L;
}
export const achAllDone = id => achList(id).every(a => a.done);
// An achievement skin can be picked: its fighter's achievements are all done
export const skinUnlocked = s => !s || !s.ach || achAllDone(s.ach);

function bump(id, k, by = 1, goal = 1) {
  const r = rec(id), was = (r[k] | 0) >= goal;
  r[k] = (r[k] | 0) + by; save();
  if (!was && r[k] >= goal) unlocked(id, k);
}
function unlocked(id, k) {
  const a = k === 'own' ? ACH_OWN[id] : ACH_GENERIC.find(g => g.id === k), C = CHARS[id];
  toast('Achievement unlocked', `${a.name} · ${C ? C.name : id}`);
  if (achAllDone(id) && ACH_SKINS[id]) setTimeout(() => toast('Skin unlocked', `${ACH_SKINS[id].name} · ${C ? C.name : id}`), 2600);
}

// ---------- the match ----------
let M = null;   // this match's tally, or null when it doesn't count
const human = s => { const p = NET.players && NET.players[s]; return !!p && !p.bot; };
const humans = () => (NET.players || []).filter(p => p && !p.bot).length;
export function achMatchStart(arena) {
  M = NET.on && arena && humans() >= 2 ? { kills: 0, gun: 0, other: 0, by: {}, id: (NET.players[NET.me] || {}).char } : null;
}
// ev: { k (killer's slot), v (victim's slot), how, dom (1: k now dominates v) }; every machine gets every K.O.
export function achKO(ev) {
  if (!M || ev.k !== NET.me || ev.v === NET.me || !human(ev.v)) return;
  const id = M.id, own = ACH_OWN[id], how = ev.how || '';
  M.kills++; if (how === 'gun') M.gun++; else M.other++;
  M.by[how] = (M.by[how] || 0) + 1;
  if (ev.dom === 1) bump(id, 'dom');
  if (own && own.kill && own.kill(how)) bump(id, 'own', 1, own.goal || 1);
  if (own && own.match && !M.ownDone && own.match(M)) { M.ownDone = true; bump(id, 'own'); }
}
// m: online.js's 'end' message ({ w: the winner's slot, why }); scores: [{ slot, kills, deaths }]
export function achMatchEnd(m, scores) {
  if (!M) return;
  const id = M.id, own = ACH_OWN[id], me = scores.find(s => s.slot === NET.me), sc = s => s.kills * 1000 - s.deaths;
  if ((m.why === 'Game!' || m.why === 'Time!') && m.w === NET.me && me && scores.every(s => sc(me) >= sc(s))) bump(id, 'win', 1, 3);
  if (own && own.end && own.end(M)) bump(id, 'own');
  M = null;
}

// ---------- the unlock notification ----------
const box = document.createElement('div'); box.className = 'ach-toasts'; box.setAttribute('aria-live', 'polite'); document.body.append(box);
export function toast(title, text) {
  const t = document.createElement('div'); t.className = 'ach-toast';
  t.innerHTML = '<b></b><span></span>'; t.firstChild.textContent = title; t.lastChild.textContent = text;
  box.append(t); sfxCue(SOUNDS_COMMON.aDominate, 0.7);
  setTimeout(() => t.classList.add('out'), 4200); setTimeout(() => t.remove(), 4800);
}

// ---------- Options > Achievements… ----------
const el = document.createElement('div'); el.className = 'ctrlm achm'; el.hidden = true;
el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Achievements');
el.innerHTML = `<div class="ctrlm-win"><h2 class="mm-tab">Achievements</h2>
  <p class="ctrlm-note">They count in online Arena matches with another human player, and only K.O.s on humans.</p>
  <div class="ctrlm-list" id="achList"></div>
  <div class="ctrlm-foot"><span></span><button type="button" id="achDone">Done</button></div></div>`;
document.body.append(el);
const list = el.querySelector('#achList');
el.querySelector('#achDone').addEventListener('click', () => openAch(false));
el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); openAch(false); } });
const shown = id => { const b = document.querySelector(`.mm-chars [data-char="${id}"]`); return !!b && !b.hidden; };   // (fighters on the select screen)
function draw() {
  list.textContent = '';
  for (const id of Object.keys(CHARS).filter(shown)) {
    const L = achList(id), done = L.filter(a => a.done).length, sk = ACH_SKINS[id];
    const card = document.createElement('div'); card.className = 'ach-card' + (done === L.length ? ' all' : '');
    const h = document.createElement('h3'); h.textContent = `${CHARS[id].name}  ${done} / ${L.length}`; card.append(h);
    for (const a of L) {
      const r = document.createElement('div'); r.className = 'ach-row' + (a.done ? ' done' : '');
      r.innerHTML = '<i></i><span><b></b><small></small></span><em></em>';
      r.querySelector('i').textContent = a.done ? '★' : '☆'; r.querySelector('b').textContent = a.name; r.querySelector('small').textContent = a.text;
      r.querySelector('em').textContent = a.goal > 1 ? `${a.n} / ${a.goal}` : a.done ? 'Done' : '';
      card.append(r);
    }
    if (sk) { const s = document.createElement('p'); s.className = 'ach-skin'; s.textContent = (done === L.length ? 'Skin unlocked: ' : 'Unlocks the skin: ') + sk.name; card.append(s); }
    list.append(card);
  }
}
export function openAch(on = true) {
  el.hidden = !on;
  if (on) { if (document.pointerLockElement) document.exitPointerLock(); draw(); el.querySelector('#achDone').focus(); }
  else if (achHooks.closed) achHooks.closed();
}
export const achOpen = () => !el.hidden;
export const achHooks = { closed: null };   // (menu.js: redraw the skin picker, since a skin may have unlocked)
// Testing from the console: achDebug('dk', 'own') marks one done; achDebug('dk', null) clears the fighter
export const achTally = () => M;   // (this match's tally, or null)
export function achDebug(id, k) { if (k == null) delete P[id]; else rec(id)[k] = 99; save(); }
