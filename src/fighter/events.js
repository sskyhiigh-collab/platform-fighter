// Melee's subaction script events, played for every fighter (tools/melee-rip/mevents.py writes each move's `ev` into its
// frame data; fromFD copies it to m.ev). Run each tick before the move's own code (stateLogic), on Melee's frame numbers,
// so a special's code reads the flags as Melee's C code does (decomp ft/ftaction.c):
//   flag n v  -> FT.cmd0..cmd3 (fp->cmd_vars): read them with cmdVar(n)
//   body s    -> FT.evBody: 1 invincible, 2 intangible (isIntangible)
//   model g s -> FT.evMs (part group 0's state: CHARS[id].partStates); other groups -> FT.evM<g> = s + 2 (0: the group's
//                default, CHARS[id].partGroups); revert -> all back to default (Melee's ftParts_80074A8C)
//   hide on   -> FT.evHide (renderOne hides the fighter)
//   throw     -> FT.evThrow (Projectile Flag: the move's code spawns its article)
//   tf1       -> throw_flags b1: Falcon / Warlock Punch's and Falcon Kick / Wizard's Foot's effects (efspawn.js throwFlag1)
//   gfx id b  -> Melee's graphic effect (efspawn.js: particles and effect models), and the move's onGfx(e) if it has one
//   color id n -> Melee's colour animation id for n frames (colanim.js)
//   trail n    -> Melee's sword trail (swordtrail.js: Marth, Link)
// Body auras: no fighter here has the event (see HANDOFF "Script events").
import { FT } from './state.js';
import { S } from '../state.js';
import { colStart, colNewAction } from './colanim.js';
import { trailSet, trailStop } from './swordtrail.js';
import { scriptGfx, efPreload, throwFlag1, stateFx, flagFx } from './efspawn.js';

export const cmdVar = n => FT['cmd' + n] || 0;
// a new move: Melee clears these with the action state (Fighter_ChangeMotionState)
const clearGroups = () => { for (let g = 1; g < 7; g++) if (FT['evM' + g]) FT['evM' + g] = 0; };
export function resetEvents() { efPreload(S.charId); colNewAction(); trailStop(); FT.cmd0 = FT.cmd1 = FT.cmd2 = FT.cmd3 = 0; FT.evBody = 0; FT.evHide = 0; FT.evMs = 0; FT.evThrow = 0; FT.evTf1 = 0; clearGroups(); }
export function moveEvents() {
  if (FT.fxPend) { const n = FT.fxPend; FT.fxPend = 0; stateFx(S.charId, n, FT.f, FT.fxAng); }   // the special's own effect (efspawn.js)
  if (!(FT.state === 'attack' || FT.state === 'aerial') || !FT.move) {
    if (FT.evBody || FT.evHide || FT.evMs) { FT.evBody = 0; FT.evHide = 0; FT.evMs = 0; }
    colNewAction(); trailStop();   // (visual: the colour anim and sword trail a move started end with it)
    clearGroups();
    return;
  }
  const ev = FT.move.ev; if (!ev) return;
  for (const e of ev) {
    if (e[0] !== FT.f) continue;
    switch (e[1]) {
      case 'flag': FT['cmd' + e[2]] = e[3]; flagFx(S.charId, FT.move.name, e[2], e[3]); break;
      case 'body': FT.evBody = e[2]; break;
      case 'model': if (e[2] === 0) FT.evMs = e[3]; else FT['evM' + e[2]] = e[3] + 2; break;
      case 'revert': FT.evMs = 0; clearGroups(); break;
      case 'hide': FT.evHide = e[2] ? 1 : 0; break;
      case 'throw': FT.evThrow = 1; break;   // Projectile Flag: the move's code spawns its article (and clears it)
      case 'tf1': if (!FT.evTf1) { FT.evTf1 = 1; throwFlag1(S.charId, FT.move.name); } break;   // throw_flags b1: the move's effect (efspawn.js)
      case 'color': colStart(e[2], e[3]); break;   // Melee's colour animation (colanim.js)
      case 'trail': trailSet(e[2]); break;   // Melee's sword trail (swordtrail.js)
      case 'gfx': scriptGfx(e); if (FT.move.onGfx) FT.move.onGfx(e); break;   // a graphic effect the move draws itself (e: [f, 'gfx', id, bone, ...])
    }
  }
}
