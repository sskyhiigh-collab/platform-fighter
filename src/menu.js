// Main menu: pick a game mode, which opens its maps; pick a map, then Training (offline) or Create room (online). The fighter you pick stands in the 3D
// view on the right playing its victory animation, in a dark blue space (the stage and dummy are hidden while the
// menu is up). Menu music (an intro, then a seamless loop) plays while the menu or the lobby is showing; buttons click.
import * as THREE from 'three';
import { S } from './state.js';
import { camera, scene } from './core/renderer.js';
import { SND_OPTS, VOL, initAudio, menuMusic, narrate, setSndOpt, setVolume, sfx, SOUNDS_COMMON } from './core/audio.js';
import { MOUSE, setMouseSens, AIR_CTRL, setAirCtrl } from './core/input.js';
import { FT, setState } from './fighter/state.js';
import { CHARS } from './fighter/registry.js';
import { fighterSpawnAt, fighterTick } from './fighter/fighter.js';
import { LOCAL, withFighter } from './fighter/context.js';
import { STAGE_G } from './world/stage.js';
import { dRoot } from './fighter/dummy.js';
import { NET } from './net/net.js';
import { TEST_MAPS } from './arena/map.js';

import { MAP_TEXT, MODE_TEXT, PAGE_TEXT } from './descriptions.js';
import { initMenu3d, menu3dFrame } from './menu3d.js';
import { fighterStats, previewWeapon, hideWeapon } from './arena/arena.js';
import { glyphs } from './hud-glyphs.js';
const $ = id => document.getElementById(id);
const overlay = $('overlay'), barEl = $('mmBar'), nameEl = $('mmName'), createBtn = $('createBtn');

// ---------- Game modes, then maps ----------
// (the text itself: src/descriptions.js)
export const MODES = Object.fromEntries(Object.keys(MODE_TEXT).map(k => [k, { get text() { return MODE_TEXT[k]; }, maps: MAP_TEXT[k] }]));   // a getter, so Arena's random line re-rolls each time it's shown
const modeBtns = [...document.querySelectorAll('[data-gm]')], modesEl = $('mmModes'), mapsEl = $('mmMaps'), mapList = $('mapList'), tabEl = $('mmModeT');
// Arena is the main mode (the default); Platform and 2D sit under "Other". (The saved choice moved to new keys when
// Arena became the default, so everyone starts there once.)
export let gameMode = 'arena', gameMap = 'foundry';
try { const m = localStorage.getItem('gameMode2'), p = localStorage.getItem('gameMap2');
  if (m === 'foundry' || m === 'mesa') { gameMode = 'arena'; gameMap = m; } else if (MODES[m]) { gameMode = m; gameMap = MODES[m].maps[p] ? p : Object.keys(MODES[m].maps)[0]; } } catch (e) {}
function save() { try { localStorage.setItem('gameMode2', gameMode); localStorage.setItem('gameMap2', gameMap); } catch (e) {} }
// A still of the picked map beside the panel (previews/maps/<id>.jpg; a map without one shows nothing)
const prevEl = $('mapPrev'), prevImg = $('mapPrevImg'), prevName = $('mapPrevName');
prevImg.addEventListener('error', () => { prevEl.hidden = true; });
function showPrev(id) {
  if (!id || gameMode !== 'arena') { prevEl.hidden = true; return; }
  prevImg.src = 'previews/maps/' + id + '.jpg'; prevName.textContent = MODES[gameMode].maps[id].name; prevEl.hidden = false;
}
// The menu is laid out for a window about 1280 x 900 and scaled up as one piece for larger ones, so on a desktop
// screen the panels grow with it instead of sitting small in the corners.
initMenu3d($('mmBg'));
function fitMenu() { overlay.style.zoom = Math.min(1.75, Math.max(1, Math.min(innerWidth / 1280, innerHeight / 900))).toFixed(3); }
addEventListener('resize', fitMenu); fitMenu();
function pickMap(id) {
  gameMap = id;
  for (const b of mapList.querySelectorAll('[data-map]')) b.setAttribute('aria-pressed', String(b.dataset.map === id));
  barEl.textContent = MODES[gameMode].maps[id].text;
  showPrev(id);
  NET.mode = gameMode; NET.map = gameMode === 'arena' ? id : NET.map || 'foundry';   // a room created now starts in this mode and map (the host can still change them)
  save();
}
// Platform and 2D are phased out (2026-12-04): their code and the #mmOther markup stay, but nothing opens them and a
// saved choice of either goes back to Arena.
const otherEl = $('mmOther'), otherBtn = $('otherBtn'), OTHER = new Set(['platform', '2d']);
if (OTHER.has(gameMode)) { gameMode = 'arena'; gameMap = 'foundry'; }
function showOther(on) {   // "Other": Platform and 2D side view
  modesEl.hidden = on; otherEl.hidden = !on; mapsEl.hidden = true; showPrev(null);
  tabEl.textContent = on ? 'Other' : 'Game mode';
  barEl.textContent = on ? PAGE_TEXT.other : MODES[gameMode].text;
}
otherBtn?.addEventListener('click', () => showOther(true));
$('otherBack').addEventListener('click', () => showOther(false));
function showMaps(on) {   // the second step: this mode's maps, Training / Create room, Back (to where the mode was picked)
  const sub = OTHER.has(gameMode);
  modesEl.hidden = on || sub; otherEl.hidden = on || !sub; mapsEl.hidden = !on;
  tabEl.textContent = on ? 'Map' : sub ? 'Other' : 'Game mode';
  otherBtn?.setAttribute('aria-pressed', String(sub));
  if (!on) { barEl.textContent = MODES[gameMode].text; showPrev(null); return; }
  // Stage select: an icon per map (its preview still, cropped square), Melee's stages on top and the test maps
  // (Foundry, Red Mesa) on their own row below; the picked map's name and full still show in the side panel
  mapList.textContent = '';
  const rows = [[], []];
  for (const [id, M] of Object.entries(MODES[gameMode].maps)) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.map = id; b.title = M.name; b.setAttribute('aria-label', M.name);
    const img = document.createElement('img'); img.src = 'previews/maps/' + id + '.jpg'; img.alt = ''; img.addEventListener('error', () => { img.remove(); b.textContent = M.name; });
    b.append(img); b.addEventListener('click', () => pickMap(id)); rows[TEST_MAPS.has(id) ? 1 : 0].push(b);
  }
  rows.forEach((r, i) => {
    if (!r.length) return;
    if (i) { const h = document.createElement('p'); h.className = 'mm-stage-head'; h.textContent = 'Test maps'; mapList.append(h); }   // (the test maps under a heading of their own)
    const d = document.createElement('div'); d.className = 'mm-stage-row'; d.append(...r); mapList.append(d);
  });
  pickMap(MODES[gameMode].maps[gameMap] ? gameMap : Object.keys(MODES[gameMode].maps)[0]);
}
function pickMode(m) {
  gameMode = m;
  for (const b of modeBtns) b.setAttribute('aria-pressed', String(b.dataset.gm === m));
  showMaps(true);
}
for (const b of modeBtns) b.addEventListener('click', () => pickMode(b.dataset.gm));
$('mapBack').addEventListener('click', () => showMaps(false));
for (const b of modeBtns) b.setAttribute('aria-pressed', String(b.dataset.gm === gameMode));
NET.mode = gameMode; NET.map = gameMode === 'arena' ? gameMap : 'foundry';
showMaps(false);

// ---------- Options: volume (master, music, sound effects), the same sliders in the main menu and the pause menu ----------
const VOL_ROWS = [['master', 'Master'], ['music', 'Music'], ['sfx', 'Sound effects']];
const volInputs = [];
for (const box of document.querySelectorAll('[data-vol]'))
  for (const [k, label] of VOL_ROWS) {
    const row = document.createElement('label'), name = document.createElement('span'), inp = document.createElement('input'), val = document.createElement('b');
    name.textContent = label; inp.type = 'range'; inp.min = 0; inp.max = 100; inp.step = 1; inp.value = Math.round(VOL[k] * 100); val.textContent = inp.value;
    inp.dataset.k = k; inp.addEventListener('input', () => { initAudio(); setVolume(k, inp.value / 100); for (const o of volInputs) if (o.dataset.k === k) { o.value = inp.value; o.nextSibling.textContent = inp.value; } });
    inp.addEventListener('keydown', e => e.stopPropagation());   // arrow keys move the slider, not the fighter
    row.append(name, inp, val); box.append(row); volInputs.push(inp);
  }
// ...and toggles for the hit, kill and hurt sounds
const OPT_ROWS = [['hit', 'Hit sound'], ['kill', 'Kill sound'], ['hurt', 'Hurt sound']];
const optInputs = [];
for (const box of document.querySelectorAll('[data-vol]'))
  for (const [k, label] of OPT_ROWS) {
    const row = document.createElement('label'), name = document.createElement('span'), inp = document.createElement('input'), val = document.createElement('b');
    row.className = 'opt'; name.textContent = label; inp.type = 'checkbox'; inp.checked = SND_OPTS[k]; val.textContent = inp.checked ? 'On' : 'Off';
    inp.dataset.k = k; inp.addEventListener('change', () => { setSndOpt(k, inp.checked); for (const o of optInputs) if (o.dataset.k === k) { o.checked = inp.checked; o.nextSibling.textContent = inp.checked ? 'On' : 'Off'; } });
    inp.addEventListener('keydown', e => e.stopPropagation());
    row.append(name, inp, val); box.append(row); optInputs.push(inp);
  }
// ...and mouse sensitivity for aiming: the slider's middle is 1x, its left end 0.25x, its right end 2.5x (each half linear)
const sensOf = p => p <= 50 ? 0.25 + (p / 50) * 0.75 : 1 + ((p - 50) / 50) * 1.5;
const posOf = v => v <= 1 ? (v - 0.25) / 0.75 * 50 : 50 + (v - 1) / 1.5 * 50;
const sensInputs = [];
for (const box of document.querySelectorAll('[data-vol]')) {
  const row = document.createElement('label'), name = document.createElement('span'), inp = document.createElement('input'), val = document.createElement('b');
  name.textContent = 'Mouse sensitivity'; inp.type = 'range'; inp.min = 0; inp.max = 100; inp.step = 1; inp.value = Math.round(posOf(MOUSE.sens)); val.textContent = MOUSE.sens.toFixed(2) + 'x';
  inp.addEventListener('input', () => { setMouseSens(sensOf(+inp.value)); for (const o of sensInputs) { o.value = inp.value; o.nextSibling.textContent = MOUSE.sens.toFixed(2) + 'x'; } });
  inp.addEventListener('dblclick', () => { inp.value = 50; inp.dispatchEvent(new Event('input')); });   // double-click: back to the default
  inp.addEventListener('keydown', e => e.stopPropagation());
  row.append(name, inp, val); box.append(row); sensInputs.push(inp);
}
// ...and Controls: aimed aerials on / off, and a key or mouse button for each aerial (input.js AIR_CTRL)
const keyName = k => !k ? 'None' : k === ' ' ? 'Space' : k === 'mouse0' ? 'Left click' : k === 'mouse1' ? 'Middle click' : k === 'mouse2' ? 'Right click' : k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1);
const ctrlEls = { aim: [], bind: [] };
let binding = null;   // the bind button waiting for a key
function ctrlSync() {
  for (const i of ctrlEls.aim) { i.checked = AIR_CTRL.aim; i.nextSibling.textContent = AIR_CTRL.aim ? 'On' : 'Off'; }
  for (const b of ctrlEls.bind) { b.textContent = b === binding ? 'Press a key…' : keyName(AIR_CTRL.bind[b.dataset.air]); b.classList.toggle('wait', b === binding); }
}
function bindTo(k) { if (!binding) return; const n = binding.dataset.air; binding = null; setAirCtrl(null, { [n]: k }); ctrlSync(); }
// while a bind waits: the next key or mouse button is it (Escape cancels, Backspace / Delete clears)
addEventListener('keydown', e => {
  if (!binding) return; e.preventDefault(); e.stopImmediatePropagation();
  const k = e.key.toLowerCase();
  if (k === 'escape') { binding = null; ctrlSync(); } else bindTo(k === 'backspace' || k === 'delete' ? '' : k);
}, true);
addEventListener('mousedown', e => {
  if (!binding || e.target === binding) return; e.preventDefault(); e.stopImmediatePropagation(); bindTo('mouse' + e.button);
}, true);
addEventListener('contextmenu', e => { if (binding || e.target.closest && e.target.closest('.binds')) e.preventDefault(); }, true);
for (const box of document.querySelectorAll('[data-vol]')) {
  const h = document.createElement('h3'); h.className = 'ctrl-h'; h.textContent = 'Controls'; box.append(h);
  const row = document.createElement('label'), name = document.createElement('span'), inp = document.createElement('input'), val = document.createElement('b');
  row.className = 'opt'; name.textContent = 'Aimed aerials'; inp.type = 'checkbox'; row.title = 'On: Q in the air does forward, up or down air by where you look. Off: Q is always forward air.';
  inp.addEventListener('change', () => { setAirCtrl(inp.checked); ctrlSync(); });
  inp.addEventListener('keydown', e => e.stopPropagation());
  row.append(name, inp, val); box.append(row); ctrlEls.aim.push(inp);
  for (const [n, label] of [['fair', 'Forward air'], ['uair', 'Up air'], ['dair', 'Down air']]) {
    const r = document.createElement('div'), nm = document.createElement('span'), b = document.createElement('button');
    r.className = 'binds'; nm.textContent = label; b.type = 'button'; b.dataset.air = n; b.title = 'Click, then press a key or mouse button (Backspace: none, Escape: cancel)';
    b.addEventListener('click', e => { e.stopPropagation(); binding = binding === b ? null : b; ctrlSync(); });
    r.append(nm, b); box.append(r); ctrlEls.bind.push(b);
  }
}
ctrlSync();
const optsEl = $('mmOpts'), optsBtn = $('optsBtn');
function showOpts(on) { modesEl.hidden = on; optsEl.hidden = !on; tabEl.textContent = on ? 'Options' : 'Game mode'; if (!on) barEl.textContent = MODES[gameMode].text; else barEl.textContent = PAGE_TEXT.options; }
optsBtn.addEventListener('click', () => showOpts(true));
$('optsBack').addEventListener('click', () => showOpts(false));
$('gmOpts').addEventListener('click', () => { const v = $('gmVol'); v.hidden = !v.hidden; $('gmOpts').setAttribute('aria-expanded', String(!v.hidden)); });

// ---------- Sounds: a click on any menu button, "back" on leaving; the first touch of the page starts audio ----------
const BACK = new Set(['leaveBtn', 'gmResume', 'gmLeave', 'mapBack', 'otherBack', 'optsBack']);
document.addEventListener('click', e => {
  const b = e.target.closest('#overlay button, #gameMenu button'); if (!b) return;
  initAudio(); sfx(BACK.has(b.id) || b.getAttribute('aria-disabled') === 'true' ? SOUNDS_COMMON.mBack : SOUNDS_COMMON.mClick, 0.55, 1, null, false);   // menu sounds: never pitched
}, true);
// Make the audio (and load the sounds) right away, so the menu music starts on its own wherever the browser allows
// autoplay. Where it doesn't, the context waits suspended and the first click or key press anywhere resumes it.
initAudio();
// The narrator: "Melee" when the game opens, "Choose your character" back from a match (offline, quitting reloads the page)
{ let back = false; try { back = sessionStorage.getItem('toMenu') === '1'; sessionStorage.removeItem('toMenu'); } catch (e) {}
  narrate(back ? 'choose your character' : 'melee', null, 20000); }
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (menuOpen()) initAudio(); });

// ---------- The 3D preview ----------
const look = { bg: null, fog: null };
let shown = false, acc = 0;
const STILL = { x: 0, z: 0, held: 0, press: 0, aim: -9999, lock: 0 };
export const menuOpen = () => !overlay.hidden && (!NET.on || NET.phase === 'lobby' || NET.phase === 'off');
function pose(id = S.charId) {   // the fighter at the stage's centre, turned a little toward the camera, starting its win pose (its fanfare is for a match win only)
  withFighter(LOCAL, () => {
    FT.dead = false; FT.dying = 0; FT.inv = 0;
    fighterSpawnAt(0, 0, 0, -0.3);
    if (S.wpnPreview) { setState('idle'); previewWeapon(); } else { FT.wpn = 0; FT.upC = null; hideWeapon(); setState('victory'); FT.winN = 0; }   // (the secondary picked: standing with it out)
  });
}
// ---------- The fighter display box: health (Melee's HP digits), run speed, and which weapon the preview shows ----------
const fbox = $('fbox'), fbHp = $('fbHp'), fbSpd = $('fbSpd'), fbGun = $('fbGun'), fbGunBtn = $('fbGunBtn'), fbBtns = [...document.querySelectorAll('#fbox [data-w]')];
function showWeapon(w) {
  S.wpnPreview = w === 1 && !!fighterStats().gun;
  for (const b of fbBtns) b.setAttribute('aria-pressed', String(+b.dataset.w === (S.wpnPreview ? 1 : 0)));
  spin.yaw = -0.3; spin.wait = 0; fbox.classList.toggle('spin', S.wpnPreview);
  if (shown) pose();
}
for (const b of fbBtns) b.addEventListener('click', () => showWeapon(+b.dataset.w));
// The weapon preview turns slowly on its own; dragging in the box turns it by hand (and it waits a moment before turning on)
const spin = { yaw: -0.3, drag: null, wait: 0 };
fbox.addEventListener('pointerdown', e => {
  if (!S.wpnPreview || e.button !== 0 || e.target.closest('button')) return;
  spin.drag = { x: e.clientX, yaw: spin.yaw, id: e.pointerId }; fbox.setPointerCapture(e.pointerId); fbox.classList.add('grab'); e.preventDefault();
});
fbox.addEventListener('pointermove', e => { if (spin.drag && e.pointerId === spin.drag.id) spin.yaw = spin.drag.yaw + (e.clientX - spin.drag.x) * 0.012; });
const endDrag = e => { if (spin.drag && e.pointerId === spin.drag.id) { spin.drag = null; spin.wait = 90; fbox.classList.remove('grab'); } };
fbox.addEventListener('pointerup', endDrag); fbox.addEventListener('pointercancel', endDrag);
let fbFor = '';
// The box fills the space between the description bar and the Fighter panel, as wide as the panel; the camera then
// frames the fighter in it (its feet near the box's floor, a little left of centre, clear of the stats). One zoom for
// every fighter, fitting the tallest (DK, about 3 m), so they keep their in-game sizes against each other.
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function frameBox() {
  const bar = $('mmBar').getBoundingClientRect(), fp = document.querySelector('.mm-fighter').getBoundingClientRect(), W = innerWidth, H = innerHeight;
  // the top stays where the bar alone puts it; the stage preview pushes the bar down, so while it's up the box starts
  // to the right of that column instead of shrinking under it
  const side = document.querySelector('.mm-side').getBoundingClientRect(), prev = !$('mapPrev').hidden;
  // (placed by the bar's one-line height, so a long line that wraps doesn't push the box down: the bar stops short of it instead)
  // (on a narrow screen the box sits right under the bar, so there it still goes below the bar's full height)
  const mode = document.querySelector('.mm-panel').getBoundingClientRect();
  const left = Math.max(mode.right + 40, fp.left - fp.width * 0.5, prev ? side.right + 30 : 0);   // (out to the left, short of the Game mode panel)
  const room = left - 20 - side.left, beside = !prev && room >= 150;
  const k = bar.width / (barEl.offsetWidth || 1) || 1;   // (the menu is scaled up on big screens: screen px per CSS px)
  const maxW = beside ? room / k + 'px' : '';   // the bar ends just before the display box
  if (barEl.style.maxWidth !== maxW) barEl.style.maxWidth = maxW;
  const bcs = getComputedStyle(barEl), barH = !beside ? barEl.getBoundingClientRect().height : k * (parseFloat(bcs.lineHeight) + parseFloat(bcs.paddingTop) + parseFloat(bcs.paddingBottom) + parseFloat(bcs.borderTopWidth) + parseFloat(bcs.borderBottomWidth));
  const top = Math.max(side.top, 0) + barH + 30, bottom = fp.top - 30, right = fp.right, h = bottom - top;
  if (h < 90) { fbox.style.display = 'none'; camera.clearViewOffset(); camera.zoom = 1; camera.updateProjectionMatrix(); return; }
  Object.assign(fbox.style, { display: '', left: left + 'px', top: top + 'px', width: (right - left) + 'px', height: h + 'px', right: 'auto' });
  camera.clearViewOffset(); camera.zoom = 1; camera.aspect = W / H; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  _a.set(0, 0, 0).project(camera); _b.set(0, 2.4, 0).project(camera);   // (2.4 m fits the tallest win poses)
  camera.zoom = Math.min(3, (h - 16) / ((_b.y - _a.y) / 2 * H)); camera.updateProjectionMatrix();
  _a.set(0, 0, 0).project(camera);
  const fx = (_a.x + 1) / 2 * W, fy = (1 - _a.y) / 2 * H;
  camera.setViewOffset(W, H, fx - (left + (right - left) * 0.42), fy - (bottom - 10), W, H); camera.aspect = W / H; camera.updateProjectionMatrix();
}
function fboxFrame() {
  if (fbFor === S.charId) return; fbFor = S.charId;
  const st = fighterStats(); glyphs(fbHp, st.hp + 'H', 'dmg'); fbHp.setAttribute('aria-label', st.hp + ' HP');
  fbSpd.textContent = st.speed.toFixed(1); fbGun.textContent = st.gun || 'None'; fbGunBtn.disabled = !st.gun;
  if (!st.gun && S.wpnPreview) showWeapon(0);
}
function show() {
  if (shown) return; shown = true;
  look.bg = scene.background && scene.background.getHex(); look.fog = scene.fog && scene.fog.color.getHex();
  STAGE_G.visible = false; dRoot.visible = false;
  document.body.classList.add('menu');
  look.bgObj = scene.background; scene.background = null;   // see-through: the page's grid (css) behind the fighter
  if (scene.fog) scene.fog.color.setHex(0x040824);
   // (the fighter is framed into the display box each frame: frameBox)
  pose();
}
function hide() {
  if (!shown) return; shown = false;
  document.body.classList.remove('menu');
  camera.clearViewOffset(); camera.zoom = 1; camera.updateProjectionMatrix(); fbox.removeAttribute('style');
  if (S.wpnPreview) { S.wpnPreview = false; fbox.classList.remove('spin', 'grab'); spin.drag = null; withFighter(LOCAL, () => { FT.wpn = 0; FT.upC = null; }); for (const b of fbBtns) b.setAttribute('aria-pressed', String(b.dataset.w === '0')); }   // (into a match with the melee out)
  if (look.bgObj && !scene.background) scene.background = look.bgObj;   // (unless a map has set its own sky meanwhile)
  if (!S.arena) {   // (arena mode set its own look when it started)
    STAGE_G.visible = true;
    if (look.bg != null) scene.background.setHex(look.bg);
    if (look.fog != null) scene.fog.color.setHex(look.fog);
  }
  menuMusic(false);
}
// A new fighter (or skin) picked: start its win from the top
for (const b of document.querySelectorAll('[data-char]')) b.addEventListener('click', () => { const C = CHARS[b.dataset.char]; if (C && C.announce) narrate(C.announce); if (shown) pose(b.dataset.char); });
// Every frame while the menu is up: tick the fighter's win at 60 Hz, frame it on the right, keep the music going
export function menuFrame(dt) {
  const open = menuOpen();
  if (open && !shown) show(); else if (!open && shown) hide();
  menu3dFrame(dt, open); document.body.classList.toggle('mm3d', open && $('mmBg').style.display !== 'none');
  if (!open) return;
  fboxFrame();
  nameEl.textContent = (CHARS[S.charId] || {}).name || '';
  acc = Math.min(acc + dt, 0.1);
  while (acc >= 1 / 60) {
    acc -= 1 / 60;
    withFighter(LOCAL, () => {
      if (S.wpnPreview) previewWeapon();   // (its aim pose, kept up each tick)
      fighterTick(STILL);
      if (S.wpnPreview) { if (!spin.drag && !(spin.wait > 0 && spin.wait--)) spin.yaw += 0.008; FT.yaw = spin.yaw; }   // (about 13 s a turn)
      if (FT.f === 2) FT.winN = 1 + ((Math.random() * 3) | 0);   // (the clip picks one on its first frame; any of the three)
    });
  }
  const h = 2;   // one camera for every fighter, so they stand at their in-game sizes (Jigglypuff 1.01, DK 2.95)
  camera.position.set(-0.95 * h, 0.62 * h, 2.7 * h);
  camera.lookAt(-0.95 * h, 0.5 * h, 0);
  frameBox();
  menuMusic(true);
}
