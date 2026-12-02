// Character list: registers the six fighters into CHARS, in select order
import { DONNY_FA, DONNY_MOVES, DONNY_ROOTV, DONNY_SOUNDS } from './donny.js';
import { LOOKS } from '../fighter/poses.js';
import { SPARK_FA, SPARK_MOVES, SPARK_SOUNDS } from './spark.js';
import { BARON_FA, BARON_MOVES, BARON_ROOTV } from './baron.js';
import { GANNO_FA, GANNO_MOVES } from './ganno.js';
import { DAVE_FA, DAVE_MOVES, DAVE_ROOTV } from './dave.js';
import { CHARS, CHAR_IDS } from '../fighter/registry.js';
import { WINS } from './wins.js';
import { applyThrows, faFromAttr } from '../fighter/framedata.js';
import { recoveryMoves } from '../fighter/recovery.js';
import { DONNY_ATTR, DONNY_THROWS } from './donny-attrs.js';
import { SPARK_ATTR, SPARK_THROWS } from './spark-attrs.js';
import { BARON_ATTR, BARON_THROWS } from './baron-attrs.js';
import { DAVE_ATTR, DAVE_THROWS } from './dave-attrs.js';
import { GANNO_ATTR, GANNO_THROWS } from './ganno-attrs.js';
import { PLUTO_FA, PLUTO_MOVES, PLUTO_ROOTV, PLUTO_PROPS, PLUTO_GEAR, plutoCatch } from './pluto.js';
import { PLUTO_ATTR, PLUTO_THROWS } from './pluto-attrs.js';
import { DONNY_FD } from './donny-frames.js';
import { SPARK_FD } from './spark-frames.js';
import { BARON_FD } from './baron-frames.js';
import { DAVE_FD } from './dave-frames.js';
import { GANNO_FD } from './ganno-frames.js';
import { PLUTO_FD } from './pluto-frames.js';

// Heights (m) follow the user's size reference: each model's own height times its reference scale (Donny x0.97,
// Spark x0.96, Baron x1.15, Dave x1.25, Ganno x1.00), with the Baron kept at 1.85 m
Object.assign(CHARS, {
  donny: { name: 'Donny Domingo', fa: DONNY_FA, moves: DONNY_MOVES, look: LOOKS.donny, model: 'models/donny.glb', height: 2.02, scale: 1.17, anims: 'models/donny-anims.glb', rootV: DONNY_ROOTV, sounds: DONNY_SOUNDS, tint: [0xff8a1f, 0xd2611a] },
  spark: { name: 'Spark', fa: SPARK_FA, moves: SPARK_MOVES, look: LOOKS.spark, model: 'models/spark.glb', anims: 'models/spark-anims.glb', height: 1.56, sounds: SPARK_SOUNDS, tint: [0xffd23f, 0x2f6fd6] },
});
Object.assign(CHARS, {
  baron: { name: 'The Baron', fa: BARON_FA, moves: BARON_MOVES, look: LOOKS.baron, model: 'models/baron.glb', swordModel: 'models/baron-sword.glb', anims: 'models/baron-anims.glb', rootV: BARON_ROOTV, height: 1.85, sounds: { step: 'step light' }, tint: [0x6f8fe8, 0x24305e] },
  ganno: { name: 'Great Ape Ganno', fa: GANNO_FA, moves: GANNO_MOVES, look: LOOKS.ganno, scale: 1.72, model: 'models/ganno.glb', anims: 'models/ganno-anims.glb', height: 2.95, sounds: { step: 'step medium' }, tint: [0xf2c12e, 0x8a4b14] },
  dave: { name: 'Dave', fa: DAVE_FA, moves: DAVE_MOVES, scale: 0.97, model: 'models/dave.glb', anims: 'models/dave-anims.glb', rootV: DAVE_ROOTV, height: 1.67, sounds: { step: 'step light' }, tint: [0x35c29b, 0x3a3a52] },
  // left-handed: sword (and bow) in the left hand, so shots leave and the boomerang returns there
  pluto: { name: 'Boy From Pluto', fa: PLUTO_FA, moves: PLUTO_MOVES, model: 'models/pluto.glb', anims: 'models/pluto-anims.glb', rootV: PLUTO_ROOTV, props: PLUTO_PROPS, gear: PLUTO_GEAR, shotHand: 'fistL', itemHand: 'fistR', onRangCatch: plutoCatch, height: 1.8, sounds: { step: 'step light' }, tint: [0x4f9be8, 0x3a9a4a] },
});
// Skins: other models on the same rig and bones (the first entry is the usual model). A skin can also replace prop
// models with `parts: { 'models/<usual prop>.glb': 'models/<its own>.glb' }`: held props (Pluto's sword, shield, bow,
// hookshot...), thrown gear (arrows, boomerang, bombs) and the Baron's sword, each authored like the one it replaces.
// Two skins may share the body model and differ only in parts.
CHARS.donny.skins = [{ name: 'Classic', model: 'models/donny.glb' }, { name: 'Patriot', model: 'models/donny-skin2.glb' }];
CHARS.spark.skins = [{ name: 'Classic', model: 'models/spark.glb' }, { name: 'No shades', model: 'models/spark-skin2.glb' }];
{ const H = 'models/pluto human skin/model_skin9';
  CHARS.pluto.skins = [{ name: 'Classic', model: 'models/pluto.glb' }, { name: 'Human', model: H + '.glb', parts: {
    'models/pluto-sword.glb': H + '_sword.glb', 'models/pluto-sword-sheathed.glb': H + '_sword_sheathed.glb', 'models/pluto-bow.glb': H + '_bow.glb',
    'models/pluto-shield.glb': H + '_shield.glb', 'models/pluto-hookshot.glb': H + '_hookshot.glb', 'models/pluto-bomb.glb': H + '_bomb.glb',
    'models/pluto-boomerang.glb': H + '_boomerang.glb', 'models/pluto-arrow.glb': H + '_arrow.glb' } }]; }
CHAR_IDS.push(...Object.keys(CHARS));
for (const id of CHAR_IDS) CHARS[id].win = WINS[id];
// Character index (the files' skin numbers): 1 Donny, 2 Spark, 3 The Baron, 4 Dave, 5 Ganno, 6 Boy From Pluto. Each one's attributes file sets
// its movement, and its throws file its grabs and throws (fighter/framedata.js).
for (const [id, A, T, FD] of [['donny', DONNY_ATTR, DONNY_THROWS, DONNY_FD], ['spark', SPARK_ATTR, SPARK_THROWS, SPARK_FD], ['baron', BARON_ATTR, BARON_THROWS, BARON_FD], ['dave', DAVE_ATTR, DAVE_THROWS, DAVE_FD], ['ganno', GANNO_ATTR, GANNO_THROWS, GANNO_FD], ['pluto', PLUTO_ATTR, PLUTO_THROWS, PLUTO_FD]]) {
  CHARS[id].fa = faFromAttr(A, CHARS[id].fa); applyThrows(CHARS[id].moves, T);
  for (const [n, m] of Object.entries(recoveryMoves(FD))) CHARS[id].moves[n] = Object.assign(m, { name: n });   // get-up and ledge attacks
}
// Aerials land a little heavier (x1.25), so an L-cancel (which cuts it to a third) is worth going for
for (const c of Object.values(CHARS)) for (const m of new Set(Object.values(c.moves))) if (m.air && !m.special && m.landLag && !m.lagSet) { m.landLag = Math.round(m.landLag * 1.25); m.lagSet = true; }
