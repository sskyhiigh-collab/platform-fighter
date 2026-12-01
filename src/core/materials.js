// Shared materials and geometry: eyes and glints, the cyan energy material
import * as THREE from 'three';
export const eyeMat = new THREE.MeshPhongMaterial({ color: 0x0c0c0c, shininess: 140, specular: 0x777777 });
export const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
export const eyeGeo = new THREE.SphereGeometry(0.1, 12, 10), glintGeo = new THREE.SphereGeometry(0.028, 6, 5);
export const matCyan = new THREE.MeshBasicMaterial({ color: 0x8fe3ff });
