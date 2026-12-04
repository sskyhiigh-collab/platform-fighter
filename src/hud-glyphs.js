// Melee's HUD glyphs (IfAll.usd textures, tools/melee-rip/mhud.py, textures/hud/): text drawn as image glyphs. Each glyph
// is an <i> masked to its texture, with the texture multiplied over a tint (--tint): the white fill takes the colour and
// the black edge stays black, as Melee tints them through the material's diffuse colour (ifstatus.c).
const HUD = new URL('textures/hud/', location.href).href;   // (absolute: a url() in a custom property resolves against the stylesheet)
// set: 'dmg' (damage digits, '%' and 'H' for stamina's HP mark) or 'tim' (the timer's digits and ':')
const FILE = { dmg: { '%': 'pct', H: 'hp' }, tim: { ':': 'colon' } };
export function glyphs(el, text, set) {
  if (el.dataset.g === text) return; el.dataset.g = text;
  el.classList.add('gl', 'gl-' + set);
  el.replaceChildren(...[...text].map(c => {
    const i = document.createElement('i'), f = FILE[set][c] || c;
    i.className = 'g-' + f; i.style.setProperty('--g', `url("${HUD}${set}-${f}.png")`); return i;
  }));
}
// ifStatus's stamina colour: white at 100 HP or more, to #500000 at 0 (ifStatus_804D57A8 -> 804D57AC)
export function staminaTint(hp) {
  const f = 1 - Math.min(100, Math.max(0, hp)) / 100, c = (a, b) => Math.round(a + (b - a) * f);
  return `rgb(${c(255, 0x50)}, ${c(255, 0)}, ${c(255, 0)})`;
}
