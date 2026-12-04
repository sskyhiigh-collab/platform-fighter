import sys; sys.path.insert(0, sys.argv[1]); from rep import rep
rep('src/core/audio.js', [
("""  hExplode: ['hl2/explode3',""", """  // the narrator (sounds/narrator) and the victory fanfares (sounds/victory, .ogg: keys that name their extension)
  nMelee: ['narrator/melee'], nChoose: ['narrator/choose your character'], nReady: ['narrator/ready'], nGo: ['narrator/go'],
  nWinner: ['narrator/this games winner is'], nSplat: ['narrator/wallsplat kill'],
  hExplode: ['hl2/explode3',"""),
("""    const get = packed ? Promise.resolve(Uint8Array.from(atob(packed), c => c.charCodeAt(0)).buffer)
      : fetch('sounds/' + f.split('/').map(encodeURIComponent).join('/') + '.wav').then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status));
    get.then(b => ac.decodeAudioData(b)).then(buf => { SND[f] = buf; }).catch(() => {});   // missing files fall back to the built-in synth sounds""",
"""    const get = packed ? Promise.resolve(Uint8Array.from(atob(packed), c => c.charCodeAt(0)).buffer)
      : fetch('sounds/' + f.split('/').map(encodeURIComponent).join('/') + (/\.ogg$/.test(f) ? '' : '.wav')).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status));
    get.then(b => ac.decodeAudioData(b)).then(buf => { SND[f] = buf; const w = waiting.get(f); if (w) { waiting.delete(f); w(); } }).catch(() => {});   // missing files fall back to the built-in synth sounds""",
),
("""// The menu music: the intro once,""", """// Narrator lines and victory fanfares: unpitched, not placed in the world. A file that hasn't loaded yet plays as soon as it
// does (`wait`, ms: give up after that long). Returns a handle once it plays.
const waiting = new Map();
export function say2D(f, vol = 0.8, wait = 2500, then = null) {
  if (!ac || !f) return null;
  const buf = SND[f];
  if (!buf) { const t = performance.now(); waiting.set(f, () => { if (performance.now() - t <= wait) say2D(f, vol, 0, then); }); return null; }
  const src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = buf; g.gain.value = vol; src.connect(g).connect(master); src.start();
  if (then) src.onended = then;
  return { src, g };
}
// The narrator: a name from sounds/narrator ('ready', 'go', 'fox'...), then optionally another line right after it
export function narrate(name, then = null, wait = 2500) { return say2D('narrator/' + name, 0.85, wait, then ? () => narrate(then) : null); }
// A fighter's victory fanfare (its CHARS entry's `victory` file); the menu music dips under it. A new one stops the last.
let fan = null;
export function fanfare(file) {
  if (fan) sfxStop(fan);
  fan = say2D(file, 0.7, 2500);
  if (mus && ac) { mus.g.gain.setTargetAtTime(0.08, ac.currentTime, 0.1); }
  const h = fan;
  if (h) h.src.onended = () => { if (fan === h) { fan = null; if (mus && ac) mus.g.gain.setTargetAtTime(0.45, ac.currentTime, 0.4); } };
  return h;
}
// The menu music: the intro once,"""),
])
