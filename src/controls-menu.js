// Options > Controls: the arena's control schemes (core/binds.js). "All fighters" is the master scheme; each fighter's
// tab shows the master's binds greyed, and any bind set there is that fighter's own (gold, with a reset). Two slots an
// action: click one, then press a key or mouse button (Backspace / Delete: none, Escape: cancel).
import { CHARS, CHAR_IDS } from './fighter/registry.js';
import { BIND_ACTS, slotsOf, aimOf, setSlot, clearAct, setAim, clearScope, overrides, keyName } from './core/binds.js';

const el = document.createElement('div'); el.className = 'ctrlm'; el.hidden = true;
el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Controls');
el.innerHTML = `<div class="ctrlm-win"><h2 class="mm-tab">Controls</h2>
  <div class="ctrlm-top"><label>Scheme <select id="ctrlScope"></select></label><p class="ctrlm-note" id="ctrlNote"></p></div>
  <div class="ctrlm-list" id="ctrlList"></div>
  <div class="ctrlm-foot"><button type="button" id="ctrlReset"></button><button type="button" id="ctrlDone">Done</button></div></div>`;
document.body.append(el);
const $ = id => el.querySelector('#' + id), sel = $('ctrlScope'), list = $('ctrlList'), note = $('ctrlNote'), resetB = $('ctrlReset');
let scope = 'master', binding = null;   // binding: { a, i, b } the slot waiting for a key

const shown = id => { const b = document.querySelector(`.mm-chars [data-char="${id}"]`); return !b || !b.hidden; };   // (fighters off the select screen are left out)
function fillScopes() {
  sel.replaceChildren(new Option('All fighters (master)', 'master'),
    ...CHAR_IDS.filter(shown).map(id => new Option(CHARS[id].name + (overrides(id) ? ' •' : ''), id)));
  sel.value = scope;
}
sel.addEventListener('change', () => { scope = sel.value; binding = null; draw(); });

function draw() {
  const m = scope === 'master';
  note.textContent = m ? 'Applies to every fighter, unless that fighter has its own binds.' : `${CHARS[scope].name}'s own binds take priority over the master scheme. Grey: from the master.`;
  resetB.textContent = m ? 'Reset all to defaults' : `Clear ${CHARS[scope].name}'s binds`;
  const rows = []; let group = '';
  const aim = aimOf(scope), ar = document.createElement('div'); ar.className = 'ctrlm-row one' + (aim.own && !m ? ' own' : '');
  ar.innerHTML = `<span>Aimed aerials <small>Smash in the air picks forward / up / down air by where you look; off: always forward air</small></span>`;
  const ab = document.createElement('button'); ab.type = 'button'; ab.className = 'slot' + (aim.own || m ? '' : ' inh'); ab.textContent = aim.on ? 'On' : 'Off';
  ab.addEventListener('click', () => { setAim(scope, !aim.on); draw(); }); ar.append(ab, resetBtn(!m && aim.own, () => setAim(scope, null)));
  rows.push(head('Aerials'), ar);
  for (const [a, label, g] of BIND_ACTS) {
    if (g !== group) { group = g; rows.push(head(g)); }
    const { slots, own } = slotsOf(scope, a), r = document.createElement('div');
    r.className = 'ctrlm-row' + (own && !m ? ' own' : ''); r.innerHTML = `<span>${label}</span>`;
    for (let i = 0; i < 2; i++) {
      const b = document.createElement('button'); b.type = 'button';
      const wait = binding && binding.a === a && binding.i === i;
      b.className = 'slot' + (own || m ? '' : ' inh') + (wait ? ' wait' : ''); b.textContent = wait ? 'Press a key…' : keyName(slots[i]);
      b.addEventListener('click', ev => { ev.stopPropagation(); binding = wait ? null : { a, i }; draw(); });
      if (wait) binding.b = b;
      r.append(b);
    }
    r.append(resetBtn(own, () => clearAct(scope, a), m ? 'Back to the default' : 'Back to the master bind'));
    rows.push(r);
  }
  list.replaceChildren(...rows);
}
function head(t) { const h = document.createElement('h3'); h.textContent = t; return h; }
function resetBtn(on, fn, title = 'Back to the master setting') {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'undo'; b.textContent = '↺'; b.title = title; b.disabled = !on;
  b.addEventListener('click', () => { fn(); fillScopes(); draw(); }); return b;
}
function bindTo(k) { const { a, i } = binding; binding = null; setSlot(scope, a, i, k); fillScopes(); draw(); }
resetB.addEventListener('click', () => { clearScope(scope); binding = null; fillScopes(); draw(); });
$('ctrlDone').addEventListener('click', () => openControls(false));

// While open, the keyboard is the menu's: a waiting slot takes the next key or mouse button; Escape closes
addEventListener('keydown', e => {
  if (el.hidden) return;
  if (e.target === sel && !binding) { if (e.key === 'Escape') openControls(false); return; }
  e.stopImmediatePropagation();
  const k = e.key.toLowerCase();
  if (!binding) { if (k === 'escape') { e.preventDefault(); openControls(false); } return; }
  e.preventDefault();
  if (k === 'escape') { binding = null; draw(); } else bindTo(k === 'backspace' || k === 'delete' ? '' : k);
}, true);
addEventListener('mousedown', e => {
  if (el.hidden || !binding || e.target === binding.b) return;
  e.preventDefault(); e.stopImmediatePropagation(); bindTo('mouse' + e.button);
}, true);
addEventListener('contextmenu', e => { if (!el.hidden) e.preventDefault(); }, true);

// open (or close): on the master scheme, or the one last looked at
export function openControls(on = true) {
  el.hidden = !on; binding = null;
  if (on) { if (document.pointerLockElement) document.exitPointerLock(); fillScopes(); draw(); sel.focus(); }
}
export const controlsOpen = () => !el.hidden;
