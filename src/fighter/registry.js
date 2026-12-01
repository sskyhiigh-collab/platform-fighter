// Character registry: CHARS / CHAR_IDS (filled by characters/index.js) and setCharacter()
import { S } from '../state.js';
import { FT, setState } from './state.js';
import { LOOKS } from './poses.js';
import { GLBS, loadFighterModel, showModel } from './rig.js';
import { DM } from './dummy.js';
import { ACTIVE, LOCAL } from './context.js';

// ======================= Character registry =======================
// model: a T-posed humanoid .glb with the 22-joint rig (see the custom-look notes above); until one loads,
// the fighter uses Feebling's body in its tint colours.
export const CHARS = {}, CHAR_IDS = [];   // filled by characters/index.js

const fnameEl = document.getElementById('fname');
export function setCharacter(id) {
  if (!CHARS[id]) return;
  S.charId = id; S.WIN = CHARS[id].win; S.FA = CHARS[id].fa; S.MOVES = CHARS[id].moves; S.LOOK = CHARS[id].look || LOOKS.base;
  if (FT.state === 'hold' || FT.state === 'carry' || FT.state === 'roll' || FT.state === 'spotdodge') { DM.held = false; setState(FT.grounded ? 'idle' : 'air'); }
  FT.stored = 0;
  if (FT.state === 'attack' || FT.state === 'aerial') setState(FT.grounded ? 'idle' : 'air');
  FT.move = null; FT.jumps = Math.min(FT.jumps, S.FA.maxJumps);
  if (!GLBS[id] && CHARS[id].model) loadFighterModel(id, CHARS[id].model);   // fighters without a model use the stand-in body
  showModel(id);
  if (ACTIVE && ACTIVE !== LOCAL) return;   // another simulated fighter: no menu or HUD changes
  fnameEl.textContent = CHARS[id].name;
  for (const b of document.querySelectorAll('[data-char]')) b.setAttribute('aria-pressed', String(b.dataset.char === id));
  try { localStorage.setItem('fighter', id); } catch (e) {}
}
