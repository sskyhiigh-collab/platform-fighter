// Character list: registers the six fighters into CHARS, in select order
import { FALCON_FA, FALCON_MOVES, FALCON_ROOTV, FALCON_SOUNDS } from './falcon.js';
import { LOOKS } from '../fighter/poses.js';
import { MELEE_SOUNDS } from './melee-sounds.js';
import { FOX_FA, FOX_MOVES, FOX_SOUNDS } from './fox.js';
import { MARTH_FA, MARTH_MOVES, MARTH_ROOTV } from './marth.js';
import { DK_FA, DK_MOVES } from './dk.js';
import { LUIGI_FA, LUIGI_MOVES, LUIGI_ROOTV } from './luigi.js';
import { CHARS, CHAR_IDS } from '../fighter/registry.js';
import { WINS } from './wins.js';
import { applyThrows, faFromAttr } from '../fighter/framedata.js';
import { recoveryMoves } from '../fighter/recovery.js';
import { FALCON_ATTR, FALCON_THROWS } from './falcon-attrs.js';
import { FOX_ATTR, FOX_THROWS } from './fox-attrs.js';
import { MARTH_ATTR, MARTH_THROWS } from './marth-attrs.js';
import { LUIGI_ATTR, LUIGI_THROWS } from './luigi-attrs.js';
import { DK_ATTR, DK_THROWS } from './dk-attrs.js';
import { PLUTO_FA, PLUTO_MOVES, PLUTO_ROOTV, PLUTO_PROPS, PLUTO_GEAR, plutoCatch } from './pluto.js';
import { PLUTO_ATTR, PLUTO_THROWS } from './pluto-attrs.js';
import { FALCON_FD } from './falcon-frames.js';
import { FOX_FD } from './fox-frames.js';
import { MARTH_FD } from './marth-frames.js';
import { LUIGI_FD } from './luigi-frames.js';
import { DK_FD } from './dk-frames.js';
import { PLUTO_FD } from './pluto-frames.js';
import { JIGGLYPUFF_FA, JIGGLYPUFF_MOVES, JIGGLYPUFF_ROOTV } from './jigglypuff.js';
import { JIGGLYPUFF_ATTR, JIGGLYPUFF_THROWS } from './jigglypuff-attrs.js';
import { JIGGLYPUFF_FD } from './jigglypuff-frames.js';
import { SAMUS_FA, SAMUS_MOVES, SAMUS_ROOTV, samusBombJump, SAMUS_PARTS } from './samus.js';
import { SAMUS_ATTR, SAMUS_THROWS } from './samus-attrs.js';
import { SAMUS_FD } from './samus-frames.js';
import { FALCO_FA, FALCO_MOVES } from './falco.js';
import { FALCO_ATTR, FALCO_THROWS } from './falco-attrs.js';
import { FALCO_FD } from './falco-frames.js';
import { SHEIK_FA, SHEIK_MOVES, SHEIK_ROOTV } from './sheik.js';
import { SHEIK_ATTR, SHEIK_THROWS } from './sheik-attrs.js';
import { SHEIK_FD } from './sheik-frames.js';
import { PIKACHU_FA, PIKACHU_MOVES, PIKACHU_ROOTV } from './pikachu.js';
import { PIKACHU_ATTR, PIKACHU_THROWS } from './pikachu-attrs.js';
import { PIKACHU_FD } from './pikachu-frames.js';

// Every fighter is Melee's own model, rig and motions, ripped from the user's files (the rip scripts: see HANDOFF.md).
// meleeBones: hitbox offsets are in the ripped bones' own axes. Heights (m) are each one's Melee height (mesh x the model
// scale in its common attributes), all on one scale: Fox's 16.5 units = 1.56 m
Object.assign(CHARS, {
  falcon: { name: 'Captain Falcon', fa: FALCON_FA, moves: FALCON_MOVES, look: LOOKS.falcon, model: 'models/falcon.glb', meleeBones: true, height: 2.02, scale: 1.17, anims: 'models/falcon-anims.glb', rootV: FALCON_ROOTV, sounds: FALCON_SOUNDS, tint: [0xff8a1f, 0xd2611a] },
  fox: { name: 'Fox', fa: FOX_FA, moves: FOX_MOVES, look: LOOKS.fox, model: 'models/fox.glb', anims: 'models/fox-anims.glb', meleeBones: true, height: 1.56, sounds: FOX_SOUNDS, tint: [0xffd23f, 0x2f6fd6] },
});
Object.assign(CHARS, {
  marth: { name: 'Marth', fa: MARTH_FA, moves: MARTH_MOVES, look: LOOKS.marth, model: 'models/marth.glb', anims: 'models/marth-anims.glb', rootV: MARTH_ROOTV, meleeBones: true, height: 1.85, sounds: { step: 'step light' }, tint: [0x6f8fe8, 0x24305e] },
  dk: { name: 'Donkey Kong', fa: DK_FA, moves: DK_MOVES, look: LOOKS.dk, scale: 1.72, model: 'models/dk.glb', anims: 'models/dk-anims.glb', rootV: { center: { run: 0.35, dash: 0.6 } }, meleeBones: true, height: 2.95, sounds: { step: 'step medium' }, tint: [0xf2c12e, 0x8a4b14] },
  luigi: { name: 'Luigi', fa: LUIGI_FA, moves: LUIGI_MOVES, scale: 0.97, model: 'models/luigi.glb', anims: 'models/luigi-anims.glb', rootV: LUIGI_ROOTV, meleeBones: true, height: 1.67, sounds: { step: 'step light' }, tint: [0x35c29b, 0x3a3a52] },
  // left-handed: sword (and bow) in the left hand, so shots leave and the boomerang returns there. His sword, sheath and
  // shield are part of Melee's model (its motions show and hide them); the bow, hookshot and items are props
  pluto: { name: 'Link', fa: PLUTO_FA, moves: PLUTO_MOVES, model: 'models/pluto.glb', anims: 'models/pluto-anims.glb', rootV: PLUTO_ROOTV, props: PLUTO_PROPS, gear: PLUTO_GEAR, shotHand: 'fistL', itemHand: 'fistR', onRangCatch: plutoCatch, meleeBones: true, height: 1.84, sounds: { step: 'step light' }, tint: [0x4f9be8, 0x3a9a4a] },
});
// Jigglypuff: Melee's own model and motions (meleeBones: her hitbox offsets are in the ripped bones' own axes). Height:
// her mesh (11.33 units) x Melee's model scale for her (0.94), sized against Fox as in Melee (his 16.5 units = 1.56 m)
Object.assign(CHARS, {
  jigglypuff: { name: 'Jigglypuff', fa: JIGGLYPUFF_FA, moves: JIGGLYPUFF_MOVES, model: 'models/jigglypuff.glb', anims: 'models/jigglypuff-anims.glb', rootV: JIGGLYPUFF_ROOTV, meleeBones: true, height: 1.01, sfx: ['250064', '250067', '250070', '250073'], sounds: { step: 'step light' }, tint: [0xffb3d1, 0x3fa7c9] },
});
// Samus: Melee's own model and motions, like Jigglypuff. Height: her mesh x model scale (18.98 units) against Fox's 16.5 = 1.56 m.
// The cannon is her right arm, so her shots leave the right hand (shotHand).
Object.assign(CHARS, {
  samus: { name: 'Samus', fa: SAMUS_FA, moves: SAMUS_MOVES, model: 'models/samus.glb', anims: 'models/samus-anims.glb', rootV: SAMUS_ROOTV, meleeBones: true, height: 1.8, shotHand: 'fistR', onBombJump: samusBombJump, partStates: SAMUS_PARTS, gear: { cshot: 'models/samus-chargeshot.glb', missile: 'models/samus-missile.glb', sbomb: 'models/samus-bomb.glb' }, sounds: { step: 'step medium' }, tint: [0xe8752a, 0xd8c23a] },
});
// Falco, Sheik and Pikachu (2026-12-04): Melee's own models and motions, as Samus. Heights: mesh x model scale against Fox's
// 16.5 units = 1.56 m (Falco 19.55 units, Sheik 19.83, Pikachu 14.43 with his ears). Falco's laser is slower than Fox's
// (blaster shot velocity 5 against 7) and hits with the data's knockback (bolt.hit)
Object.assign(CHARS, {
  falco: { name: 'Falco', fa: FALCO_FA, moves: FALCO_MOVES, model: 'models/falco.glb', anims: 'models/falco-anims.glb', meleeBones: true, height: 1.85, bolt: { speed: 1.5 * 5 / 7, hit: true }, sounds: { step: 'step light' }, tint: [0x3f5fd8, 0xd23f3f] },
  sheik: { name: 'Sheik', fa: SHEIK_FA, moves: SHEIK_MOVES, model: 'models/sheik.glb', anims: 'models/sheik-anims.glb', rootV: SHEIK_ROOTV, meleeBones: true, height: 1.87, sounds: { step: 'step light' }, sfx: ['270134', '270140'], tint: [0x4a5fa8, 0xd8d0c0] },
  pikachu: { name: 'Pikachu', fa: PIKACHU_FA, moves: PIKACHU_MOVES, model: 'models/pikachu.glb', anims: 'models/pikachu-anims.glb', rootV: PIKACHU_ROOTV, meleeBones: true, sfx: ['240076'], height: 1.36, sounds: { step: 'step light' }, tint: [0xf5d22a, 0xc23a2a] },
});
// Skins: Melee's own costumes for each fighter (CHARS[id].skins, set below from SKINS; entry 0 is the default). A skin can
// also replace prop models with `parts: { 'models/<usual prop>.glb': 'models/<its own>.glb' }`.
// Melee's costumes (the user's files; models/<id>-<code>.glb, ripped like the default): a swatch each in the picker
const COSTUME = { Re: ['Red', 0xd8382f], Bu: ['Blue', 0x3463d1], Gr: ['Green', 0x37a63a], Ye: ['Yellow', 0xf0c419], Wh: ['White', 0xf2f2f2], Bk: ['Black', 0x2a2a2a],
  La: ['Lavender', 0xa77ad8], Or: ['Orange', 0xf08a1c], Pi: ['Pink', 0xf58fb5], Aq: ['Aqua', 0x2fc7cf], Gy: ['Gray', 0x8a8a8a], Cy: ['Cyan', 0x31d6e8], Pr: ['Purple', 0x6b3c8e] };
const SKINS = {
  dk: ['Bk', 'Bu', 'Gr', 'Re', 'Wh', 'Ye'],
  falcon: ['Aq', 'Bk', 'Bu', 'Gr', 'Gy', 'Re', 'Wh', 'Ye'],
  fox: ['Gr', 'La', 'Or', 'Pr', 'Ye'],
  jigglypuff: ['Bu', 'Gr', 'La', 'Re', 'Wh', 'Ye'],
  luigi: ['Aq', 'La', 'Pi', 'Wh', 'Ye'],
  marth: ['Bk', 'Gr', 'La', 'Re', 'Wh', 'Ye'],
  pluto: ['Bk', 'Bu', 'Cy', 'Re', 'Wh', 'Ye'],
  samus: ['Aq', 'Bk', 'Gr', 'La', 'Pi', 'Wh'],
  falco: ['Bu', 'Gr', 'Or', 'Pi', 'Re'],
  sheik: ['Bk', 'Bu', 'Gr', 'Re', 'Wh', 'Ye'],
  pikachu: ['Bk', 'Bu', 'Gr', 'Re', 'Wh'],
};
// each costume's Melee stock icon (IfAll Stc_icns); Falcon Bk has none in this build's costume table, so it keeps a colour swatch
const STOCK = (id, c) => id === 'falcon' && c === 'Bk' ? null : 'textures/stock-' + id + '-' + c + '.png';
for (const [id, codes] of Object.entries(SKINS))
  CHARS[id].skins = [{ name: 'Default', model: CHARS[id].model, color: CHARS[id].tint[0], icon: STOCK(id, 'Nr') }, ...codes.map(c => ({ name: COSTUME[c][0], model: 'models/' + id + '-' + c + '.glb', color: COSTUME[c][1], icon: STOCK(id, c) }))];
// Each fighter's series emblem (Melee's HUD emblems, textures/emblem-*.png, tools/melee-rip/memblem.py): the domination icon
const EMBLEM = { falcon: 'fzero', dk: 'dk', fox: 'starfox', falco: 'starfox', luigi: 'mario', marth: 'fireemblem', pikachu: 'pokemon', jigglypuff: 'pokemon', samus: 'metroid', link: 'zelda', sheik: 'zelda', pluto: 'zelda' };
for (const id in CHARS) if (EMBLEM[id]) CHARS[id].emblem = 'textures/emblem-' + EMBLEM[id] + '.png';
// Each fighter's victory fanfare (sounds/victory) and the narrator's line for its name (sounds/narrator)
for (const [id, v, n] of [['falcon', 'CptFalcon', 'falcon'], ['fox', 'StarFox', 'fox'], ['marth', 'FireEmblem', 'marth'], ['dk', 'DK', 'dk'], ['luigi', 'MushroomKingdom', 'luigi'], ['pluto', 'Zelda', 'link'], ['jigglypuff', 'Pokemon', 'jigglypuff'], ['samus', 'Samus', 'samus'], ['falco', 'StarFox', 'falco'], ['sheik', 'Zelda', 'sheik'], ['pikachu', 'Pokemon', 'pikachu']])
  Object.assign(CHARS[id], { victory: 'victory/' + v + 'ThemeMelee.ogg', announce: n });
// Melee's own voice and move sounds (melee-sounds.js) replace the older sound sets; footsteps stay
for (const [id, t] of Object.entries(MELEE_SOUNDS)) CHARS[id].sounds = { step: (CHARS[id].sounds || {}).step, extra: CHARS[id].sfx, ...t };
CHAR_IDS.push(...Object.keys(CHARS));
for (const id of CHAR_IDS) CHARS[id].win = WINS[id];
// Character index (the files' skin numbers): 1 Captain Falcon, 2 Fox, 3 Marth, 4 Luigi, 5 Donkey Kong, 6 Link, 7 Jigglypuff, 8 Samus, 9 Falco, 10 Sheik, 11 Pikachu. Each one's attributes file sets
// its movement, and its throws file its grabs and throws (fighter/framedata.js).
for (const [id, A, T, FD] of [['falcon', FALCON_ATTR, FALCON_THROWS, FALCON_FD], ['fox', FOX_ATTR, FOX_THROWS, FOX_FD], ['marth', MARTH_ATTR, MARTH_THROWS, MARTH_FD], ['luigi', LUIGI_ATTR, LUIGI_THROWS, LUIGI_FD], ['dk', DK_ATTR, DK_THROWS, DK_FD], ['pluto', PLUTO_ATTR, PLUTO_THROWS, PLUTO_FD], ['jigglypuff', JIGGLYPUFF_ATTR, JIGGLYPUFF_THROWS, JIGGLYPUFF_FD], ['samus', SAMUS_ATTR, SAMUS_THROWS, SAMUS_FD], ['falco', FALCO_ATTR, FALCO_THROWS, FALCO_FD], ['sheik', SHEIK_ATTR, SHEIK_THROWS, SHEIK_FD], ['pikachu', PIKACHU_ATTR, PIKACHU_THROWS, PIKACHU_FD]]) {
  CHARS[id].fa = faFromAttr(A, CHARS[id].fa); applyThrows(CHARS[id].moves, T);
  for (const [n, m] of Object.entries(recoveryMoves(FD))) CHARS[id].moves[n] = Object.assign(m, { name: n });   // get-up and ledge attacks
}
// Aerials land a little heavier (x1.25), so an L-cancel (which cuts it to a third) is worth going for
for (const c of Object.values(CHARS)) for (const m of new Set(Object.values(c.moves))) if (m.air && !m.special && m.landLag && !m.lagSet) { m.landLag = Math.round(m.landLag * 1.25); m.lagSet = true; }
