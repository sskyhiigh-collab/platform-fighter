# Platform Fighter (formerly Red Ball Roll)

A Three.js (r128) 3D platform fighter with five original fighters: Donny Domingo, Spark, The Baron, Great Ape Ganno and Dave.

## Running it

ES modules don't load from `file://`, so serve the folder and open `index.html`:

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Then go to http://127.0.0.1:8765/index.html. `.claude/launch.json` has the same server under the name `game`.

`red-ball-roll.legacy.html` is the old single-file version, kept as a backup. It isn't used anymore.

## Layout

| Path | What lives there |
| --- | --- |
| `index.html` | Markup and overlay UI, the import map (`three` → three@0.128.0 module build), `<script type="module" src="src/main.js">` |
| `css/game.css` | All styles |
| `src/main.js` | Boot: imports every module, the game loop (`frame`), start buttons, the saved-fighter restore, hot reload |
| `src/state.js` | `S`, the shared mutable game state (`S.mode`, `S.playing`, `S.charId`, `S.FA`, `S.MOVES`, `S.LOOK`, `S.GLB`, `S.lockOn`, camera angles, hitstop...) |
| `src/camera.js` | Orbit follow camera, lock-on framing, speed FOV |
| `src/hud.js` | HUD readouts and `startMatch` |
| **core** | |
| `src/core/renderer.js` | Renderer, scene, camera object, lights, resize |
| `src/core/util.js` | Seeded `rnd`, `wrap`, `deg`, scratch vectors |
| `src/core/audio.js` | Synthesized Web Audio effects plus the WAV system (`SOUNDS_COMMON`, `sfx`, `sfxStop`, `loadSounds`, packed-sound support) |
| `src/core/input.js` | Keyboard, mouse, touch, camera drag; the fighter's press buffer (`BUF`, `KEYMAP`, `fPress`, `took`, `held`) and `readStick` |
| `src/core/controllers.js` | Gamepad API pads and the WebUSB GameCube adapter |
| `src/core/particles.js` | Pooled shard particles and shockwave rings |
| **world** | |
| `src/world/collision.js` | Triangle grid, `buildCollision`, `closestOnTri`, `groundAt`, `sphereVsWorld` |
| `src/world/stage.js` | Floating Battlefield-style stage, soft platforms, spawn point, blastzones (`BLAST`, `outsideBlast`) |
| `src/arena/arena.js` | Arena mode: movement, wall-running, weapons, health, bots, shoulder camera, HUD |
| `src/arena/map.js` | The Foundry map and `useMap` (switches between Foundry and Red Mesa) |
| `src/arena/mesa.js` | Red Mesa: the open desert map (terrain, town, gulch, spire, roads), its rune / weapon / vehicle / citizen spots |
| `src/arena/world.js` | Red Mesa's world: power-up runes, Rocket Launcher and Ham pickups, rockets, vehicles (Jeep, Warthog, Mongoose), HL2 citizens and gibs |
| **fighter** (shared by every character) | |
| `src/fighter/state.js` | The `FT` object, pose targets (`TGT`/`CUR`), movement helpers, `setState`, lock-on |
| `src/fighter/stateMachine.js` | `stateLogic()`: the frame-counted state machine run every 60 Hz tick |
| `src/fighter/actions.js` | Dash, jump, shield, roll, spot dodge, attacks, aerials, wavedash, air dodge, drift, gravity |
| `src/fighter/physics.js` | Body collision, leaving the ground, landing and L-cancel, movement integration |
| `src/fighter/fighter.js` | `fighterTick` (60 Hz), `fighterRender`, spawn and respawn |
| `src/fighter/poses.js` | `P0`, `pose()`, base poses and `LOOKS.base`, `sampleKeys`, `applyPose`, `computePose` |
| `src/fighter/rig.js` | `loadGlb`, GLB retargeting onto the logic rig (`RIGS`), foot and hand IK, cape and tail |
| `src/fighter/body.js` | Stand-in body (Feebling) and mesh helpers (`lam`, `part`, `joint`), shield, field and stand-in sword meshes |
| `src/fighter/moves.js` | Move-building helpers: `ARM`/`LEG`/`KNEE`/`ELBOW` hitbox chains, `finishMoves`, `airCopy`, `liftOff` |
| `src/fighter/hitboxes.js` | Hitbox processing, debug view, `hitDummy` (damage and knockback) |
| `src/fighter/grabs.js` | `grabSet` (grab, pummel, throws), grab/hold/release, `grabTick` |
| `src/fighter/projectiles.js` | Spark's Pulse Shot bolts, Dave's fireballs |
| `src/fighter/dummy.js` | Training dummy |
| `src/fighter/sounds.js` | Per-fighter sound logic: voice, swings, move sounds, footsteps |
| `src/fighter/registry.js` | `CHARS`, `CHAR_IDS`, `setCharacter()` |
| **characters** | |
| `src/characters/donny.js` … `dave.js` | One per fighter: frame data (`*_FA`), poses and `LOOKS.<id>`, rig bone map (`RIGS.<id>`), moves and specials, throws, sound table |
| `src/characters/index.js` | Registers the five fighters into `CHARS`, in select order |
| `models/`, `sounds/` | GLB models and WAV sounds (common, plus one folder per fighter) |

### How the modules fit together

- Shared state that several modules assign is on `S` from `src/state.js`. Other exports are ordinary live bindings, read-only to the modules that import them.
- Engine code (`core/`, `world/`, `fighter/`) never imports a character file. It reaches the fighters through `CHARS` in `fighter/registry.js`, which `characters/index.js` fills. That keeps the import cycles harmless: a character file only needs engine modules to be loaded first.
- To add a fighter, create `src/characters/<id>.js` (copy the shape of `dave.js`), add its `RIGS.<id>` and `LOOKS.<id>`, and register it in `characters/index.js`.

## Artifact build

```powershell
python build-artifact.py
```

Writes `artifact-build/`: `index.html` without its document wrappers, the models and sounds packed as `models/*.js` and `sounds/*.js` (Artifacts don't serve `.glb`/`.wav`), and copies of `src/**/*.js` and `css/game.css`. The script prints every file to publish next to the page.
