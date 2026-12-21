// Corneria City, Star Fox Assault's VS map, loaded whole: models/arena/sfa-corneria-city.glb is the disc's
// nud_pack_01.pac with tex_pack_01.nut (the VS build of mission 7's city: BUILD_VS and the rest), exported by
// tools/sfa-rip/sfa2glb.py at SFA's own scale (1 unit = 1 m; the playable city is about 500 m across, the sea and sky
// round it reach 2 km). Its spawn tables are the disc's _vs_A05.bin (HANDOFF "Star Fox Assault import").
// Drawn unlit, as the GameCube draws it: the lighting is baked into the vertex colours. The model's own meshes are the
// collision (all but the sky, the sea and the blended shadow overlays).
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { addMeshCollider, buildCollision } from '../world/collision.js';
import { cityLampsFrame, lightCity } from './corneria-look.js';
import { brighten, loadGlb } from '../fighter/rig.js';

const O = new THREE.Vector3(-1500, 0, 0);
// _vs_A05.bin: section 0, the 12 player spawns (x, y, z in SFA units)
const SPAWNS = [[0.1, 1.2, 64.6], [-66.3, 1.2, 0], [0.1, 2, -66.6], [67, 1.2, 0], [-90, 1.2, -15], [45.7, 1.2, 58.7], [70, 1.2, -18.3],
  [80.5, 1.2, 100.2], [-36.5, 0.8, 131.8], [-33.7, 7.8, -71.6], [0, 15.9, -16], [12.5, 1.2, -90]];
// sections 6 and 8: 24 item spots (the weapon pickups' places); section 4: 8 spots with a facing (degrees), for vehicles
export const CORNERIA_ITEMS = [[-28.1, 16.1, 75.8], [99.4, 10.6, 29.1], [-90, 1.2, 30], [-117.7, 4.8, -40.4], [-66.4, 7.8, -41.1], [19, -3.7, 0.1],
  [0, -3.3, 27.3], [-52.6, 1.8, -57], [0, 1.2, 58.6], [0, 1.2, -62.5], [0, -3.3, -27.3], [56.1, 1.8, -66.7], [16.2, -3.7, 45.3], [-115.7, 1, -161.4],
  [-19.5, 1, -114.4], [-133.4, 17.8, -19.6], [120, 4.1, -119.7], [-36, 16.1, 75.5], [0, 0.8, 143.8], [-60, 4.2, 150], [36.9, 0.8, -60.7],
  [59.9, 4.1, 150], [-90, 0.8, 65.3], [-19, -3.7, 0.1]];
export const CORNERIA_VEHICLES = [[0, 17.4, 0, 0], [100.9, 1.2, 100, 270], [-34.4, 7.8, -60.4, 0], [70, 1.2, -29.8, 180], [-45.4, 0.8, 131.8, 90],
  [53.2, 1.2, 47.6, 222], [0, 1.2, -90, 90], [-90, 1.2, 0, 0]];

export const CORNERIA = { id: 'corneria', name: 'Corneria City', o: O, group: new THREE.Group(), spawns: [], pads: [], packs: [], hills: [], bases: [],
  teamSpawns: [[], []], killY: -40, half: 260, built: false,
  // world.js: the item spots carry SFA's five guns in turn (respawning after 20 s); no runes, citizens or props here
  world: true, runes: [], weapons: [], vehicles: [], npcNodes: [], npcLinks: [], props: [],
  look: { bg: 0x8fb4e0, fog: 0x9fc0e4, near: 400, far: 2600, camFar: 4800, sun: 0xffffff, sunI: 0.9, hemiSky: 0xcfe4ff, hemiGround: 0x60666e, hemiI: 0.8, fill: 0x9fb8e0, fillI: 0.3, shadowR: 14, shadowMap: 4096 } };   // (shadowR: the live shadow covers 28 m round the camera, the fighters' and vehicles': arena.js)
const G = CORNERIA.group;
for (const [x, y, z] of SPAWNS) CORNERIA.spawns.push(new THREE.Vector3(O.x + x, O.y + y, O.z + z));
const PICKS = ['sfaBlaster', 'sfaMachineGun', 'sfaGatling', 'sfaSniper', 'sfaHoming'];
CORNERIA_ITEMS.forEach(([x, y, z], i) => CORNERIA.weapons.push({ id: PICKS[i % PICKS.length], at: new THREE.Vector3(O.x + x, O.y + y, O.z + z), respawn: 1200 }));

// The model loads as soon as this module does (so it's ready by the first match here); its collision goes in once
// both it and the map are in place
let model = null;
const SCROLL = new Map();   // the scrolling textures (signs, chevrons, holograms, clouds): { tex, u, v }
CORNERIA.frame = t => { for (const S of SCROLL.values()) S.tex.offset.set((S.u * t) % 1, (S.v * t) % 1); cityLampsFrame(G, t); };   // (map.js arenaMapFrame, t in seconds)
loadGlb('models/arena/sfa-corneria-city.glb', g => { model = g.scene; if (CORNERIA.built) place(); }, e => console.warn('sfa-corneria-city.glb not loaded', e));
function place() {
  G.add(model); G.updateMatrixWorld(true);
  // the disc's shiny surfaces: a reflection layer (extras.env) drawn over a mesh marks the layer under it as glossy
  // (corneria-look.js's surface classes: glass and polished panels)
  model.traverse(o => { if (o.isMesh && o.material.userData.env && o.parent) for (const s of o.parent.children) if (s.isMesh && !s.material.userData.env) s.userData.glossy = true; });
  model.traverse(o => {
    if (!o.isMesh) return;
    const s = (o.userData.sphere || (o.parent && o.parent.userData.sphere)) || [0, 0, 0, 0], y = o.material;
    let blend = y.transparent; const sky = s[3] > 600, upper = y.userData.layer > 0;   // (sky: the sky walls and dome, the sea; upper: a texture layer drawn over the one below)
    // a lone blended layer (01000008): hidden only when its texture has no clear pixels at all (alpha 30-250 throughout:
    // the cloud-shadow and sky-cloud overlays, their GX blend not decoded). Opaque ones (amin 255: roof caps, panels) are
    // plain surfaces, and ones with clear pixels (trees, grass, decals) draw blended as they are.
    const lone = !upper && /^0[12]0[02]0008/.test(y.userData.bm || ''), amin = y.userData.amin;
    if (lone && !(amin === 0 || amin === 255)) { o.visible = false; return; }
    if (lone && amin === 255) { y.transparent = false; blend = false; }
    const opt = { color: y.color, vertexColors: y.vertexColors, transparent: blend, depthWrite: !blend, alphaTest: y.alphaTest, side: THREE.DoubleSide,
      fog: !sky, polygonOffset: blend || upper, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };
    // blend bytes 01000f08: additive (the neon rings, sign glows and lights: opaque textures on black)
    if (y.userData.bm === '01000f08') Object.assign(opt, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    // a reflection layer (extras.env): GX sphere-maps it from the normals, as a matcap does
    // a scrolling layer (extras.scroll: the disc's UV-scroll speeds, repeats a second): its own copy of the texture,
    // shared by every layer with the same texture and speeds, moved in CORNERIA.frame
    let map = y.map;
    const sc = y.userData.scroll;
    if (sc && map && !y.userData.env) {
      const k = map.uuid + ':' + sc.join(',');
      map = SCROLL.get(k)?.tex || (SCROLL.set(k, { tex: map.clone(), u: sc[0], v: sc[1] }), SCROLL.get(k).tex);
      map.needsUpdate = true;
    }
    o.material = y.userData.env ? new THREE.MeshMatcapMaterial({ ...opt, matcap: y.map }) : new THREE.MeshBasicMaterial({ ...opt, map });
    o.material.userData.tex = y.userData.tex; o.material.userData.glossy = !!o.userData.glossy;   // (the disc's texture id: corneria-look.js's surface classes)
    brighten(o.material); if (o.material.matcap) o.material.matcap.encoding = THREE.LinearEncoding;   // (textures read as linear, as the Melee and Half-Life 2 models)
    if (blend || upper) o.renderOrder = 1;
    if (!blend && !sky && !upper) addMeshCollider(o);
  });
  buildCollision();
  lightCity(G, model);   // (corneria-look.js: merged by material, sun and sky lit, baked shadows and AO)
}
export function buildCorneria() {
  if (CORNERIA.built) return CORNERIA;
  CORNERIA.built = true; G.visible = false; G.position.copy(O); scene.add(G);
  if (model) place();
  return CORNERIA;
}
