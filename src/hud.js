// HUD readouts and starting a match
import { S } from './state.js';
import { BUF } from './core/input.js';
import { FT, hsp } from './fighter/state.js';
import { fRoot } from './fighter/body.js';
import { DM, dRoot, dmgEl, placeDummy } from './fighter/dummy.js';
import { hbPool } from './fighter/hitboxes.js';
import { fighterSpawnAt } from './fighter/fighter.js';
import { SPAWN } from './world/stage.js';
import { SPAWN2, Z2 } from './world/stage2d.js';

const fstEl = document.getElementById('fst'), fspdEl = document.getElementById('fspd'), fpctEl = document.getElementById('fpct'), fcomboEl = document.getElementById('fcombo'), fbestEl = document.getElementById('fbest'), fkoEl = document.getElementById('fko');
export function startMatch() {
  if (S.d2) fighterSpawnAt(SPAWN2.x, 0, Z2, Math.PI / 2); else fighterSpawnAt(SPAWN.x, SPAWN.y, SPAWN.z);
  placeDummy(); S.facc = 0; S.hitstop = 0;
  for (const k in BUF) BUF[k] = 0;
  fRoot.visible = true; dRoot.visible = true; dmgEl.hidden = false;
  for (const h of hbPool) h.visible = false;
}
export function updateFighterHud() {
  fstEl.textContent = FT.state === 'attack' || FT.state === 'aerial' ? FT.moveName : FT.state;
  fspdEl.textContent = (hsp() * 60).toFixed(1);
  fpctEl.textContent = DM.pct.toFixed(0) + '%';
  fcomboEl.textContent = FT.combo; fbestEl.textContent = FT.bestCombo;
  fkoEl.textContent = FT.kos;
}
