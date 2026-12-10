// Training's CPU picker, in the pause menu: choose a CPU's fighter and skin (or Random), add it (up to MAX_CPUS), remove any.
// Dummy: the CPU stands still and never attacks; it only recovers when knocked off.
// B in a match adds one as the picker is set (arena.js CPU_PICK).
import { S } from '../state.js';
import { NET } from '../net/net.js';
import { CHARS, CHAR_IDS, WIP_IDS } from '../fighter/registry.js';
import { skinUnlocked } from '../achievements.js';
import { arenaHooks } from '../core/input.js';
import { CPU_PICK, MAX_CPUS, addBot, cpuList, removeBot } from './arena.js';

const box = document.getElementById('gmCpu');
const opt = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
const skinName = (id, i) => ((CHARS[id].skins || [])[i] || {}).name || (i ? 'Skin ' + (i + 1) : 'Default');

box.innerHTML = '<h2>CPUs</h2><div class="cp-row"><label>Fighter <select id="cpChar"></select></label><label>Skin <select id="cpSkin"></select></label>'
  + '<label class="cp-dummy"><input id="cpDummy" type="checkbox"> Dummy</label><button id="cpAdd" type="button">Add CPU</button></div><ul id="cpList"></ul>';
const charSel = document.getElementById('cpChar'), skinSel = document.getElementById('cpSkin'), addBtn = document.getElementById('cpAdd'), dummyEl = document.getElementById('cpDummy'), listEl = document.getElementById('cpList');

function fillSkins() {
  const id = CPU_PICK.id;
  skinSel.textContent = ''; skinSel.append(opt('', 'Random'));
  if (id) (CHARS[id].skins || [{}]).forEach((s, i) => { if (skinUnlocked(s)) skinSel.append(opt(i, skinName(id, i))); });   // (locked achievement skins left out)
  skinSel.value = CPU_PICK.skin == null ? '' : String(CPU_PICK.skin);
  skinSel.disabled = !id;
}
function render() {
  const on = S.arena && !NET.on; box.hidden = !on; if (!on) return;
  if (!charSel.options.length) { charSel.append(opt('', 'Random')); for (const id of CHAR_IDS) if (!WIP_IDS.has(id)) charSel.append(opt(id, CHARS[id].name)); }
  charSel.value = CPU_PICK.id || ''; fillSkins(); dummyEl.checked = !!CPU_PICK.dummy;
  const L = cpuList();
  listEl.textContent = '';
  for (const c of L) {
    const li = document.createElement('li'), b = document.createElement('button');
    li.textContent = (c.dummy ? 'Dummy ' : 'CPU ') + c.slot + (c.name ? ' "' + c.name + '"' : '') + ': ' + CHARS[c.id].name + ' (' + skinName(c.id, c.skin) + ')';
    b.type = 'button'; b.textContent = 'Remove'; b.addEventListener('click', () => { removeBot(c.slot); render(); });
    li.append(b); listEl.append(li);
  }
  if (!L.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = 'No CPUs yet.'; listEl.append(li); }
  addBtn.disabled = L.length >= MAX_CPUS;
}
charSel.addEventListener('change', () => { CPU_PICK.id = charSel.value || null; CPU_PICK.skin = null; fillSkins(); });
dummyEl.addEventListener('change', () => { CPU_PICK.dummy = dummyEl.checked; });   // (B in a match adds one this way too)
skinSel.addEventListener('change', () => { CPU_PICK.skin = skinSel.value === '' ? null : +skinSel.value; });
addBtn.addEventListener('click', () => { addBot(); render(); });
for (const el of [charSel, skinSel]) el.addEventListener('keydown', e => e.stopPropagation());   // (arrow keys pick, not move the fighter)
arenaHooks.cpuMenu = render;
