// Melee's subaction script events, played for every fighter (tools/melee-rip/mevents.py writes each move's `ev` into its
// frame data; fromFD copies it to m.ev). Run each tick before the move's own code (stateLogic), on Melee's frame numbers,
// so a special's code reads the flags as Melee's C code does (decomp ft/ftaction.c):
//   flag n v  -> FT.cmd0..cmd3 (fp->cmd_vars): read them with cmdVar(n)
//   body s    -> FT.evBody: 1 invincible, 2 intangible (isIntangible)
//   model g s -> FT.evMs (part group 0's state: CHARS[id].partStates); other groups -> FT.evM<g> = s + 2 (0: the group's
//                default, CHARS[id].partGroups); revert -> all back to default (Melee's ftParts_80074A8C)
//   hide on   -> FT.evHide (renderOne hides the fighter)
//   throw     -> FT.evThrow (Projectile Flag: the move's code spawns its article)
//   gfx id b  -> the move's onGfx(e), if it has one (Samus's forward air)
// The rest (graphic effects, colour animations, auras, sword trails) are visual and not drawn yet: Melee draws most of
// them with its particle system (see HANDOFF "Script events").
import { FT } from './state.js';

export const cmdVar = n => FT['cmd' + n] || 0;
// a new move: Melee clears these with the action state (Fighter_ChangeMotionState)
const clearGroups = () => { for (let g = 1; g < 7; g++) if (FT['evM' + g]) FT['evM' + g] = 0; };
export function resetEvents() { FT.cmd0 = FT.cmd1 = FT.cmd2 = FT.cmd3 = 0; FT.evBody = 0; FT.evHide = 0; FT.evMs = 0; FT.evThrow = 0; clearGroups(); }
export function moveEvents() {
  if (!(FT.state === 'attack' || FT.state === 'aerial') || !FT.move) {
    if (FT.evBody || FT.evHide || FT.evMs) { FT.evBody = 0; FT.evHide = 0; FT.evMs = 0; }
    clearGroups();
    return;
  }
  const ev = FT.move.ev; if (!ev) return;
  for (const e of ev) {
    if (e[0] !== FT.f) continue;
    switch (e[1]) {
      case 'flag': FT['cmd' + e[2]] = e[3]; break;
      case 'body': FT.evBody = e[2]; break;
      case 'model': if (e[2] === 0) FT.evMs = e[3]; else FT['evM' + e[2]] = e[3] + 2; break;
      case 'revert': FT.evMs = 0; clearGroups(); break;
      case 'hide': FT.evHide = e[2] ? 1 : 0; break;
      case 'throw': FT.evThrow = 1; break;   // Projectile Flag: the move's code spawns its article (and clears it)
      case 'gfx': if (FT.move.onGfx) FT.move.onGfx(e); break;   // a graphic effect the move draws itself (e: [f, 'gfx', id, bone, ...])
    }
  }
}
