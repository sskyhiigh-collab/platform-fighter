// The match-start countdown, as Melee's (IfAll.usd ScInfCnt, tools/melee-rip/mhud.py, textures/hud/cnt-*.png): model 3,
// "Ready" over a counter (a big seconds digit and two small ones after it, counting 2.99 down to 0.00), then model 4,
// "Go!". Melee runs that count in its scene's 85 frames; here it shows the real time left of our 3-second countdown,
// which the narrator's "Ready" and "Go" frame (online.js).
const HUD = 'textures/hud/';

const el = document.createElement('div'); el.id = 'cdown'; el.className = 'cdown'; el.hidden = true;
const ready = new Image(), go = new Image(), count = document.createElement('div');
ready.src = HUD + 'cnt-ready.png'; go.src = HUD + 'cnt-go.png'; ready.alt = 'Ready'; go.alt = 'Go!';
ready.className = 'cd-word'; go.className = 'cd-go'; count.className = 'cd-count';
const sec = new Image(), d1 = new Image(), d2 = new Image(); sec.className = 'cd-s'; d1.className = d2.className = 'cd-d';
for (const i of [sec, d1, d2]) i.alt = '';
count.append(sec, d1, d2); el.append(ready, count, go); document.body.append(el);
// (the images up front, so no digit pops in late)
for (let n = 0; n <= 9; n++) { new Image().src = HUD + 'cnt-d' + n + '.png'; if (n < 3) new Image().src = HUD + 'cnt-s' + n + '.png'; }
let hideAt = 0, shown = '';
const set = (im, f) => { const u = HUD + f + '.png'; if (im.getAttribute('src') !== u) im.src = u; };
// t > 0: "Ready" with t seconds left (shown 2.99 to 0.00); t <= 0: "Go!" for a moment
export function countdownShow(t) {
  el.hidden = false;
  if (t > 0) {
    const c = Math.min(299, Math.max(0, Math.ceil(t * 100) - 1));   // hundredths, 2.99 at the start
    set(sec, 'cnt-s' + Math.floor(c / 100)); set(d1, 'cnt-d' + Math.floor(c / 10) % 10); set(d2, 'cnt-d' + c % 10);
    if (shown !== 'ready') { shown = 'ready'; ready.hidden = count.hidden = false; go.hidden = true; el.classList.remove('go'); }
    hideAt = Infinity;
  } else if (shown !== 'go') {
    shown = 'go'; ready.hidden = count.hidden = true; go.hidden = false; el.classList.add('go'); hideAt = performance.now() + 800;
  }
}
export function countdownHide() { el.hidden = true; shown = ''; }
export function countdownFrame(now) { if (!el.hidden && now > hideAt) countdownHide(); }
