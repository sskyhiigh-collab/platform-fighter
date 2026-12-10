// Character registry: CHARS / CHAR_IDS (filled by characters/index.js) and setCharacter()
import { S } from '../state.js';
import { texUrl } from '../core/util.js';
import { FT, setState } from './state.js';
import { LOOKS } from './poses.js';
import { GLBS, loadFighterModel, showModel, unloadModel } from './rig.js';
import { DM } from './dummy.js';
import { ACTIVE, LOCAL } from './context.js';
import { skinUnlocked } from '../achievements.js';

// ======================= Character registry =======================
// model: a T-posed humanoid .glb with the 22-joint rig (see the custom-look notes above); until one loads,
// the fighter uses Feebling's body in its tint colours.
export const CHARS = {}, CHAR_IDS = [];   // filled by characters/index.js
export const WIP_IDS = new Set(['peach', 'ness']);   // unfinished or set aside (on hold): no bot plays them (their menu buttons are hidden in index.html)

const fnameEl = document.getElementById('fname');
// Skins: CHARS[id].skins = [{ name, model }], alternate models on the same rig and bones (the first is the usual one).
// Each fighter has its own skin (S.skin, bound per fighter); this player's pick per character is remembered.
export const skinsOf = id => CHARS[id] && CHARS[id].skins || [];
export function savedSkin(id) { let n = 0; try { n = +localStorage.getItem('skin:' + id) || 0; } catch (e) {} return n < skinsOf(id).length && skinUnlocked(skinsOf(id)[n]) ? n : 0; }   // (a locked achievement skin: the default)
export function saveSkin(id, n) { try { localStorage.setItem('skin:' + id, String(n)); } catch (e) {} }
export function setCharacter(id, skin) {
  if (!CHARS[id]) return;
  const mine = !ACTIVE || ACTIVE === LOCAL, sk = skinsOf(id);
  S.skin = skin != null ? skin | 0 : mine ? savedSkin(id) : 0;
  if (!(S.skin < sk.length)) S.skin = 0;
  const path = sk.length ? sk[S.skin].model : CHARS[id].model;
  S.charId = id; S.WIN = CHARS[id].win; S.FA = CHARS[id].fa; S.MOVES = CHARS[id].moves; S.LOOK = CHARS[id].look || LOOKS.base;
  if (FT.state === 'hold' || FT.state === 'carry' || FT.state === 'roll' || FT.state === 'spotdodge') { DM.held = false; setState(FT.grounded ? 'idle' : 'air'); }
  FT.stored = 0;
  if (FT.state === 'attack' || FT.state === 'aerial') setState(FT.grounded ? 'idle' : 'air');
  FT.move = null; FT.jumps = Math.min(FT.jumps, S.FA.maxJumps);
  if (GLBS[id] && (GLBS[id].path !== path || (GLBS[id].skin | 0) !== S.skin)) unloadModel(id);   // another skin: swap the model and its parts (same rig, so nothing else changes)
  if (!GLBS[id] && path) loadFighterModel(id, path, S.skin);   // fighters without a model use the stand-in body
  showModel(id);
  if (ACTIVE && ACTIVE !== LOCAL) return;   // another simulated fighter: no menu or HUD changes
  fnameEl.textContent = CHARS[id].name;
  for (const b of document.querySelectorAll('[data-char]')) b.setAttribute('aria-pressed', String(b.dataset.char === id));
  renderSkins();
  try { localStorage.setItem('fighter', id); } catch (e) {}
}
// The skin picker under the fighter buttons (hidden for a fighter with one skin); onSkin: what a click does
const skinEl = document.getElementById('skinPick');
export const skinHooks = { pick: null };
export function renderSkins() {
  const sk = skinsOf(S.charId); skinEl.textContent = ''; skinEl.hidden = sk.length < 2;
  sk.forEach((s, i) => {
    // a compact swatch per costume: its Melee stock icon, else its colour (the name shows on hover and to screen readers)
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sw'; b.title = s.name; b.setAttribute('aria-label', s.name); b.setAttribute('aria-pressed', String(i === S.skin));
    if (s.icon) { const im = document.createElement('img'); im.src = texUrl(s.icon); im.alt = ''; b.append(im); b.classList.add('icon'); }
    else if (s.color != null) b.style.setProperty('--sw', '#' + s.color.toString(16).padStart(6, '0')); else b.textContent = s.name;
    if (!skinUnlocked(s)) { b.disabled = true; b.classList.add('locked'); b.title = s.name + ': unlock all of ' + CHARS[S.charId].name + "'s achievements"; }   // (achievements.js)
    else if (s.ach) b.classList.add('ach');
    b.addEventListener('click', () => { saveSkin(S.charId, i); if (skinHooks.pick) skinHooks.pick(i); else setCharacter(S.charId, i); });
    skinEl.append(b);
  });
}
