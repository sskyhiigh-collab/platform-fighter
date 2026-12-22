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
import { CAPE_ANIM } from './mario-cape-anim.js';
import { SAMUS_FA, SAMUS_MOVES, SAMUS_ROOTV, samusBombJump, SAMUS_PARTS, chargeBall, cannonHum } from './samus.js';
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
import { MARIO_FA, MARIO_MOVES, MARIO_ROOTV } from './mario.js';
import { MARIO_ATTR, MARIO_THROWS } from './mario-attrs.js';
import { MARIO_FD } from './mario-frames.js';
import { GANONDORF_FA, GANONDORF_MOVES, GANONDORF_ROOTV, GANONDORF_PARTS, GANONDORF_PARTSEL, GANONDORF_SWORD_POSE, GANONDORF_FLOAT_POSE } from './ganondorf.js';
import { GANONDORF_ATTR, GANONDORF_THROWS } from './ganondorf-attrs.js';
import { GANONDORF_FD } from './ganondorf-frames.js';
import { NESS_FA, NESS_MOVES, NESS_ROOTV, NESS_PROPS } from './ness.js';
import { NESS_ATTR, NESS_THROWS } from './ness-attrs.js';
import { NESS_FD } from './ness-frames.js';
import { PEACH_FA, PEACH_MOVES, PEACH_ROOTV, PEACH_PARTS } from './peach.js';
import { PEACH_ATTR, PEACH_THROWS } from './peach-attrs.js';
import { PEACH_FD } from './peach-frames.js';
import { TURNIP_GLB, turnipFace, PULL_GLB, PULL_SCALE } from './peach-items.js';
import { peachFallSpecial, peachAir, parasolAt, parasolShown, toadShown, toadAt } from './peach-specials.js';
import { PEACH_TOAD_ANIM } from './peach-toad-anim.js';
import { PEACH_PARASOL_ANIM } from './peach-parasol-anim.js';
// item-anim rips in the list layout (bind: [{ t, r, s }] by joint, states: { k: { end, joints: [{ type: track }] } }) put
// into poseArticle's (rig.js: bind { joint: [t, r, s] }, joints { joint: tracks }). Drawn as they were, rig.js threw
// every frame the parasol or Toad showed and the frame was never drawn (the game froze).
const artAnim = A => Array.isArray(A.bind) ? { bind: Object.fromEntries(A.bind.map((b, i) => [i, [b.t, b.r, b.s]])),
  states: Object.fromEntries(Object.entries(A.states).map(([k, st]) => [k, { ...st, joints: Object.fromEntries(st.joints.map((j, i) => [i, j]).filter(([, j]) => Object.keys(j).length)) }])) } : A;
import { ACH_SKINS } from '../achievements-data.js';
import { SNAKE_FA, SNAKE_MOVES, SNAKE_ROOTV, SNAKE_PROPS } from './snake.js';
import { SNAKE_ATTR, SNAKE_THROWS } from './snake-attrs.js';
import { SNAKE_FD } from './snake-frames.js';
import { LITTLEMAC_FA, LITTLEMAC_MOVES, LITTLEMAC_ROOTV, macTick } from './littlemac.js';
import { LITTLEMAC_ATTR, LITTLEMAC_THROWS } from './littlemac-attrs.js';
import { LITTLEMAC_FD } from './littlemac-frames.js';
import { LITTLEMAC_ULT_FA, LITTLEMAC_ULT_MOVES, LITTLEMAC_ULT_ROOTV, macUltTick, macUltSounds } from './littlemac-ult.js';
import { LITTLEMAC_ULT_ATTR, LITTLEMAC_ULT_THROWS } from './littlemac-ult-attrs.js';
import { LITTLEMAC_ULT_FD } from './littlemac-ult-frames.js';
import { LITTLEMAC_ULT_HURT } from './littlemac-ult-hurt.js';
import { LITTLEMAC_ULT_SOUNDS } from './littlemac-ult-sounds.js';
import { HURT } from './hurtboxes.js';
import { LITTLEMAC_ULT_HOLD } from './littlemac-ult-hold.js';
import { INCINEROAR_FA, INCINEROAR_MOVES, INCINEROAR_ROOTV, incinTick, ultMoveSounds } from './incineroar.js';
import { INCINEROAR_ATTR, INCINEROAR_THROWS } from './incineroar-attrs.js';
import { INCINEROAR_FD } from './incineroar-frames.js';
import { INCINEROAR_HURT } from './incineroar-hurt.js';
import { INCINEROAR_SOUNDS } from './incineroar-sounds.js';
import { MEGAMAN_FA, MEGAMAN_MOVES, MEGAMAN_ROOTV, megaTick, megaSounds } from './megaman.js';
import { MEGAMAN_ATTR, MEGAMAN_THROWS } from './megaman-attrs.js';
import { MEGAMAN_FD } from './megaman-frames.js';
import { MEGAMAN_HURT } from './megaman-hurt.js';
import { MEGAMAN_SOUNDS } from './megaman-sounds.js';
import { HOLDS } from '../arena/holds.js';
import { IKE_FA, IKE_MOVES, IKE_ROOTV } from './ike.js';
import { IKE_ATTR, IKE_THROWS } from './ike-attrs.js';
import { IKE_FD } from './ike-frames.js';
import { GIGABOWSER_FA, GIGABOWSER_MOVES, GIGABOWSER_ROOTV } from './gigabowser.js';
import { GIGABOWSER_ATTR, GIGABOWSER_THROWS } from './gigabowser-attrs.js';
import { GIGABOWSER_FD } from './gigabowser-frames.js';

// Every fighter is Melee's own model, rig and motions, ripped from the user's files (the rip scripts: see HANDOFF.md).
// meleeBones: hitbox offsets are in the ripped bones' own axes. Heights (m) are each one's Melee height (mesh x the model
// scale in its common attributes), all on one scale: Fox's 16.5 units = 1.56 m
Object.assign(CHARS, {
  falcon: { name: 'Captain Falcon', fa: FALCON_FA, moves: FALCON_MOVES, look: LOOKS.falcon, model: 'models/falcon.glb', meleeBones: true, height: 2.02, scale: 1.17, anims: 'models/falcon-anims.glb', rootV: FALCON_ROOTV, sounds: FALCON_SOUNDS, tint: [0xff8a1f, 0xd2611a] },
  fox: { name: 'Fox', fa: FOX_FA, moves: FOX_MOVES, look: LOOKS.fox, model: 'models/fox.glb', anims: 'models/fox-anims.glb', meleeBones: true, height: 1.56, aimUp: 0.105,
    // his blaster in victory1 and victory2 (and their loops) only; victory3 (arms crossed) has none. The user's pick, from
    // looking at the poses (ftdemo.c's callbacks had suggested Win1 / Win3). At his own model's scale, as Win1's it_8026BAE8
    // Win1's own script (PlFx demo table +0xC) times it: Held Item Visibility off, on at frame 4, off at frame 90 (after
    // the spin, putting it away); Win1Wait leaves it off. Win2 and its waits keep it on. (Script frames are 1-based: t = f - 1)
    props: [{ model: 'models/fox-blaster.glb', bone: 'joint_67', article: 1, show: F => F.state === 'victory' && (F.winN === 2 || F.winN === 1 && F.f >= 3 && F.f < 89) }], sounds: FOX_SOUNDS, tint: [0xffd23f, 0x2f6fd6] },
});
Object.assign(CHARS, {
  marth: { name: 'Marth', fa: MARTH_FA, moves: MARTH_MOVES, look: LOOKS.marth, model: 'models/marth.glb', anims: 'models/marth-anims.glb', rootV: MARTH_ROOTV, meleeBones: true, height: 1.85, sounds: { step: 'step light' }, tint: [0x6f8fe8, 0x24305e] },
  dk: { name: 'Donkey Kong', fa: DK_FA, moves: DK_MOVES, look: LOOKS.dk, scale: 1.72, model: 'models/dk.glb', anims: 'models/dk-anims.glb', rootV: { center: { run: 0.35, dash: 0.6 } }, meleeBones: true, height: 2.95, sounds: { step: 'step medium' }, tint: [0xf2c12e, 0x8a4b14] },
  luigi: { name: 'Luigi', fa: LUIGI_FA, moves: LUIGI_MOVES, scale: 0.97, model: 'models/luigi.glb', anims: 'models/luigi-anims.glb', rootV: LUIGI_ROOTV, meleeBones: true, height: 1.67, sounds: { step: 'step light' }, tint: [0x35c29b, 0x3a3a52] },
  // left-handed: sword (and bow) in the left hand, so shots leave and the boomerang returns there. His sword, sheath and
  // shield are part of Melee's model (its motions show and hide them); the bow, hookshot and items are props
  pluto: { name: 'Link', upFix: { clips: ['nspecial_start_air', 'nspecial_loop_air', 'nspecial_end_air'], bones: { joint_17: [-0.00471, -0.23857, -0.01907, 0.97093], joint_19: [0.06231, 0.17492, -0.15108, 0.97093], joint_39: [-0.00655, -0.19283, -0.05619, 0.9796], joint_40: [0.00811, -0.08558, -0.00303, 0.99629], joint_51: [-0.08152, 0.22168, -0.03893, 0.97093], joint_69: [0.05851, 0.23107, -0.02203, 0.97093], joint_72: [0.06813, 0.22807, 0.02539, 0.97093] }, pos: { joint_19: [-0.2785, 0.0837, -0.0047], joint_39: [-0.1802, 0.013, 0.3667], joint_51: [-0.1108, -0.0425, 0.6794], joint_69: [-0.8482, 0.2844, -0.2789], joint_72: [-0.2682, 0.0851, -0.0449] } },   // the user's bow pose (Blender, start_air frame 26): head turned to the aim; the chest (joint_17) turned -27.7° about up, with the bones off joint_18 kept where they were
    fa: PLUTO_FA, moves: PLUTO_MOVES, model: 'models/pluto.glb', anims: 'models/pluto-anims.glb', rootV: PLUTO_ROOTV, props: PLUTO_PROPS, gear: PLUTO_GEAR, shotHand: 'fistL', itemHand: 'fistR', onRangCatch: plutoCatch, meleeBones: true, height: 1.84, sounds: { step: 'step light' }, tint: [0x4f9be8, 0x3a9a4a] },
});
// Jigglypuff: Melee's own model and motions (meleeBones: her hitbox offsets are in the ripped bones' own axes). Height:
// her mesh (11.33 units) x Melee's model scale for her (0.94), sized against Fox as in Melee (his 16.5 units = 1.56 m)
Object.assign(CHARS, {
  jigglypuff: { name: 'Jigglypuff', fa: JIGGLYPUFF_FA, moves: JIGGLYPUFF_MOVES, model: 'models/jigglypuff.glb', anims: 'models/jigglypuff-anims.glb', rootV: JIGGLYPUFF_ROOTV, meleeBones: true, height: 1.01, sfx: ['250064', '250067', '250070', '250073'], sounds: { step: 'step light' }, tint: [0xffb3d1, 0x3fa7c9] },
});
// Samus: Melee's own model and motions, like Jigglypuff. Height: her mesh x model scale (18.98 units) against Fox's 16.5 = 1.56 m.
// The cannon is her right arm, so her shots leave the right hand (shotHand).
Object.assign(CHARS, {
  samus: { name: 'Samus', fa: SAMUS_FA, moves: SAMUS_MOVES, model: 'models/samus.glb', anims: 'models/samus-anims.glb', rootV: SAMUS_ROOTV, meleeBones: true, height: 1.8, shotHand: 'fistR', onBombJump: samusBombJump, chargeBall, cannonHum, partStates: SAMUS_PARTS, gear: { cshot: 'models/samus-chargeshot.glb', missile: 'models/samus-missile.glb', sbomb: 'models/samus-bomb.glb' }, sounds: { step: 'step medium' }, tint: [0xe8752a, 0xd8c23a] },
});
// Falco, Sheik and Pikachu (2026-12-04): Melee's own models and motions, as Samus. Heights: mesh x model scale against Fox's
// 16.5 units = 1.56 m (Falco 19.55 units, Sheik 19.83, Pikachu 14.43 with his ears). Falco's laser is slower than Fox's
// (blaster shot velocity 5 against 7) and hits with the data's knockback (bolt.hit)
Object.assign(CHARS, {
  falco: { name: 'Falco', fa: FALCO_FA, moves: FALCO_MOVES, model: 'models/falco.glb', anims: 'models/falco-anims.glb', meleeBones: true, height: 1.85, bolt: { speed: 1.5 * 5 / 7, hit: true }, sounds: { step: 'step light' }, tint: [0x3f5fd8, 0xd23f3f] },
  sheik: { name: 'Sheik', fa: SHEIK_FA, moves: SHEIK_MOVES, model: 'models/sheik.glb', anims: 'models/sheik-anims.glb', rootV: SHEIK_ROOTV, meleeBones: true, height: 1.87, sounds: { step: 'step light' }, sfx: ['270134', '270140'], tint: [0x4a5fa8, 0xd8d0c0] },
  pikachu: { name: 'Pikachu', fa: PIKACHU_FA, moves: PIKACHU_MOVES, model: 'models/pikachu.glb', gear: { jolt: 'models/pikachu-jolt.glb', thunder: 'models/pikachu-thunder.glb' }, anims: 'models/pikachu-anims.glb', rootV: PIKACHU_ROOTV, meleeBones: true, sfx: ['240076'], height: 1.36, sounds: { step: 'step light' }, tint: [0xf5d22a, 0xc23a2a] },
  mario: { name: 'Mario', fa: MARIO_FA, moves: MARIO_MOVES, model: 'models/mario.glb', anims: 'models/mario-anims.glb', rootV: MARIO_ROOTV, meleeBones: true, height: 1.49,
    // his Cape (PlMr article 2, tools/melee-rip/mitem.py), held out on his right hand for the side special (its reflect: mario.js capeWindow)
    props: [{ model: 'models/mario-cape.glb', bone: 'joint_42', article: 1, show: F => (F.state === 'attack' || F.state === 'aerial') && /^sspecial/.test(F.moveName || ''),
      anim: { data: CAPE_ANIM, at: F => [/Air$/.test(F.moveName || '') ? 1 : 0, Math.max(0, (F.f | 0) - 1)] } }],   /* its own Melee motion (mario-cape-anim.js), ground or air, from the move's first frame */ sounds: { step: 'step light' }, tint: [0xd8382f, 0x3463d1] },
  ganondorf: { float: GANONDORF_FLOAT_POSE, runAnimK: 0.75, runAnimSwordK: 0.6, name: 'Ganondorf', fa: GANONDORF_FA, moves: GANONDORF_MOVES, model: 'models/ganondorf.glb', anims: 'models/ganondorf-anims.glb', rootV: GANONDORF_ROOTV, partGroups: GANONDORF_PARTS, partSel: GANONDORF_PARTSEL, swordPose: GANONDORF_SWORD_POSE, meleeBones: true, height: 2.27, sounds: { step: 'step medium' }, tint: [0x3a2a5a, 0xc8a040] },
  ness: { name: 'Ness', fa: NESS_FA, moves: NESS_MOVES, model: 'models/ness.glb', anims: 'models/ness-anims.glb', rootV: NESS_ROOTV, props: NESS_PROPS, tnJump: true, meleeBones: true, height: 1.37, sounds: { step: 'step light' }, tint: [0xd8382f, 0x3463d1] },
  peach: { name: 'Peach', fa: PEACH_FA, moves: PEACH_MOVES, model: 'models/peach.glb', anims: 'models/peach-anims.glb', rootV: PEACH_ROOTV, partGroups: PEACH_PARTS, meleeBones: true, height: 1.8,
    tnJump: true, onFallSpecial: peachFallSpecial, onAir: peachAir,   // (her double jump rises by its TransN, clips.js djRise; the parasol reopens, peach-specials.js)
    // her items in hand (PlPe.dat articles, all held at joint 109 as Melee's FtPart_109): the turnip (its face), the parasol, Toad
    props: [{ model: TURNIP_GLB, bone: 'joint_109', article: 1, show: F => F.veg > 0 && F.veg <= 8, look: (o, F) => turnipFace(o, F.veg - 1) },
      { model: 'models/peach-parasol.glb', bone: 'joint_109', article: 1, show: parasolShown, anim: { data: artAnim(PEACH_PARASOL_ANIM), at: parasolAt } },
      { model: 'models/peach-toad.glb', bone: 'joint_109', article: 1, show: toadShown, anim: { data: artAnim(PEACH_TOAD_ANIM), at: toadAt } },
      // the rare pulls in hand (ItCo.dat items 6, 7, 12, at their own scale): Bob-omb, Mr. Saturn, the Beam Sword
      ...[9, 10, 11].map(v => ({ model: PULL_GLB[v], bone: 'joint_109', article: PULL_SCALE[v], show: F => F.veg === v }))], sounds: { step: 'step light' }, tint: [0xf58fb5, 0xf0c419] },
});
// Snake, Little Mac and Ike (2026-12-14): the user's own m-ex mods (REX ports) from their modded Melee dump, each its
// mod's own model, motions, scripts and special code (snake.js, littlemac.js, ike.js). Heights: mesh x model scale against
// Fox's 16.5 units = 1.56 m (Snake 21.63 units, Little Mac 20.33, Ike 20.92)
Object.assign(CHARS, {
  snake: { name: 'Snake', fa: SNAKE_FA, moves: SNAKE_MOVES, model: 'models/snake.glb', anims: 'models/snake-anims.glb', rootV: SNAKE_ROOTV, props: SNAKE_PROPS, meleeBones: true, height: 2.05, sounds: { step: 'step medium' }, tint: [0x6b6b4a, 0x2f3a2a] },
  littlemac: { name: 'Little Mac', armedRun: 'walk_fast', fa: LITTLEMAC_FA, moves: LITTLEMAC_MOVES, model: 'models/littlemac.glb', anims: 'models/littlemac-anims.glb', rootV: LITTLEMAC_ROOTV, heldTick: macTick, meleeBones: true, height: 1.92, sounds: { step: 'step light' }, tint: [0x37a63a, 0x2a2a2a] },
  // Little Mac straight from Smash Ultimate (tools/ultimate-rip, littlemac-ult.js), beside the old port until the user
  // swaps them. Same height as the old port (a decimated copy of the same model: every height 1.27x, so the same scale).
  // meleeBones: the converter writes hitbox offsets for the engine's bone-axis swap
  'littlemac-ult': { name: 'Little Mac (Ultimate)', armedRun: 'walk_fast', fa: LITTLEMAC_ULT_FA, moves: LITTLEMAC_ULT_MOVES, model: 'models/littlemac-ult.glb', anims: 'models/littlemac-ult-anims.glb', rootV: LITTLEMAC_ULT_ROOTV, heldTick: macUltTick, meleeBones: true, height: 1.92, sounds: { step: 'step light' }, tint: [0x37a63a, 0x2a2a2a] },
  // Incineroar and Mega Man straight from Smash Ultimate (tools/ultimate-rip; incineroar.js, megaman.js). Heights at
  // Little Mac's scale (an Ultimate unit = 0.1144 m: his 16.79-unit model is 1.92 m): Incineroar 20.42 units, Mega Man 15.83
  incineroar: { name: 'Incineroar', fa: INCINEROAR_FA, moves: INCINEROAR_MOVES, model: 'models/incineroar.glb', anims: 'models/incineroar-anims.glb', rootV: INCINEROAR_ROOTV, heldTick: incinTick, meleeBones: true, height: 2.34, sounds: { step: 'step medium' }, tint: [0xc8302a, 0x2a2a2e] },
  megaman: { name: 'Mega Man', fa: MEGAMAN_FA, moves: MEGAMAN_MOVES, model: 'models/megaman.glb', anims: 'models/megaman-anims.glb', rootV: MEGAMAN_ROOTV, heldTick: megaTick, meleeBones: true, height: 1.81, sounds: { step: 'step light' }, tint: [0x2f7fe0, 0x5fd0f5] },
  ike: { name: 'Ike', fa: IKE_FA, moves: IKE_MOVES, model: 'models/ike.glb', anims: 'models/ike-anims.glb', rootV: IKE_ROOTV, meleeBones: true, height: 1.98, sounds: { step: 'step medium' }, tint: [0x3463d1, 0xd8382f] },
});
// Skins: Melee's own costumes for each fighter (CHARS[id].skins, set below from SKINS; entry 0 is the default). A skin can
// also replace prop models with `parts: { 'models/<usual prop>.glb': 'models/<its own>.glb' }`.
// Melee's costumes (the user's files; models/<id>-<code>.glb, ripped like the default): a swatch each in the picker
const COSTUME = { Re: ['Red', 0xd8382f], Bu: ['Blue', 0x3463d1], Gr: ['Green', 0x37a63a], Ye: ['Yellow', 0xf0c419], Wh: ['White', 0xf2f2f2], Bk: ['Black', 0x2a2a2a],
  La: ['Lavender', 0xa77ad8], Or: ['Orange', 0xf08a1c], Pi: ['Pink', 0xf58fb5], Aq: ['Aqua', 0x2fc7cf], Gy: ['Gray', 0x8a8a8a], Cy: ['Cyan', 0x31d6e8], Pr: ['Purple', 0x6b3c8e], Br: ['Brown', 0x7a5230] };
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
  mario: ['Aq', 'Bk', 'Bu', 'Gr', 'Wh', 'Ye'],
  ganondorf: ['Bu', 'Gr', 'La', 'Re', 'Wh', 'Ye'],
  ness: ['Bk', 'Bu', 'Gr', 'Pi', 'Ye'],
  peach: ['Bk', 'Bu', 'Gr', 'Re', 'Wh', 'Ye'],
  snake: ['Re', 'Bu', 'Gr', 'Br', 'Wh'],
  littlemac: ['Ye', 'Re', 'Bu', 'Bk'],
  ike: ['Bu', 'Re', 'Gr', 'Bk', 'Ye'],
};
// each costume's Melee stock icon (IfAll Stc_icns); Falcon Bk has none in this build's costume table, so stock-falcon-Bk.png is the default icon recoloured (white helmet, black crest)
const STOCK = (id, c) => 'textures/stock-' + id + '-' + c + '.png';
for (const [id, codes] of Object.entries(SKINS))
  CHARS[id].skins = [{ name: 'Default', code: 'Nr', model: CHARS[id].model, color: CHARS[id].tint[0], icon: STOCK(id, 'Nr') }, ...codes.map(c => ({ code: c, name: COSTUME[c][0], model: 'models/' + id + '-' + c + '.glb', color: COSTUME[c][1], icon: STOCK(id, c) }))];
CHARS['littlemac-ult'].skins = [{ name: 'Default', code: 'Nr', model: CHARS['littlemac-ult'].model, color: 0x37a63a, icon: STOCK('littlemac', 'Nr') }];   // (his other costumes: later)
CHARS.incineroar.skins = [{ name: 'Default', code: 'Nr', model: CHARS.incineroar.model, color: 0xc8302a, icon: null }];   // (his other costumes: later)
CHARS.megaman.skins = [{ name: 'Default', code: 'Nr', model: CHARS.megaman.model, color: 0x2f7fe0, icon: null }];
HURT.incineroar = INCINEROAR_HURT; HURT.megaman = MEGAMAN_HURT;   // Ultimate's own hurtboxes (u_hurt.py)
HURT['littlemac-ult'] = LITTLEMAC_ULT_HURT;   // Ultimate's own hurtboxes (vl.prc hit_data, tools/ultimate-rip/u_hurt.py)
HOLDS['littlemac-ult'] = { ...LITTLEMAC_ULT_HOLD, follow: { shoulders: 0.25, arms: ['ArmL', 'ArmR'], neck: 'Neck' } };   // the old port's dodgeball hold, retargeted to Ultimate's skeleton (tools/ultimate-rip/u_hold.py); follow: the chest rides on the idle's sway (arena.js posedHold)
// Achievement skins (achievements-data.js): after the costumes, picked only once the fighter's achievements are all done (ach: its fighter)
for (const [id, a] of Object.entries(ACH_SKINS)) if (CHARS[id] && CHARS[id].skins) CHARS[id].skins.push({ code: a.code, name: a.name, model: 'models/' + id + '-' + a.code + '.glb', color: a.color, icon: STOCK(id, a.code), ach: id });
// Each fighter's series emblem (Melee's HUD emblems, textures/emblem-*.png, tools/melee-rip/memblem.py): the domination icon
const EMBLEM = { incineroar: 'pokemon', falcon: 'fzero', dk: 'dk', fox: 'starfox', falco: 'starfox', luigi: 'mario', marth: 'fireemblem', pikachu: 'pokemon', jigglypuff: 'pokemon', mario: 'mario', peach: 'mario', ganondorf: 'zelda', ness: 'mother', samus: 'metroid', link: 'zelda', sheik: 'zelda', pluto: 'zelda', ike: 'fireemblem' };
for (const id in CHARS) if (EMBLEM[id]) CHARS[id].emblem = 'textures/emblem-' + EMBLEM[id] + '.png';
// Each fighter's victory fanfare (sounds/victory) and the narrator's line for its name (sounds/narrator)
for (const [id, v, n] of [['falcon', 'CptFalcon', 'falcon'], ['fox', 'StarFox', 'fox'], ['marth', 'FireEmblem', 'marth'], ['dk', 'DK', 'dk'], ['luigi', 'MushroomKingdom', 'luigi'], ['pluto', 'Zelda', 'link'], ['jigglypuff', 'Pokemon', 'jigglypuff'], ['samus', 'Samus', 'samus'], ['falco', 'StarFox', 'falco'], ['sheik', 'Zelda', 'sheik'], ['pikachu', 'Pokemon', 'pikachu'], ['mario', 'MushroomKingdom', 'mario'], ['ganondorf', 'Zelda', 'ganondorf'], ['peach', 'MushroomKingdom', 'peach'], ['ness', null, 'ness'], ['snake', null, null], ['littlemac', null, null], ['littlemac-ult', null, null], ['incineroar', 'Pokemon', null], ['megaman', null, null], ['ike', 'FireEmblem', null]])
  Object.assign(CHARS[id], { victory: v ? 'victory/' + v + 'ThemeMelee.ogg' : null, announce: n });   // (Ness: no EarthBound fanfare file yet)
// Giga Bowser (2026-12-20): the Primid Horde's fake-out boss only (arena/horde-boss.js), kept out of CHAR_IDS (no menu
// button, no bot rotation, no V cycling). Height: his mesh x model scale (37 x 1.5 = 55.5 units) against Fox's 16.5 = 1.56 m.
// noBotSpec: his CPU leaves specials alone (the boss code calls Bowser Bomb itself); botReach: arena.js botInput's melee
// distances x this (a 5 m giant swings from further off)
CHARS.gigabowser = { name: 'Giga Bowser', fa: GIGABOWSER_FA, moves: GIGABOWSER_MOVES, model: 'models/gigabowser.glb', anims: 'models/gigabowser-anims.glb', rootV: GIGABOWSER_ROOTV, meleeBones: true, height: 5.25, noBotSpec: true, noLod: true, botReach: 2.4, sounds: { step: 'step medium' }, tint: [0x5a3a7a, 0xd8382f] };
CHARS.gigabowser.skins = [{ name: 'Default', code: 'Nr', model: CHARS.gigabowser.model, color: 0x5a3a7a, icon: null }];
// Melee's own voice and move sounds (melee-sounds.js) replace the older sound sets; footsteps stay
for (const [id, t] of Object.entries(MELEE_SOUNDS)) CHARS[id].sounds = { step: (CHARS[id].sounds || {}).step, extra: CHARS[id].sfx, ...t };
CHARS['littlemac-ult'].sounds = { step: CHARS['littlemac-ult'].sounds.step, ...macUltSounds(LITTLEMAC_ULT_SOUNDS) };
CHARS.incineroar.sounds = { step: CHARS.incineroar.sounds.step, ...ultMoveSounds(INCINEROAR_SOUNDS, INCINEROAR_MOVES) };
CHARS.megaman.sounds = { step: CHARS.megaman.sounds.step, ...megaSounds(MEGAMAN_SOUNDS) };   // Ultimate's own sounds (tools/ultimate-rip/u_sounds.py)
CHARS.ganondorf.sounds.grunt = CHARS.ganondorf.sounds.smash;   // his attack grunts: Melee's own attack voices (the smash set), on moves whose script has none (sounds.js)
CHAR_IDS.push(...Object.keys(CHARS).filter(id => id !== 'gigabowser'));
for (const id of CHAR_IDS) CHARS[id].win = WINS[id];
// Character index (the files' skin numbers): 1 Captain Falcon, 2 Fox, 3 Marth, 4 Luigi, 5 Donkey Kong, 6 Link, 7 Jigglypuff, 8 Samus, 9 Falco, 10 Sheik, 11 Pikachu, 12 Mario, 13 Ganondorf, 14 Ness, 15 Peach. Each one's attributes file sets
// its movement, and its throws file its grabs and throws (fighter/framedata.js).
for (const [id, A, T, FD] of [['falcon', FALCON_ATTR, FALCON_THROWS, FALCON_FD], ['fox', FOX_ATTR, FOX_THROWS, FOX_FD], ['marth', MARTH_ATTR, MARTH_THROWS, MARTH_FD], ['luigi', LUIGI_ATTR, LUIGI_THROWS, LUIGI_FD], ['dk', DK_ATTR, DK_THROWS, DK_FD], ['pluto', PLUTO_ATTR, PLUTO_THROWS, PLUTO_FD], ['jigglypuff', JIGGLYPUFF_ATTR, JIGGLYPUFF_THROWS, JIGGLYPUFF_FD], ['samus', SAMUS_ATTR, SAMUS_THROWS, SAMUS_FD], ['falco', FALCO_ATTR, FALCO_THROWS, FALCO_FD], ['sheik', SHEIK_ATTR, SHEIK_THROWS, SHEIK_FD], ['pikachu', PIKACHU_ATTR, PIKACHU_THROWS, PIKACHU_FD], ['mario', MARIO_ATTR, MARIO_THROWS, MARIO_FD], ['ganondorf', GANONDORF_ATTR, GANONDORF_THROWS, GANONDORF_FD], ['ness', NESS_ATTR, NESS_THROWS, NESS_FD], ['peach', PEACH_ATTR, PEACH_THROWS, PEACH_FD], ['snake', SNAKE_ATTR, SNAKE_THROWS, SNAKE_FD], ['littlemac', LITTLEMAC_ATTR, LITTLEMAC_THROWS, LITTLEMAC_FD], ['littlemac-ult', LITTLEMAC_ULT_ATTR, LITTLEMAC_ULT_THROWS, LITTLEMAC_ULT_FD], ['incineroar', INCINEROAR_ATTR, INCINEROAR_THROWS, INCINEROAR_FD], ['megaman', MEGAMAN_ATTR, MEGAMAN_THROWS, MEGAMAN_FD], ['ike', IKE_ATTR, IKE_THROWS, IKE_FD]]) {
  CHARS[id].fa = faFromAttr(A, CHARS[id].fa); applyThrows(CHARS[id].moves, T);
  for (const [n, m] of Object.entries(recoveryMoves(FD))) CHARS[id].moves[n] = Object.assign(m, { name: n });   // get-up and ledge attacks
}
CHARS.gigabowser.fa = faFromAttr(GIGABOWSER_ATTR, CHARS.gigabowser.fa); applyThrows(CHARS.gigabowser.moves, GIGABOWSER_THROWS);
for (const [n, m] of Object.entries(recoveryMoves(GIGABOWSER_FD))) CHARS.gigabowser.moves[n] = Object.assign(m, { name: n });
{ const J = CHARS.jigglypuff.fa; J.airAccel *= J.airCtl; J.airMax *= J.airCtl; }   // her rebalanced air control (platform modes)
// Aerials land a little heavier (x1.25), so an L-cancel (which cuts it to a third) is worth going for
for (const c of Object.values(CHARS)) for (const m of new Set(Object.values(c.moves))) if (m.air && !m.special && m.landLag && !m.lagSet) { m.landLag = Math.round(m.landLag * 1.25); m.lagSet = true; }
