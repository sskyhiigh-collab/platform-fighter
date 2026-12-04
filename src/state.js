// Shared mutable game state. Modules import S and read or assign its fields (S.playing, S.charId, S.FA, ...);
// each field notes the module that owns it
export const S = {
  view: null,   // the pose viewer's state (viewer.js), when index.html?viewer
  stampId: 0,   // world/collision.js
  muted: false,   // core/audio.js
  camYaw: 0,   // core/input.js
  camPitch: 0.42,   // core/input.js
  camDist: 12,   // core/input.js
  playing: false,   // core/input.js
  FA: null,   // fighter/registry.js: set by setCharacter() at boot
  mode: 'fighter',   // always 'fighter' (kept for older checks)
  showHB: false,   // fighter/state.js
  hitstop: 0,   // fighter/state.js
  facc: 0,   // fighter/state.js
  touchJump: false,   // fighter/state.js
  LOOK: null,   // fighter/registry.js: set by setCharacter() at boot
  GLB: { ready: false, rig: [], mats: [], fist: 1 },   // fighter/rig.js
  WIN: null,   // fighter/registry.js: the active fighter's victory animation
  MOVES: null,   // fighter/registry.js: set by setCharacter() at boot
  charId: 'falcon',   // fighter/registry.js
  skin: 0,   // fighter/registry.js: the bound fighter's skin (index into CHARS[id].skins)
  lockOn: false,   // fighter/state.js
  arena: false,   // arena/arena.js: arena mode is on
  d2: false,   // mode2d.js: 2D mode (side-on, everything on the plane z = Z2)
  aimYaw: 0, aimPitch: 0, aimPt: null,   // arena/arena.js: the crosshair's direction and the world point under it
};
