// Arena controls: one master scheme for every fighter, and per-fighter schemes whose binds take priority over it.
// Each action has two slots (a key, as KeyboardEvent.key lowercased, or mouse0 / mouse1 / mouse2; '' = none). A fighter's
// scheme stores only what it overrides: an action's pair, and / or the aimed-aerials switch. Saved in localStorage
// 'controls' ({ master: { binds, aim }, chars: { id: { binds, aim } } }). input.js reads the bound fighter's (S.charId).
import { S } from '../state.js';

// [action, label, group, default slots]. The actions are input.js ACTS (presses and holds), plus a few that only act
// here: up / down / left / right (the stick), board / keys / swap / bot / reset / hitbox / mute (the screen and Training)
export const BIND_ACTS = [
  ['up', 'Move forward', 'Movement', ['w', 'arrowup']], ['down', 'Move back', 'Movement', ['s', 'arrowdown']],
  ['left', 'Move left', 'Movement', ['a', 'arrowleft']], ['right', 'Move right', 'Movement', ['d', 'arrowright']],
  ['jump', 'Jump', 'Movement', [' ']], ['crouch', 'Fast fall / crouch', 'Movement', ['c']], ['dodge', 'Dodge', 'Movement', ['shift']],
  ['hopMode', 'Short / full hops (air)', 'Movement', ['z']],
  ['atk', 'Attack / fire / parry', 'Combat', ['mouse0']], ['block', 'Alt fire / shield', 'Combat', ['mouse2']], ['smash', 'Smash / aerial', 'Combat', ['q']],
  ['utilt', 'Up tilt', 'Combat', ['f']], ['grab', 'Grab (also Shield + Attack)', 'Combat', ['']], ['airF', 'Forward air', 'Combat', ['q']], ['airU', 'Up air', 'Combat', ['f']], ['airD', 'Down air', 'Combat', ['mouse2']],
  ['ab1', 'Neutral special', 'Abilities', ['e']], ['ab2', 'Side special', 'Abilities', ['r']], ['ab3', 'Up special', 'Abilities', ['x']], ['ab4', 'Down special', 'Abilities', ['v']],
  ['wpn0', 'Melee', 'Weapons', ['1']], ['wpn1', 'Secondary', 'Weapons', ['2']], ['wpn2', 'Pickup', 'Weapons', ['3']], ['reload', 'Reload', 'Weapons', ['t']],
  ['use', 'Use (vehicles; horde: buy, rebuild, revive)', 'Weapons', ['g']],
  ['board', 'Scoreboard (hold)', 'Other', ['tab']], ['keys', 'Show controls', 'Other', ['o']], ['swap', 'Switch fighter', 'Other', ['k']],
  ['bot', 'Bots', 'Other', ['b']], ['reset', 'Respawn', 'Other', ['enter']], ['hitbox', 'Hitboxes', 'Other', ['h']], ['mute', 'Mute', 'Other', ['m']],
];
const DEF = {}; for (const [a, , , d] of BIND_ACTS) DEF[a] = [d[0] || '', d[1] || ''];

const C = (() => { try { return JSON.parse(localStorage.getItem('controls')) || {}; } catch (e) { return {}; } })();
C.master = C.master || { binds: {} }; C.chars = C.chars || {};
if (!localStorage.getItem('controls')) {   // the earlier aerial-only settings (airCtrl) carry over into the master scheme
  try {
    const o = JSON.parse(localStorage.getItem('airCtrl'));
    if (o) { if (o.aim === false) C.master.aim = false; for (const [n, a] of [['fair', 'airF'], ['uair', 'airU'], ['dair', 'airD']]) if (o.bind && o.bind[n]) C.master.binds[a] = [o.bind[n], '']; }
  } catch (e) {}
}
let ver = 0;
const save = () => { ver++; localStorage.setItem('controls', JSON.stringify(C)); };
if ((C.v || 0) < 2) {   // v2 defaults (aimed aerials off; fair Q, uair F, dair right click) replace earlier master settings
  delete C.master.aim; for (const a of ['airF', 'airU', 'airD']) delete C.master.binds[a]; C.v = 2; save();
}

// The slots of an action in a scope ('master' or a fighter id), and whether that scope sets them itself
export function slotsOf(scope, a) {
  const ch = scope !== 'master' && C.chars[scope], own = ch && ch.binds && ch.binds[a];
  return { slots: own || C.master.binds[a] || DEF[a], own: scope === 'master' ? !!C.master.binds[a] : !!own };
}
export function aimOf(scope) {
  const ch = scope !== 'master' && C.chars[scope];
  const m = C.master.aim === true;   // default off
  return { on: ch && ch.aim != null ? ch.aim : m, own: scope === 'master' ? C.master.aim != null : !!(ch && ch.aim != null) };
}
const box = scope => scope === 'master' ? C.master : (C.chars[scope] = C.chars[scope] || { binds: {} });
export function setSlot(scope, a, i, key) {
  const b = box(scope); b.binds = b.binds || {};
  const s = slotsOf(scope, a).slots.slice(); s[i] = key; b.binds[a] = s; save();
}
export function clearAct(scope, a) { const b = box(scope); if (b.binds) delete b.binds[a]; save(); }   // back to master (or, for master, the default)
export function setAim(scope, on) { box(scope).aim = on; save(); }   // null: back to master / the default
export function clearScope(scope) { if (scope === 'master') C.master = { binds: {} }; else delete C.chars[scope]; save(); }
export const overrides = id => { const c = C.chars[id]; return c ? Object.keys(c.binds || {}).length + (c.aim != null ? 1 : 0) : 0; };

// The live scheme of the bound fighter, rebuilt when it or the settings change: action -> keys, key -> actions
let cache = null;
function cur() {
  const id = S.charId || 'master';
  if (cache && cache.id === id && cache.ver === ver) return cache;
  const of = {}, by = new Map();
  for (const [a] of BIND_ACTS) {
    of[a] = slotsOf(id, a).slots.filter(Boolean);
    for (const k of of[a]) { if (!by.has(k)) by.set(k, []); by.get(k).push(a); }
  }
  return (cache = { id, ver, of, by, aim: aimOf(id).on });
}
export const actsOfKey = k => cur().by.get(k) || [];
export const keysOfAct = a => cur().of[a] || [];
export const aimedAerials = () => cur().aim;
export const isHeld = (keys, a) => { for (const k of keysOfAct(a)) if (keys.has(k)) return true; return false; };
const NAMES = { ' ': 'Space', mouse0: 'Left click', mouse1: 'Middle click', mouse2: 'Right click', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', escape: 'Esc' };
export const keyName = k => !k ? '—' : NAMES[k] || (k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1));
