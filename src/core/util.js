// Small shared helpers: seeded random, angle wrap, degrees, scratch vectors
import * as THREE from 'three';

let seed = 7;
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // effects only (particles, shake)
// The simulation's own random numbers: seeded, saved and restored with the game state, so replays repeat exactly
let sseed = 12345;
export const srnd = () => (sseed = (sseed * 16807) % 2147483647) / 2147483647;
export const getSeed = () => sseed;
export const setSeed = s => { sseed = s; };
export const deg = d => d * Math.PI / 180;
// A texture's URL: its packed data URL in the Artifact build (build-artifact.py), else the file itself
export const texUrl = p => (window.PACKED_TEXTURES && window.PACKED_TEXTURES[p]) || encodeURI(p);
export const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
