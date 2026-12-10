// The AI disclosure: on a player's first visit, before anything else, a Melee-style info screen (textures/ai_disclosure.png,
// the info panel with its "!" badge) says the game's code was written with AI. Okay (textures/button_*.png, its text
// drawn over the button, white, gold while hovered) closes it for good: localStorage remembers it across visits.
import { SOUNDS_COMMON, holdAudio, initAudio, sfx } from './core/audio.js';

const KEY = 'aiDisclosureOk';
const ENABLED = false;   // temporarily off: set back to true to show it again on a player's first visit
let seen = !ENABLED; try { seen = seen || localStorage.getItem(KEY) === '1'; } catch (e) {}
if (!seen) {
  holdAudio(true);   // no menu music or "Melee!" until Okay
  const el = document.createElement('div');
  el.className = 'aidisc'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'aidiscText');
  el.innerHTML = `<div class="aidisc-panel">
      <p id="aidiscText" class="aidisc-text">The code for this game was written with the use of AI (Claude by Anthropic). Click Okay to confirm you have read this.
      <b>Thanks for playing!</b></p>
      <button type="button" class="aidisc-ok">Okay</button>
    </div>`;
  document.body.appendChild(el);
  const stop = e => e.stopPropagation();
  for (const t of ['keydown', 'keyup']) addEventListener(t, e => { if (el.isConnected) e.stopImmediatePropagation(); }, true);   // nothing behind it reacts until it's gone (the focused button still takes Enter / Space: its default action)
  el.addEventListener('mousedown', stop); el.addEventListener('pointerdown', stop);
  const ok = el.querySelector('.aidisc-ok');
  ok.addEventListener('click', () => {
    try { localStorage.setItem(KEY, '1'); } catch (e) {}
    el.remove(); holdAudio(false); initAudio(); sfx(SOUNDS_COMMON.mClick, 0.55, 1, null, false);   // the music and narrator go on, with the menu's click
  });
  ok.focus();
}
