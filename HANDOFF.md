# Handoff: Arena Smash

Read this first. It tells a new Claude session what the project is, how it's built, what the user cares about,
and what has already been decided, so you don't re-derive or re-litigate it.

Last updated: 2026-12-03.

## What this is

A Three.js **3D arena fighter** in the vein of Super Smash Bros. Melee and Rivals of Aether 2, played against a training dummy (a punching bag that shows its damage %). The old Red Ball Roll ball mode, its terrain playground and the grapple anchors were removed on 2026-11-29; the game is fighter-only now.

Everything runs in the browser, with no build step. The fighter side is the active focus.

### Fighters

All characters are directly inspired by a Melee character, which the user describes this way:

| id | Name | Notes |
|---|---|---|---|
| `Falcon` | Captain Falcon | Fast, heavy rushdown brawler. Model: `models/fighter.glb`. |
| `Fox` | Fox | Light, very fast, fast-faller. Model: `models/Fox.glb`. Energetic, nimble animations with a Sonic-like run (forward lean, arms trailing behind). Two-shot laser burst with leading auto-aim. Laser auto-cancels on landing. Long side special. |
| `Marth` | Marth | An elegant swordsman and fencer: graceful, big swooping sword arcs, and a low lunging run. Model: `models/Marth.glb`. The sword is a separate model, `models/Marth-sword.glb`, held in `joint_15`, with its tip as the `tipR` joint. Tipper hitboxes. Has a cape. |
| `Donkey Kong` | Donkey Kong | A casual, powerful tie-wearing ape. Gorilla-sized (height 2.75) and top-heavy. Knuckle-walks on all four limbs and runs by slamming his fists down (`plantHands`). Model: `models/Donkey Kong.glb`. |
| `Luigi`  | Luigi | The classic plumber-brothers archetype. Floaty and slippery, with a huge wavedash and odd, powerful specials. Model: `models/Luigi.glb`. |
| `Link` | Link | A swordsman, left-handed, with a bow, boomerang, bombs and a hookshot grab. Model: `models/Link.glb`, props `models/Link-<prop>.glb`. |
| `jigglypuff` | Jigglypuff | Melee's own model and motions, ripped from the user's files (character index 7). Light and floaty, five mid-air jumps, Rollout, Pound, Sing, Rest. Model: `models/jigglypuff.glb`. |
| `falco` | Falco | Melee's own (index 9). Fox's code adapted, his own attributes and frame data; laser slower and stronger (`bolt` in index.js). |
| `sheik` | Sheik | Melee's own (index 10). Needle Storm, Chain, Vanish, Transform (motion only). |
| `pikachu` | Pikachu | Melee's own (index 11). Thunder Jolt, Skull Bash, Quick Attack, Thunder. |
| `mario` | Mario | Melee's own (index 12). Fireball, Cape, Super Jump Punch, Mario Tornado. |
| `ganondorf` | Ganondorf | Melee's own (index 13). Normals and frame data; specials are motion chains (see 2026-12-05). |
| `ness` | Ness | Melee's own (index 14). Normals and frame data; specials are motion chains (see 2026-12-05). |
| `peach` | Peach | Melee's own (index 15). Normals and frame data; specials are motion chains (see 2026-12-05). |

The movesets and characters were created from SSBWiki descriptions and frame data of each archetype's moves, and directly using files from the original game.

## Files

The game is ES modules: `index.html` (markup, import map, `<script type="module" src="src/main.js">`) + `css/game.css` + `src/`. See `README.md` for the full per-file table. It stays on three.js r128 (module build via the import map). ES modules need the local server; opening `index.html` from disk won't run them.

| Path | What |
|---|---|
| `index.html` | Markup and overlay UI, import map (`three` and `three/examples/jsm/` → three@0.128.0 on jsDelivr), module entry. |
| `src/main.js` | Boot, game loop, start buttons, saved-fighter restore, hot reload. `camera.js` and `hud.js` sit beside it. |
| `src/state.js` | `S`: shared mutable state (`S.mode`, `S.playing`, `S.charId`, `S.FA`, `S.MOVES`, `S.LOOK`, `S.GLB`, `S.lockOn`, `S.camYaw/camPitch/camDist`, `S.hitstop`, ball flags...). Every other export is a read-only live binding. |
| `src/core/` | `renderer`, `util`, `audio` (synth + WAV), `input` (keys/mouse/touch, `BUF`/`took`/`held`), `controllers` (Gamepad + WebUSB GC adapter), `particles`. |
| `src/world/` | `collision` (grid, `buildCollision`, `groundAt` with soft platforms `PLATS`/`addPlatform`, `sphereVsWorld`), `stage` (the arena, `SPAWN`, `BLAST`/`outsideBlast`, `blastMesh`). |
| `src/core/materials.js` | Shared eye/glint materials and `matCyan` (moved out of the old ball code). |
| `src/fighter/` | `state` (`FT`, `TGT`/`CUR`, `setState`, lock-on), `stateMachine` (`stateLogic`), `actions`, `physics`, `fighter` (`fighterTick`/`fighterRender`), `poses` (`P0`, `pose`, `LOOKS`, `computePose`), `rig` (`loadGlb`, `RIGS`, IK, cape/tail), `body` (Feebling stand-in), `moves` (`ARM`/`LEG`..., `finishMoves`, `airCopy`), `hitboxes`, `grabs`, `projectiles`, `dummy`, `sounds`, `registry` (`CHARS`, `setCharacter`). |
| `src/characters/` | `falcon.js`, `fox.js`, `marth.js`, `dk.js`, `luigi.js` (each: `*_FA`, poses, `LOOKS.<id>`, `RIGS.<id>`, moves, throws, sounds) and `index.js`, which registers them into `CHARS`. Engine code never imports a character file; it goes through `CHARS`. |
| `red-ball-roll.legacy.html` | The old single-file game, kept as a backup only. |
| `models/*.glb` | Character models. These must stay separate files and never be embedded in the HTML (user requirement). |
| `sounds/` | WAVs. Common sounds sit at the root of `sounds/`; per-character folders hold `domingo/` and `spark/`. Voice grunts are named `<name><n>`, and hurt sounds have descriptors such as `<name> damage`. The clips contain no dialogue. Fighters without their own folder use only the common sounds. |
| `build-artifact.py` | Builds `artifact-build/` for the shared Artifact. It packs each model and each sound folder as base64 `.js` files (`window.PACKED_MODELS` / `window.PACKED_SOUNDS`), because Artifacts can't serve `.glb`/`.wav`. `loadGlb()` reads the packed data when it's present. The page is `index.html` minus its wrappers, with the packed `<script>` tags before the import map; `src/**/*.js` and `css/` are copied alongside and must be published through `files`. |
| `tools/model-preview.html` | A standalone model renderer (front and three-quarter views). Usage: `tools/model-preview.html?model=../models/luigi.glb`. |
| `previews/` | Rendered PNGs (`luigi.png`). |
| `../three.js/` | A shallow clone of the latest three.js (r188dev): `src`, `examples/jsm`, `docs`, `manual`. It's for reference only, and the game uses **r128**, so check API differences. |

- **Artifact: retired (2026-12-03).** The user now runs the game locally (`run server.bat` / `py serve.py`). `build-artifact.py` and https://claude.ai/artifact/8PyNhdRW9ftSZroq6J9APp are left as they are; don't rebuild or publish unless asked. (The Artifact had also reached its 256 MiB cap, and its old files can't be removed.)

## Running and testing

- **Local server:** serve the folder at `http://127.0.0.1:8765` (the user keeps one running) and open `index.html`.
- **Debug access:** no debug copy is needed any more. From the console (or `javascript_tool`), import the same module instances the page uses, e.g. `const { FT } = await import('/src/fighter/state.js'); const { S } = await import('/src/state.js');`. Useful ones: `fighter/fighter.js` (`fighterTick`, `fighterRender`, `fighterRespawn`), `fighter/registry.js` (`setCharacter`, `CHARS`), `fighter/poses.js` (`LOOKS`), `fighter/rig.js` (`jointWorld`, `GLBS`), `core/input.js` (`IN`, `keys`); the camera is `S.camYaw`/`S.camPitch`/`S.camDist`, the active model `S.GLB`.
  - For hooks that need code inside a function, add them temporarily to the module and remove them afterwards: `if (window.__force) { b = 1; window.__force(TGT); }` in `computePose()` (`src/fighter/poses.js`), and `if (window.__noPlant) return;` at the top of `plantFeet()` (`src/fighter/rig.js`).
- **Drive frames by hand:** call `d.fighterTick()`. The browser pane throttles timers and `requestAnimationFrame` when hidden, so timed waits give stale numbers. Measure numerically, using joint world positions and distances, rather than trusting slow-motion screenshots. Screenshots do work with the native `requestAnimationFrame` and a camera pitch of 0.3 or more.
- **Refresh fighter references:** read `S.FA`/`S.MOVES`/`S.LOOK`/`S.GLB` again after `setCharacter`, because the objects change.
- **Headless renders:**

  ```
  msedge --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars --window-size=1400,900 --virtual-time-budget=15000 --screenshot=<abs path> <url>
  ```

  On Windows, pass a Windows-style absolute path to `--screenshot`.
- **Large edits:** patch with Python scripts in the scratchpad that assert each anchor string occurs exactly once (the `rep()` pattern). Bash heredocs have broken on this code before.

## Engine concepts you need

- **Fighter tick:** a fixed 60 Hz tick with a frame-counted state machine (`FT.state`, `FT.f`). The states are:
  - **ground:** `idle`, `walk`, `dash`, `run`, `turn`, `skid`, `crouch`, `jumpsquat`, `land`
  - **air:** `air`, `airdodge`, `fallspecial`
  - **moves:** `attack`, `aerial`
  - **defense:** `shield`, `roll`, `spotdodge`
  - **grabs:** `hold`, `carry`

  Per-fighter movement numbers live in `*_FA` objects: `walkMax`, `dashInit`, `runMax`, `wdSpeed`, `friction`, `jumpSquat`, `fullHop`, `shortHop`, `gravity`, `fastFall`, `airAccel`, `airMax`, `landLag`, `weight`.
- **Poses:** named joint angles in radians:
  - **body:** `y`, `flip`, `twist`, `spin`, `roll`
  - **torso and head:** `lean`, `tY`, `hP`, `hL`
  - **arms:** `aLf`, `aLo`, `aLe`, `aRf`, `aRo`, `aRe`
  - **legs:** `lLf`, `lLo`, `lLk`, `lRf`, `lRo`, `lRk`

  Poses blend every frame. `pose(o)` fills the gaps from `STAND`. Each fighter has a "look" in `LOOKS[id]` with `stand`, `crouch`, `squat`, `rise`, `fall`, `land` and `skid` poses, plus `dash`, `run`, `walk` and `idle` functions. The extra fields are:
  - `b`: blend speed
  - `ab`: attack blend speed
  - `pk`: steps per stride
  - `quad`: walks on four limbs
- **Arm angles are relative to the torso.** When the body leans forward, add the `lean` into `aRf`, or the arm points at the floor. Marth does this automatically: `bp()` for look poses, and a pass after `finishMoves` adds `lean` to every key's `aRf`. His keys are authored as if the torso were upright.
- **`hL` (0 to 1):** keeps the model's head level and facing straight ahead, whatever the body does. Only the GLB path uses it. Marth's run uses it.
- **Moves:** `{ total, iasa, hb: [...], keys: [[frame, pose], ...] }` plus optional fields:
  - **charging:** `charge`, `chargeKey`, `chargeMax`, `chargeMul`, `storable`
  - **chaining:** `next`, `nextSpec`
  - **custom logic:** `tick(f)`, `onHit`
  - **landing and recovery:** `ac` (aerial auto-cancel window), `landLag`, `acFrom`, `helpless`
  - **misc:** `loop`/`loopKey`, `carry`, `base` (the pose that fills missing keys)

  `finishMoves(M)` merges keys with `base`.
- **Hitboxes:** `{ f: [first, last], j: joint or s: [jointA, jointB] with t (position along the segment), r, dmg, a (angle in degrees: 0 forward, 90 up, 270 spike), kb, kg, g (group) }`. Optional fields: `snd`, `sweet`, `msg`, `bury`, `pull`, `groundOnly`, `quiet`, `fx`.
  - **Chain helpers:** `ARM`, `LEG`, `KNEE` and `ELBOW` place spheres along a limb. `SWORD` places them along `fistR` to `tipR`; only a tip-only hit is a tipper.
- **Models (GLB):**
  - **Bone maps:** `RIGS[id]` maps logic joints to GLB bones. The keys are `hips`, `spine[]`, `torso`, `head`, `sh/el/fist L/R`, `hip/kn/foot/toe L/R`, `hands[{wrist, fingers, thumb}]`, `tail[]`, `cape[]`, `sword` and `gripR`.
  - **Retargeting:** each bone is set as `rpi * q1 * rp * rest`, where `q1` is the rotation in the frame of the parent's rest-pose world rotation.
  - **Joints and IK:** `jointWorld(name)` gives a joint's world position. `legIK` is two-bone IK. `plantFeet()` plants the lowest foot point (toe or heel) in the `PLANT_STATES` without rotating the ankles. `plantHands()` handles Donkey Kong's knuckles.
  - **Hands:** they only have whole-hand curl (`GLB.fist`); there's no per-finger posing.
  - **Cape:** Marth's cape is three side-by-side strips (`joint_26`, `28` and `30`, each with one child). Each strip steers toward a world angle measured back from hanging straight down. That angle is 55° at rest (the model's own drape), streams out to about horizontal with speed, and always stays at least about 50° off the line of his back.
- **Input:**
  - **Keys:** WASD, Space jump, Shift shield (Shift + direction rolls, Shift + C spot dodges), C crouch, E up-modifier, Q smash, F grab, X walk, R/T or middle click lock-on, Enter reset, V switch fighter, H hitboxes and blastzone outline.
  - **Mouse:** left click attacks, right click is special, and the camera uses pointer lock.
  - **Buffering:** a press buffer, `BUF`/`took()`/`held()`.
  - **Controllers:** the Gamepad API covers XInput, DInput and SDL controllers. A WebUSB GameCube adapter driver supports native mode (VID 057E, PID 0337, init byte `0x13`, 37-byte reports). Neither was tested on real hardware. WebUSB may be blocked inside the Artifact iframe.
- **Lock-on:** while locked on, attacks auto-face the target (`turnFace`, `targetAng`).

## Mechanics as tuned (the user asked for these specifically)

- **L-cancel:** universal 9-frame window (`LC_WINDOW = 9`). A successful L-cancel gives `landLag / 3`. Aerial landing lag is ×1.25.
- **Wavedash:**
  - **Input:** air dodge (Shift) during jumpsquat. Jumpsquat is 4 frames for Falcon and 3 for Fox.
  - **Not a unique animation:** it's a normal landing (landing lag, then the landing pose, then idle) while sliding. `FT.slideT` lowers friction (×0.75). Holding the direction keeps the slide going.
  - **Air dodge landings:** a landing from an air dodge with momentum slides the same way.
  - **Speed:** `wdSpeed` was raised by about 12% for everyone.
- **Roll:** a fast dodge of 24 frames, intangible on frames 3–15, covering about 3.4 m (twice the old distance).
- **Dodges:** Shift + direction rolls immediately, with no need to shield first.

## History (oldest to newest, condensed)

1. Ball mode, terrain, grapple; then Feebling, a stand-in fighter, became Falcon with his own model.
2. Fox was added with his model. Then:
   - Energetic animations and a Sonic-style run.
   - Sound system (common plus per-character sounds and voices).
   - Feet planted firmly in idle. The user rejected ankle-flattening because it rotated the feet into the body; the idle poses themselves were edited instead.
3. Lock-on auto-facing. Fox's burst, auto-cancel and longer side special. The Shift dodge rework, L-cancel and wavedash. Mouse and keyboard controls. Controller and GameCube adapter support.
4. Three new fighters from SSBWiki moveset descriptions and framedata. .
5. Donkey Kong was made gorilla-sized and turned into a four-legged knuckle-walker.
6. Luigi's PNG preview. Luigi's mustache was reweighted from the leftover `neutral_bone` to the head (`joint_04`) in `models/Luigi.glb`.
7. Rolls doubled in distance and sped up. Wavedash reworked as a normal landing while sliding.
8. Marth got his own look and sweeping attack arcs.
   - **Cape:** fixed; it was flipping upward.
   - **Run:** a reference pose from the user (`model_skin3_run.glb` in Downloads) was fitted numerically. **The user rejected it** ("isn't really working"), so it was rolled back to the earlier procedural low-lunge run. The level head (`hL`) and the cape fix were kept. Don't re-apply the reference fit unless asked.
9. The three.js clone and this handoff.
10. Module split: the single file became `index.html` + `css/` + `src/` ES modules (r128 via import map), with no behaviour change; `build-artifact.py` publishes the modules, and the build moved to a new artifact link (see Files).
11. Fighter-only: ball mode, terrain and grapple anchors removed. New stage: a floating octagonal main platform (radius 14, top at y 0) with three low soft platforms (y 3.2, 120 degrees apart) and one high centre platform (y 6.4). Soft platforms are pass-through from below; crouching on one drops through (`FT.dropT`). Blastzones are a cylinder (`BLAST`: r 34, top 30, bottom -20): the dummy is K.O.d past them (counted in `FT.kos`, respawns dropping from above); the fighter respawns at `SPAWN`.

17. Falcon on authored clips + Melee frame data (2026-11-29). The user is hand-animating every character (one .glb of named clips on the character's rig) and has a separate chat generate Melee-style frame data JSON.
   - Falcon's model is now `models/Falcon.glb` (finger rig, 42 joints: fingers 10-19 L, 24-33 R; right arm 21-23, legs 34-41); clips in `models/Falcon-anims.glb` (`CHARS.Falcon.anims`). `fighter.glb` is unused.
   - `src/fighter/clips.js`: clip playback (state picks clip, blends, settle clips; anim state lives in FT so rollback stays deterministic), root motion from the hips bone drives movement for move clips that travel; `rootV` per clip ('apply'/'strip').
   - `src/characters/Falcon-frames.js` is generated from `work folder (temp files)/Falcon framedata.json` (script recreated as needed: keep totalFrames/iasa/chargeFrame/autocancel/landing lags/throw/hitFrames). `Falcon.js` `fromFD()` builds moves; touching hit windows = one hit, a gap = a new hit.
   - Hitbox offsets (`boneBox` in hitboxes.js): limb bones z along the bone; bone 0 x forward; bone 1 (hips) z forward, in facing space. Sizes/offsets in model units.
   - `src/fighter/melee.js`: Melee knockback (kbg/bkb/wdsk, 361 angle, hitstun kb*0.4, hitlag, 0.051 decay, MU = 0.115 m per Melee unit), used for any hitbox with `kbg`; other fighters keep the old kb/kg. Also clanks (9% rule), shieldstun, grab mashing / escape jump, reaction clips (hitstun_{high,mid,low,air}{1-3}, tumble).
   - Throw release frames aren't in the data: fthrow 11, bthrow 12, uthrow 11, dthrow 31, uspecial throw 2 (from hand motion in the clips). Data oddities flagged to the user: fsmash_l has a stray usmash hitbox at frame 63; rapid loop hits only on 4-5.

18. All five fighters on authored clips + frame data (2026-11-30). Fox, Marth, Luigi and Donkey Kong got finger-rig models (`models/<id>.glb`), clip sets (`models/<id>-anims.glb`) and frame data (`characters/<id>-frames.js`, generated from `work folder (temp files)/framedata_skin2-5.json`: skin2 Fox, skin3 Marth, skin4 Luigi, skin5 Donkey Kong). Old models are in `work folder (temp files)/old models/`.
   - Shared builder `src/fighter/framedata.js` (`fromFD`, `pummelFD`, `nameMoves`); windows: a gap or the same boxes again = a new hit. Back-throw angles under 90 are mirrored. `projectiles` frames call `m.fire`.
   - Engine hooks: `m.then()` (next move when one ends), `m.pick()` (variant chosen at start), `m.onLand(vy)`, `m.helpClip`, `m.reflect` (counter window that only catches shots), cargo throws `c<x>throw` + `carry_*` clips, `FT.thrownT` (throw shots aim at it).
   - Rigs: Fox/Donkey Kong = Falcon's layout (Fox tail 42-44); Marth 49 joints (sword joint_24 in the mesh, cape 43-48, legs 35-42); Luigi 41 joints (arms off joint_02, legs 33-40). Cape/tail are keyframed.
   - Gaps in the data, flagged to the user: Fox's side special and up-special launch have no hitboxes; Luigi's rocket flights have none except `sspecial_1_air`; Donkey Kong has no cargo-throw or pummel data (cargo throws borrow his b/u/dthrow launches) and no air down special; several Marth air side-special entries carry extra windows copied from other moves.
   - The Artifact build is ~70 MB: publish it in two parts (the page, src and half the models, then the rest).
19. Character index and attribute files (2026-11-30). **Character index** (the skin numbers in every data file name): 1 Falcon, 2 Fox, 3 Marth, 4 Luigi, 5 Donkey Kong, 6 Link.
   - `attributes_skinN_1.json` (Melee-unit movement) and `throws_skinN.json` (grab frames, pummel damage, throw launches, Donkey Kong's `carry_*` cargo throws) are generated into `characters/<id>-attrs.js` and applied in `characters/index.js` via `faFromAttr` / `applyThrows` (framedata.js). The attribute files replace the hand-tuned `*_FA` numbers they cover (gravity, speeds, jumps, traction, weight...); accelerations, wavedash and jump drift stay. Throw release frames still come from the animations (the throw files' active frames are bystander/laser windows).
   - Hitboxes added in code where the data had none (`addHits` / `hit` in framedata.js): Fox's Streak dash (trails back along its path) and Ignition launch; Luigi's rocket flights. Fox's dash moves by its clip's full root distance over 3 frames (the clip jumps on its last key).
   - Not implemented: `canWallJump` (no wall jumps in the engine). Luigi's traction was 0.0025 in his file; the user confirmed 0.025 (Melee Luigi's) and the JSON was corrected.

20. Recovery, controls and lock-on (2026-11-30).
   - src/fighter/recovery.js: ledges on the main octagon's 8 edges (grab while falling with hands near the edge; one fighter per stretch; jumps restored; 30 intangible frames only once per landing/hit; options after 8 frames: toward/up climb, attack -> ledgeAttack, shield -> roll in, jump, away/down drops, 300-frame timeout). Knockdown: a tumbling (or hard) landing in hitstun -> down (26-frame bounce, then attack -> getupAttack, shield/stick -> roll, jump/up -> getup, auto after 2 s). Tech: shield within 20 frames before floor/wall/ceiling (in hitstun, or tumbling: in tumble shield is a tech, not an air dodge); floor tech in place or rolling with the stick. Clip names it uses when a character has them: ledge_hang, ledge_getup, ledge_attack, down_bounce, down_wait, getup, getup_attack, tech (stand-ins otherwise).
   - Shield drop: crouch while shielding on a soft platform. Runs can only be cancelled into a dash attack (plus specials, grab, jump, shield).
   - Lock-on targets one opponent: S.lockT (1 dummy, slot+2 fighter) travels in the input frame's lock field -> FT.lockT; R / middle click cycles, T off; pads: D-pad left/right cycle, up last hit (S.lastHitT), down off. Camera sits 45 degrees off the fighter-target line.
   - Controllers (controllers.js), GameCube layout (user-designed): Z = up modifier, L light = down modifier (L hard also crouch/fast fall); R = shield; R+A = grab (A with R held, or A then R: also a jump-cancelled grab). A/B wait 2 frames for each other: A+B on the ground = smash (Z: up, L: down, else forward aimed by the stick). Z/L + A or B = up/down tilt or special (air: Z+A uair, L+A dair). A in the air = nair (pad held bit). C-stick left/right = camera always; in the air a flick up = fair, down = bair (Z held: uair, L: dair). Checked with a simulated pad; not tested on hardware.
   - Marth's drawn sword is models/Marth-sword.glb on joint_24 at [0, 0, 1.8] (lined up with his sword hitboxes). Falcon's up-B rises ~7 m; Fox's side-B dash is capped at 5.5 m and loses its speed as it ends.

21. Controls and camera pass from playtesting (2026-11-30).
   - **The user's pad:** a Mayflash GameCube adapter in **PC mode** (generic DirectInput pad). Native Wii U/Switch mode over WebUSB never worked for them. In PC mode, analog L/R are axes 3/4 (-1 released to 1 full). `trig()` in controllers.js reads them once an axis has been seen near -1, because browsers report 0 until the axis first moves.
   - **Grab** is Z+X: X with Z held on the ground grabs without jumping, and Z pressed while X is held grabs out of jumpsquat. X then X+Z gives a JC grab. R+A grab and A-in-shield grab were removed. Keyboard F is unchanged.
   - **C-stick:** on the ground, left/right turns the camera. In the air, a flick does an aerial: up uair, down dair, right fair, left bair.
   - **Throws:** while holding, the control stick's up/down does uthrow/dthrow, and the C-stick's up/down does fthrow/bthrow. On keyboard, W/S do up/down throws. The old "stick direction throws" in `hold` was removed.
   - **Hitfall:** a fast-fall started or re-pressed during an aerial (`FT.hf`) cuts landing lag the same way an L-cancel does. Both still work.
   - **Auto-facing:** when not locked on, `autoFace()` in actions.js turns attacks, specials (except up-B) and grabs toward the nearest target within 1.7 m centre to centre (`AUTO_R`), if that target is within about 90 degrees of the facing. A bair turns your back to them.
   - **Drift assist:** `driftAssist()` in actions.js. While drifting toward the nearest target (stick within about 45 degrees of it), if the predicted landing is within 3 m of them, the arc eases toward a spot 0.9 m in front of them.
   - **Lock-on camera** is Smash-style: side-on, square to the fighter-target line, from whichever side the camera is already on, so crossing past the target never swings the camera 180 degrees. It turns slowly or not at all when the fighters are within about 1.2 m.
   - None of this was tested in the browser, because the local server was down. The modules pass `node --check`.
   - **Beta testing runs locally:** controllers didn't work for the user inside the Artifact, so they play-test on a locally hosted copy at 127.0.0.1, started with `py serve.py` in the project folder (port 8765, or pass another port number; it sends no-cache headers and forces `text/javascript` for `.js`). The Artifact is still published after changes, but controller feedback comes from the local copy.
   - **Knockback feel (melee.js):** the user's friend sent a knockback formula. It is the same as Melee's, and `meleeKnockback` already uses it. Three things were added from Melee:
     - **DI:** on the last frame of hitlag (`FT.diPend`), the victim's stick turns the launch by up to 18 degrees, scaled by how perpendicular the stick is to it. In 3D, the stick swings sideways launches left or right and tilts upward launches toward the stick. It applies to fighters only; the dummy has no input.
     - **Crouch cancel:** a crouching fighter takes 2/3 of the knockback. Throws are excluded.
     - **Fall-speed cap:** the cap now limits only the fighter's own falling, not the launch (`launchVY` / `fallWithLaunch`, also used by the dummy). Before, spikes were capped at fall speed.
     - Checked numerically: DI gives exactly 18 degrees, crouch cancel a 0.666 ratio, a spike reaches 0.53 m/frame against a 0.33 cap, and `determinismTest()` passes.
     - `HITSTUN_MUL` (1.5) and `THROW_HITSTUN_MUL` (2) stay above Melee's 1.0. The user chose to keep them (2026-11-30), so don't suggest changing them again.
   - **Version label:** the main menu shows the build version (`#ver` in `index.html`, styled `.ver` in `game.css`). This build is **Alpha v0.0.0**. Ask the user how to bump it with later published builds.

22. Link, character index 6 (2026-12-01): a blue alien swordsman, inspired by Link, with Link's Melee kit. He replaced a placeholder called Rowan (Falcon's model with approximate data). His id is `Link`, confirmed by the user; the `rowan` files are gone. Note that a browser that had Rowan saved as its fighter falls back to the default.
   - **Sources:** `work folder (temp files)/Link/` holds `model_skin6*.glb`, `framedata_skin6.json`, `attributes_skin6.json` and `throws_skin6.json`. They were copied to `models/Link.glb`, `Link-anims.glb` (121 clips, victory1-3 included) and `Link-<prop>.glb`. `py tools/gen-data.py 6 Link Link "Link"` regenerates `Link-frames.js` / `Link-attrs.js`, and works for any skin.
   - **Rig:** 48 joints (`RIGS.Link` in `Link.js`). He's left-handed: the sword bone is joint_13 (left), the item bone joint_28 (right), and the sheath is on his back at joint_39.
   - **Held props** (`CHARS[id].props: [{ model, bone, show(FT) }]`): rig.js loads each one onto its bone and fighter.js shows or hides them every frame. The sword is out except during the bow, when it's sheathed and the bow is in hand. The shield is held unless the hookshot (grab) or a bomb (dspecial, first 16 frames) takes that hand. Thrown gear uses `CHARS.Link.gear` models. `shotHand: 'fistL'` is where shots leave from and the boomerang returns to, and `onRangCatch` plays the catch clip.
   - **Specials:** the bow charges while special is held (start, loop, end). The boomerang is side special; with smash held it's the faster `_alt` throw. The ground spin is one hit; the air spin rises and leaves him helpless. Bombs bounce and go off on contact or after 3 s. The projectiles are `fireArrow`, `throwRang` and `tossBomb` in projectiles.js, and they're in rollback state.
   - **Checked in the browser:** no console errors, and every normal, aerial and special hits the dummy. The grab holds.
   - **Gaps in the data:**
     - `fsmash_m_2` (the second fsmash slash) has a clip but no frame data. It reuses the first slash's boxes, moved to frame 22, with +2 damage.
     - `rapidjabs_start` and `rapidjabs_end` have no hitboxes; the loop does.
     - The ftilt and fsmash angled variants (`_h`, `_mh`, `_ml`, `_l`) are empty, so only the middle versions are used.
     - The `zair` / `zair_hit` clips are unused, since the engine has no tether air.
     - (The projectile hitboxes and the ledge, down, tech and getup clips arrived in entry 23.)

23. New clips and frame data for all six fighters (2026-12-01), from `work folder (temp files)/new files 12-01/`.
   - **Files:** each fighter's `models/<id>-anims.glb` was replaced (34-36 new clips each). `py tools/gen-data.py <n> <id> <CONST> "new files 12-01"` regenerated every `<id>-frames.js`; skin 1's file is `framedata1_1.json`. gen-data.py now finds `framedata_skinN[_1].json` or `framedataN_1.json`, keeps `projectileHitboxes`, and only writes `-attrs.js` when the folder has attribute files (it doesn't, so the attrs are unchanged).
   - **Projectile hitboxes** (`projectileHitboxes` → `m.shotHb` in framedata.js: `{ st (state), dmg, size, a, bkb, kbg, wdsk, el }`). projectiles.js `shotBox(move, state)` / `reach()` / `shotHit()`: shots now hit with the data's Melee knockback, and their reach is size × model scale + 0.42 m, like melee boxes. The old code values stay as fallbacks.
     - Link: the arrow (data damage plus 3 to 11 for the bow's charge: 4-12), the boomerang (state 0 for its first 18 frames out, 1 later out, 2 coming back), and the bomb (state 1 the bomb itself on contact, state 2 the blast).
     - Fox: the laser's damage and size (state 0; no knockback, as before). The side-B afterimage boxes come from the data: state 0 on the ground, 1 in the air.
     - Luigi: the fireball now hits with Melee knockback from the data.
     - Checked: arrow 4% uncharged and 12% full, boomerang 8% early and 3% on the way back, bomb 1+4, laser 3, fireball 6.
   - **Recovery clips** (recovery.js, clips.js; every fighter has them, but the stand-ins remain for any that doesn't):
     - **Ledge:** `ledge_grab` then `ledge_hang`. A hanging fighter's model is drawn from the ledge top, since the clip hangs below its origin (`onLedgeTop` in fighter.js); the fighter itself (its hurtbox) hangs below.
     - **Getting up from the ledge:** `ledge_getup`, `ledge_roll` and `ledge_jump_1` play as `ledgeClimb` from the ledge top, following their clip's floor travel (`clipStep`). The jump then launches with `ledge_jump_2` as the air clip (`FT.airAnim` `ledgejump`).
     - **Ledge attack:** a move from the ledge top (`ledgeAttack` / `ledgeAttackSlow`, with frame-data hitboxes, intangible until the first hit). It starts far enough in that the clip's lean back never steps off the edge.
     - **Slow versions:** at 100% or more, the `_slow` version of each ledge option plays (Melee).
     - **Knockdown:** `FT.downU` means lying on the back (knocked backwards). It picks `knockdown_bounce` / `knockdown_lying` / `getup` / `getup_attack` / `getup_roll_forward|back` with the `_up` or `_down` suffix. The getup attacks are `getupAttackUp` / `getupAttackDown`, with frame-data hitboxes; `recoveryMoves(FD)` takes each fighter's frame data in characters/index.js.
     - **Jab reset:** a hit too weak to tumble a fighter who's lying down plays `knockdown_hit` (state `downHit`), and then they have to get up.
     - **Tech:** `tech_inplace`, and `tech_roll_forward|back`. Getup and tech rolls run on their clip (`FT.rollClip`: as long as the clip, following its travel, intangible on frames 1-20). Wall and ceiling techs play `tech_wall` / `tech_ceiling`.
     - **Checked on all six fighters:** every ledge option ends standing in the right place (or in the air, for the jump), the ledge and getup attacks hit, the getup and tech rolls travel 3-4.8 m, the jab reset works, `determinismTest()` passes, and the console is clean.
   - **Build:** model packs over 12 MB are split into `models/<name>.js` + `<name>.2.js` (the Artifact limit is 16 MB a file). Publish the page, src and three fighters' clips first, then the other three.
   - **Not used yet:** `knockdown_spot_up/down` (standing straight to lying, 20 frames; the engine has no trip), `tech_walljump` (no wall jumps), Falcon's `ledge_hang_2` and `uspecial_throw_alt`.
   - **Gaps in the new data:**
     - Null or empty entries: angled ftilt/fsmash for everyone except Falcon's ftilt; `jab3` for Fox, Marth and Donkey Kong; rapid jabs for Marth, Luigi and Donkey Kong; Falcon's `uspecial_throw_alt`.
     - Link's `fsmash_m_2` still has no entry, so it still borrows the first slash's boxes.
     - Fox's laser has a second state (electric, 2%, large) that nothing uses yet.
24. Link's boomerang and bombs (2026-12-01).
   - **Boomerang:** it leaves on frame 24 (`RANG_AT` in Link.js, where the clip's right-hand throwing swing ends), not on the data's frame 5, which comes before the wind-up. Until then the boomerang model shows on his right-hand item bone (joint_28). It's thrown from and caught by the right hand (`itemHand: 'fistR'` in characters/index.js; `shotHand` stays `fistL` for the bow).
   - **Bomb:** down special pulls a bomb out on the data's frame 16 and he holds it (`FT.bomb`: fuse frames left, 240 = 4 s; it shows in his right hand). While he's holding it, any attack, special or grab throws it (`tryItemThrow` in actions.js, using the move `itemThrow` / `itemThrowAir`, which plays the boomerang clip from frame 16 and lets go on frame 8). The aim follows the stick, the lock-on target or his facing. Up (E or up smash) throws it about 3.3 m up; down (C) sets it at his feet, or throws it down in the air. A smash throw goes 1.3× harder. A forward throw goes about 8 m, then bounces and rolls. When the fuse runs out in his hand, it goes off there (it hits others, not him). He drops it if he's hit or grabbed, and loses it on respawn.
   - Moves can now start partway into a clip: `m.clipFrom` in clips.js `moveClip`.
   - **Checked by script:** the boomerang fires on frame 24; the bomb is held, the forward, up and smash throws work, a hit drops it, `determinismTest()` passes and the console is clean. I didn't look at the throw's animation.
   - **Hookshot (grab):** the frame data's grab boxes sit at his hand; in Melee the claw carries its own grab box. So the grab and dash grab have `m.hook` `{ from, out, hold, back, max }` (Link.js):
     - The claw flies out from frame 10 (dash grab 11) to 2.2 m past the gun by frame 17, stays out to 20 and is back by 44 (46).
     - On the way out it grabs anything it touches (hitboxes.js `hookOut`), and the target is reeled in to the normal hold distance (`FT.reel` in grabs.js).
     - It's drawn as a chain and a blue claw from his right hand, built in code (`renderHook` in fighter.js); the hookshot model has no separate claw.
     - **Checked by script:** it misses and retracts on time, catches the dummy at 2.2 m and reels it in; rollback passes.

25. Arena mode (2026-12-01): a separate third-person, over-the-shoulder arena brawler (menu button "Arena (third person)"), offline vs CPU bots. Code: `src/arena/arena.js` (mode, movement, abilities, weapons, health, deaths, bots, shoulder camera, HUD) and `src/arena/map.js` (the "Foundry" map, built at load at world offset (600, 0, 600) into the shared collision grid; the platform stage is `STAGE_G` in stage.js and is hidden in arena). Gated by `S.arena`; hooks in stateMachine (`arenaLogic` first), physics (`arenaWall`, `arenaLand`), takeHit (`arenaBlock`, `arenaDamage`, `arenaPct`), fighter.js (`arenaTick`, `botInput`, kill floor), projectiles (shots aim at `IN.tp`, stop at walls), input (`ARENA_KEYMAP`, frame fields `ay`/`ap`/`tp`).
   - **Controls:** WASD relative to camera, the body always faces the crosshair; LMB attack (jab, jab, jab/ftilt string; looking up: utilt; air: nair), Q smash (look up/down: usmash/dsmash; air: uair/fair/dair), RMB block (front only, 1/5 chip, guard meter, slows to 45%), Shift dodge (roll / air dodge; in hitstun: tech), F grab (Q/F throw by aim), E/R/X/C = neutral/side/up/down special (no added cooldown), 1/2 or wheel: melee/weapon (Fox laser gun hold-to-fire, Link bow hold-to-draw), V fighter, B bots (up to 3), Enter respawn.
   - **Movement:** instant jumps, hold Space to bunny-hop (no landing lag from jumps/falls), Quake-style air strafing past run speed (cap 2.4x), redirecting double jump, wall jumps (`tech_walljump` clip, 3 per airtime), jump pads (computed arcs per fighter gravity), run speed x1.15.
   - **Health:** `120 + 55 * weight` HP; knockback/hitstun use an effective percent `(1 - hp/max) * 110`. Zero HP or a launch into a wall faster than 0.4 m/frame (wall splat) kills; respawn at the spawn farthest from others, 90 frames invincible. Health packs +50, 15 s.
   - **Upper/lower body split** (clips.js `arenaSel`/`legPose`): the legs (hip chains) play the locomotion clip turned toward the movement (backpedal reverses it), the hips blend to it and the spine is counter-rotated so the upper body keeps its clip (attack, `shield` guard, bow/laser overlay `FT.upC`) facing the crosshair.
   - Checked in the browser: moving jab string at ~17 m/s, laser and arrow hits, wall splat kill credit and feed, death/respawn, all 7 pads land on target. Not tested: controllers, long play sessions or bot balance.
26. Arena online (2026-12-01): the lobby has a host-only mode switch (`#modePick`, `NET.mode` 'platform' | 'arena', sent in `lobby` and `start`; switching unreadies everyone). Arena matches: rollback like platform matches, each player starts on their own tower (`arenaOnlineStart`), first to `ARENA_KILLS` (10) K.O.s or most K.O.s (then fewest deaths) at 8:00; the winner poses on the centre plateau with the orbit camera; `arenaExit()` restores the platform stage on leaving or back to the lobby. No bots online; Enter / B / V do nothing online.
   - Input frames are now 12 ints: `[x, z, held, press, aim, lock, quit, ay, ap, tpx, tpy, tpz]` (aim yaw/pitch in mrad, crosshair point in cm; `N` in session.js). Prediction repeats the last aim.
   - Determinism: respawn picks with `srnd`; health-pack timers are in the saved state (`packs`) and tick in `FIGHTERS[0]`'s turn; the hash adds hp/kills/deaths/dying and the packs; the kill feed dedupes deaths re-run by rollbacks. Fix that also affects platform mode: `fighterTick` puts the model back at the last tick's spot before the state machine runs, because shots read hand bones before the re-pose and the renderer had moved the model (a two-tab test flagged a desync; a replay with renders interleaved now matches).
   - Tested: two tabs (Link host, Fox joiner) ~6000 frames with hits, K.O.s and matching scores; one desync flagged before the fix (corrected by the host's syncs); offline replay tests with deaths, respawns and laser fire hash-identical; platform `determinismTest()` passes. Re-run online after the fix: ~5 650 frames (melee, abilities, grabs, Fox's laser, Link's bow, K.O.s both ways), no desync on either side. Not tested with 3-4 players or between two real machines.

27. Arena fixes and weapons for everyone (2026-12-01), from the user's playtest.
   - **Specials/grabs:** the arena refused any move with no frame-data hitboxes (all grabs, Luigi's and Marth's neutral specials, Link's bombs); `go()` now only checks the move exists. Abilities also press `spec` (Marth's side-special chain, Luigi's rocket boosts use it). Moves with `then`/`loop`/`special` aren't cancelled into running by holding a direction (Falcon's Comet Rush).
   - **Up specials (shared with platform mode):** a grounded `attack` whose clip lifts it (vel.y > 0.02) now leaves the ground (physics.js); `fallspecial` on the ground lands (stateMachine). Donkey Kong's and Link's grounded spins hop into the air version in arena (`HOP_UP`). Measured rises: Falcon 7, Fox 15, Marth 4.9, Donkey Kong 4.5, Luigi 4.5, Link 2.5 m; all end standing.
   - **Controls:** C = crouch (fast fall / hitfall), down special moved to V, fighter swap to Tab. The pointer-drag camera handler no longer runs in arena or with the mouse captured (it clamped pitch to >= 0.05 while a button was held: the "camera locks / can't aim up" bug).
   - **Legs/waist (clips.js `legPose`):** legs keep striding in moving attacks (`arenaDrive(mul, stride)` advances `FT.phase`); the hips go only `HIP_W` (0.55) of the way to the legs' clip, leg roots are re-parented so the legs match their clip exactly, and the leftover turn is spread along the spine path (hips to torso, bone k takes (k+1)/n); leg turn clamp 1.0 rad. With a weapon out the same spine bones lean the upper body to the crosshair pitch (hands +27 cm aiming up 0.8).
   - **Weapons (`GUNS` in arena.js):** Falcon shotgun (6 shells, 8 pellets x 2.5, falloff past 7 m), Marth revolver (6, 7 dmg), Donkey Kong two-shot elephant rifle (24 dmg, big knockback), Luigi green-flame bursts (3 bolts, `fireShot` in projectiles.js, bolts with `h` 1), plus Fox's laser and Link's bow. Hitscan (`fireScan`): raycast against the map colliders + capsule test on targets, spread from `srnd`, one combined hit per target; auto reload when empty or after 2.5 s idle; ammo on the HUD. Tracers are effects (skipped in rollback re-runs via `isQuiet`). Placeholder models are built in code (`gunModel`), positioned at the hand each render and aimed by pitch; Luigi's hands glow. Upper-body aim pose is the jab's strike frame (Luigi: his fireball push).
   - `gearHit` (projectiles.js) now clears its hit group afterwards, so repeated shots on the same target land (Link's arrows in weapon mode never could hit the same target twice).
   - **Melee reach (arena only):** hitbox radius x1.3 + 0.3 m, grab boxes + 0.3 m.
   - Checked by script on all six fighters: every special starts, up specials rise and land, every gun deals damage, legs stride through a moving jab; platform `determinismTest()` passes. Not checked online since these changes.

28. Arena tuning from playtest 2 (2026-12-01).
   - **No hitstun in arena** (user's call): `applyHit` calls `arenaKnock()` instead of entering hitstun; the move keeps playing unless the hit launches the victim into the air (then `air`, no tumble or knockdown). The launch stays on the velocity: steering works on the fighter's own part (`withLaunch` sets the launch, `kbDir * kbN * KB_DECAY`, aside). While the launch is above 0.12 m/frame you can't jump or dodge out (attacks and abilities still work); a dodge then marks a tech, which saves you from a wall splat if a wall comes within 20 frames. Splats need a launch above 0.15 m/frame (or guard-break hitstun) and 0.4 m/frame into the wall. Guard break and the death fall still use hitstun.
   - **Physics (shared with platform mode):** horizontal movement is split into steps of at most 0.25 m, each resolved against walls; launches used to tunnel into walls (and miss splats).
   - **Damage:** health loss x2.5 (`DMG_MUL`; knockback still uses the raw damage). Fox's laser 9 frames between shots, shotgun pellets 2.
   - **Weapons:** 0.7x move speed with the ranged weapon out (`GUN_SLOW`). Aim assist (`aimAssist`): a target's chest within a cone of min(0.14, 0.045 + 0.7/dist) rad pulls the shot 75% onto it (hitscan, flames, laser, arrows). Bullet capsule radius 0.75; laser, flame and arrow hit radius +0.25.
   - **Melee (arena):** hitbox radius x1.5 + 0.45 m, and a second test point 1 m further ahead (a wide frontal arc); grabs + 0.65 m. Jab connects at 3.5 m.
   - **Health bars:** a green-to-red bar under each other fighter's name tag (fighter.js `renderOne`, `.ptag .hpb`).
   - **Moves:** Falcon's side and down special travel x2.2 in arena (`m.arenaK` in clips.js `rootMotion`): 12.8 m and 14.5 m. Link's air up special launches at 0.33 in arena (5.3 m, was 2.6).
   - Checked by script: fsmash 50 of 175 health and the victim keeps control; gun run speed 18.3 -> 12.8 m/s; a shotgun shot aimed 3 degrees off at 15 m lands; splat at 36 m/s, none at 18, tech saves; platform `determinismTest()` passes. Not checked online.

29. Arena tuning from playtest 3 (2026-12-01).
   - **Fox's laser gun is hitscan** (`GUNS.Fox`: 24 rounds, 7 frames apart, 3.6 dmg, reload 90; ~81 health/s on target) with a placeholder blaster model; his E ability still fires the old bolts. **Shotgun** tighter and stronger: spread 0.04, range 16 m (full damage to 5 m), 8 x 3 dmg, more knockback.
   - **Dodges:** roll speed x1.6 in arena (about 4 m), air dodge 0.52 m/frame; at least 50 frames apart (`DODGE_CD`), at most 3 in any 8 s (`FT.dg0..dg2` timestamps, shown as dots by the guard bar), and attacks, abilities and gunfire are locked for 36 frames from the dodge's start (`FT.atkLock`; moving and jumping are free). Wavedashes don't count.
   - **Short hop / wavedash:** arena jumps have a jump squat again (`JSQ`, up to 4 frames, keeps speed): Space held at its end = full hop, else short hop; letting go in the first 8 airborne frames also cuts to a short hop (keyboard taps are longer than the squat). Dodge during the squat = the platform `wavedash()`. Hold Space to bunny-hop still works (lands into the squat).
   - **Wavedash = the 3D Brawler's (2026-12-03):** the jump-squat dodge uses the fighter's `wdSpeed` and an air dodge that lands is a waveland (10 frames of lag), both x `WD_K` (`RUN` x `SPEED_K`). Arena handles `land` itself (traction x 0.75 while `slideT`), and `slide()` keeps the fighter sliding, standing, while the stick stays on the direction or is let go, before `arenaDrive` can turn it into a run. Before this the drive ended every slide in about 4 frames (under 1 m for everyone; Luigi now about 4.9 m, Falcon 2.9 m).
   - **Homing (`lungeStart` / `arenaLunge`):** an aerial started with someone within 5.5 m and ~63 degrees in front turns (capped 0.22 rad/frame) and drifts (capped 0.07 m/frame per frame) toward where they'll be, arriving ~1 m short, with a capped height correction, from the start until its last active frame (max first + 14) or until it connects. Dash specials (Falcon's and Luigi's side specials, `DASHES`) turn toward a target within 16 m and ~43 degrees at a quarter of that rate, bending their velocity too. Measured: 12/16 aerials (4 fighters, nair + fair, both sides) land on a target strafing at 9 m/s from 3.5 m, 9/16 at 15 m/s.
   - **Falcon's side special (shared with platform):** the strike only follows if someone is in reach (`inReach`, 1.4x wider in arena); a whiff ends after the start (79 frames) instead of always striking.
   - **Fox's up special in arena:** he turns with the camera while charging and launches along the camera's yaw at its pitch + 0.45 rad (clamped -0.6 to straight up): aimed level and to the right he went 13.8 m right and 5.8 m up.
   - Platform `determinismTest()` passes. Not checked online.

30. Skins (2026-12-01): alternate models on the same rig and bones. `CHARS[id].skins = [{ name, model }]` (characters/index.js; entry 0 is the usual model). Fox has 'Classic' and 'No shades' (`models/Fox-skin2.glb`, from the user's `model_skin8.glb`: identical 45-joint rig).
   - Each fighter has its own `S.skin` (a bound field in context.js `SF`). `setCharacter(id, skin)` (registry.js): this player's pick per character is in localStorage `skin:<id>`; a different skin unloads the loaded model (`unloadModel`) and loads the skin's file through the normal loader, so a skin can have entirely different meshes. `GLBS[id].path` says which skin's model it is; a load that finishes after another skin was picked is dropped.
   - Sizing: every skin uses the usual model's mesh height and floor (`CHARS[id].box`, measured from skins[0], loading it first if needed), so hats or coats don't change the scale, bones or hitboxes.
   - UI: `#skinPick` under the fighter buttons (hidden for fighters with one skin). Online: `pick` carries `skin`, the lobby shows it, `start` sends `skins`, `addFighter(slot, char, skin)`. Arena bots wear a random skin.
   - Checked in the browser: switching skins swaps in a new model object from the new file at the same scale with the head bone in the same spot; the pick is remembered. Not tested online.
   - Adding a skin: drop the .glb in `models/`, add `{ name, model }` to that character's `skins` (add a first entry for the usual model if it has none yet); `build-artifact.py` packs it automatically.
   - **Parts:** a skin can also have `parts: { 'models/<usual prop>.glb': 'models/<replacement>.glb' }`, applied to held props (`CHARS[id].props`), thrown gear (`CHARS[id].gear`, in projectiles.js `dress`, by the thrower's `S.skin`) and Marth's `swordModel`. Replacements are authored like the originals (same bone space and scale). A loaded model remembers its skin index (`GLBS[id].skin`), so two skins can share a body model and differ only in parts. Checked with a throwaway in-page skin: Link's shield on joint_28 was replaced by another file's mesh.

31. Match menu, HUD, sounds, reload, Fox fixes, Falcon's gun (2026-12-01).
   - **Menu (online.js `gameMenu`):** opens when the mouse is let go (Esc) during a match, or Esc without pointer lock. Online: Resume / End match (host only: `decide('Match ended')`, leader wins) / Leave room. Offline it pauses (`tickOK`) and offers Quit to main menu (reload).
   - **HUD:** arena HUD rebuilt as one bottom-centre dock (`.adock`: abilities, health bar with the number inside, weapon name + guard bar + dodge dots); ammo beside the crosshair (`#ammoX`, "Reloading" while reloading); score top centre; controls list hidden behind K (`#keysArena`), hint bottom-left; shared panel tokens (`--hud-bg`, `--hud-edge`, `--hud-r`) and 6 px radii on the other panels; `body.arena` while in arena.
   - **Reload:** T (`reload` input bit) reloads a gun that isn't full.
   - **Sounds (`sounds/arena`, keys `a*` in `SOUNDS_COMMON`, `sfxAt(key, pos)` fades with distance from the camera):** each gun's shot and reload (`GUNS[id].snd` / `rsnd`), shotgun pump after each shot, Fox's laser ability, reflector, flames, bow pull/shot, arrow impacts (flesh / wall) and near misses, bullet whizzes past you, health pack, jump pad, your K.O.s. `sounds/New folder` is ignored (empty). Sound pack file names are sanitised like model packs.
   - **Fox:** the Static Field's ring shows once (not again each hold loop); in arena a held field reflects any projectile or bullet (`m.proj` on shot hits, set in `gearHit`; bolts' `ns` hits) back at the shooter as an energy shot (`arenaReflect`, bolt kind 2) with that hit's damage, while melee still hits him. Side-special end is cancellable a third of the way in (`m.arenaIasa`, honoured by the arena cancels).
   - **Falcon's gun:** `models/Falcon-shotgun.glb` (from `FalconGun_NoTransmission.glb`), loaded via `GUNS.Falcon.model` and fitted by `fitGun` (longest side to +z, 0.95 m; `FIT[id]`: `flip` turns it round, `roll` turns it over, `grip` = hand position from the back, default 0.33). Falcon's needs none: the striped end is the muzzle (user-confirmed), handles down.
   - **Authored weapon holds (`GUNS[id].pose`):** Falcon's gun hold comes from the user's Blender pose (`work folder (temp files)/Falcon_gun_hold new.glb`: posed armature keyframed as an action, the gun's empty unparented). `src/characters/Falcon-hold.js` holds each bone's local q/p and the gun mesh's 4x4 relative to `joint_23` (extracted with a numpy script: apply the action's first frame to the nodes, then inv(world(hand)) * world(FalconGun)). In arena it becomes a one-frame clip (`makePoseClip` in clips.js) played as the upper-body overlay, and the gun (`S.GLB.heldGun`) rides the hand bone with that matrix. The arm-IK hold (`G.hold`, `arenaHoldGun`, `armIK`) is still in the code for guns without an authored pose. Note: Blender only exports a pose inside an action.
   - **Weapon out:** the double jump plays the plain jump clip (`airAnim 'jump'`), not the flip, which spun the legs under the aimed torso.
   - **Luigi's flames:** 3-shot bursts 4 frames apart every 20 frames, 1.4 m/frame, 45-frame life, 4.5 damage; `flameHoming` (projectiles.js) bends a flame up to 0.022 rad a frame toward an enemy within 25 m and 0.3 rad of its flight. Measured at 15 m: 101 health/s on target (or 1.5 m off), 0 at 3 m off, 45/s on a 15 m/s strafer.
   - **Link (arena):** run x1.4 (`SPEED_K`, 14.4 m/s melee); the bow draws fully in 30 frames (`BOW_FULL`), 10 frames between arrows; arrows fly 2.6-3.4 m/frame for 40 frames, do 7-16 (+ data damage), hit with twice the radius, and step along their flight checking fighters before walls (no homing). Six arrows in the pool (`GEAR_KINDS`, shared with platform mode). Measured at 20 m: 100 health/s on a still target. His and Donkey Kong's grounded up specials play on the ground again (`HOP_UP` empty); the air versions still rise.
   - **Human skin parts:** the skin folder's bow, arrow, bomb, boomerang and hookshot files are byte-identical copies of the usual ones (only shield, sword, sheathed sword differ), so they look unchanged; the code loads them correctly.
   - **Melee jab strings (arena, `jabString`/`STRING`):** left click on the ground is jab1 > jab2 > jab3 (ftilt if a fighter has no jab3); Marth and Donkey Kong jab1 > jab2. Rapid jabs and the aimed-up utilt are off. The last hit knocks back harder (`FT.jabFin`: bkb x1.3 + 25, kbg x1.15, in hitboxes.js `hitDummy`). When a string ends, melee cools down (`FT.meleeCD`): `JAB_CD_HIT` 45 frames if any hit landed, `JAB_CD_MISS` 62 if it whiffed; a neutral air counts as a one-hit string. Falcon's jab3 launched 11.8 m/s vs 1.2 for jab1.
   - **Fox:** laser gun hits are damage only (`GUNS.Fox.dmgOnly`, an `ns` hit that his reflector can still return); his E laser's bolts knock back a little in arena (bkb 12, kbg 25).
   - **Arrow trails:** a fading additive cone behind every arrow (projectiles.js `renderGear`), up to 5 m in arena.
   - **Ability cooldowns (arena):** `ABIL_CD` (frames from use, per character and ability), counted down in `FT.cd_<move>` and shown on the HUD box. Fox's side special: 90.
   - Checked by script: reflected 20-damage shot -> 50 health off the shooter, 0 to Fox; melee through the field 20; side special actionable after 35 frames; T reload; Esc menu opens/closes. Not checked online.

31. 2D mode (2026-12-01): the platform fighter played side-on like Smash / Rivals (menu button "2D (side view)", online lobby mode `2d`: 3 stocks). Same fighters, movement, knockback and attribute values. Gated by `S.d2`; `set2D(on)` in `src/mode2d.js`.
   - **Stage** (`src/world/stage2d.js`): Melee's Battlefield in metres via MU (edges +-7.87, side platforms 2.3-6.62 at 3.13, top +-2.16 at 6.26; blastzones x +-25.76, top 23, bottom -12.5), built on the plane `z = Z2` (-600) in the shared collision world. Ledges are the two ends (recovery.js `setEdges`/`edgeOf`). Everything stays on the plane: fighter.js `onPlane()` (z clamp, facing snapped to +-pi/2 except in `turn`), dummy.js clamp; `turnToward` flips at once in 2D.
   - **Input:** the frame keeps its shape; in 2D `F.z` carries the stick's up / down (down positive) and `applyInput` sets `IN.y` (up) with `IN.z = 0`. `capture2D()` (input.js) sets upMod / downMod / crouch from the stick's sector, and while holding a grab a fresh push throws. Keys: A/D move, W/S up/down, Space jump, J or left click attack, K or right click special, Q/U smash, Shift/L shield, F/; grab, X walk. Pads (`pad2D`, controllers.js): Smash GameCube layout: A, B, X/Y jump, flick-up tap jump, flick + A smash (3-frame window), L/R shield (+A grab), Z grab (air: aerial), C-stick smashes / aerials / throws. Up smash and up special come out of the jump squat (stateMachine.js).
   - **3D aids off in 2D:** lock-on, auto-facing, drift assist, mouse camera. DI uses the full stick (`applyDI(..., sy)`). Air dodges follow the stick (up included). Angled tilts/smashes follow the stick's up/down. Smash and grab in the air are aerials by the stick.
   - **Camera** (`updateCamera2D`, camera.js): side-on, fov 38, frames every fighter and the dummy.
   - Checked by script: ledge grab and climb, tilts, aerials, up-B, an fsmash K.O. on the dummy at 90%, DI (44 -> 57 degrees holding up), a mocked pad (flick smash, tilt, tap jump, C-stick bair and up smash, Z grab, shield and spot dodge), `determinismTest()` passes in both modes. Not tested: online 2D, real controllers.

32. 2D tuning from playtest (2026-12-01).
   - **Hitstun in 2D is Melee's** (x1, throws x1): melee.js `stunMul()` / `throwStunMul()` return 1 when `S.d2`; 3D and arena keep `HITSTUN_MUL` 1.5 and `THROW_HITSTUN_MUL` 2.
   - **Traction (2D only):** state.js `friction()` doubles on the ground above the fighter's walk speed (Melee). Falcon's full run stops in 11 frames / 1.2 m. The user said traction should be tighter "in the physics engine" generally; ask whether 3D should get it too.
   - **Shield stop (2D only):** actions.js `shieldStop()`: shield from dash or run keeps 15% of the speed and never rolls (0.11 m from a full dash).
   - **Up special reversal (all modes):** actions.js `upbReverse()`, called in the attack and aerial states: in the first 12 frames of any `uspecial*` move, the stick pushed away from the facing (2D: behind; 3D: more than 0.6 rad off) turns it round once, momentum included (`FT.ubRev`). Checked on all six fighters; Falcon's rise goes 1.97 m back toward the stage instead of away.
   - `determinismTest()` passes in 2D and 3D. Published to the Artifact (version 47).

33. Arena: Red Mesa (2026-12-02). A second, open arena map (menu button "Arena: Red Mesa"; Foundry is still "Arena: Foundry" and the only online map). Offline only.
   - **Map** (`src/arena/mesa.js`, world offset (-1100, 0, 1100), radius ~140 inside a cliff rim): sunset desert heightfield with strata colours, shader sky dome, dust. Landmarks: the Crown (a shelf at 12 m, the spire top at 22.4 with the King rune), the town along z = -60 (water tower: Crit, gas station canopy: Strength, a rooftop Ham), the Gulch (12 m concrete walls at x = 62 +- 5.5, Reflect on its pedestal: built for wall-running), the Sun Gate arch (Agility on top at 17), the motor pool shed (Warthog), a ring road with kickers. `ARENA.look` sets sky, fog, view distance (camera far 1600), sun and hemisphere light (arena.js `setLook`; the stage look is restored on exit). `useMap(id)` (map.js) swaps the map into the shared `ARENA` object.
   - **World** (`src/arena/world.js`, plain state, `ARENA.world`): `worldTick` once a frame from the first fighter's `arenaTick`, `fighterWorld` per fighter, `worldFrame` per render frame.
   - **Runes (TF2 Mannpower):** held until death, then dropped where you died (home after 30 s). Crit x1.75 damage, Strength x1.6 knockback (`m.kbMul`, both knockback branches in takeHit.js), Agility x1.35 run speed, Reflect sends shots and projectiles back (`arenaReflect`) and turns rockets round, King: all four. Hook: `worldHitMod(m)` in takeHit.js after blocking.
   - **Pickups (slot 3, `FT.wpn = 2`, `FT.pick = { id, n }`):** Rocket Launcher: 4 rockets, no reload, 1.5 m/frame, 7 m blast (38 at the centre, 40% at the edge), the shooter takes 30% and a big push (rocket jumps). Ham (spawns half as often): a single forward tilt / forward air with +85 base and x1.9+45 growth knockback, +6 damage; 4 hits, misses don't count (`FT.hamSwing`, `FT.hamUsed`).
   - **Vehicles (G: in / out, nearest free seat; state `ride`, physics skipped):** Jeep (HL2 buggy: driver aims and fires the tau cannon, hold right click to charge), Warthog (driver, passenger, gunner on the chaingun), Mongoose (one seat, fastest). Halo-style driving toward the stick direction, Space brakes. Ground from four corner samples (pitch / roll), walls by spheres, ramps launch. Running people over (>0.12 m/frame) hits like a gear hit from the driver. Damage, destruction (an explosion), respawn after 20 s, idle return home after 45 s. Engine: a Web Audio synth.
   - **Citizens:** 12 HL2 male citizens (`models/arena/citizen-*.glb`, animations in `citizen-anims.glb`, voice in `sounds/citizen/`) walk the node graph (`MESA.npcNodes` / `npcLinks`), idle, wave and talk; gunfire, rockets and fast vehicles nearby make them cower and run (`npcAlarm`). Any hit (shot, melee hitbox, bolt, arrow, blast, vehicle) gibs them (`npcRay`, `npcPoint`, `gib`): blood, bone gibs, a decal. They come back after 25 s away from players.
   - **Wall-running (GunZ):** jump in the air at a wall (touching it, or within ~0.5 m: `wallProbe`): moving along it, `wallrun` (up to 80 frames, light gravity, body tipped toward the wall); into it or still, `wallclimb` (30 frames, vaults over the top). Jump again to kick off. Three per air time (`FT.wallJ`).
   - **Melee cooldown meter:** `#meleeX` beside the crosshair fills as `FT.meleeCD` runs down (`FT.meleeCDmax`). Also `#runeTag` and `#usePrompt`.
   - **Assets:** Source models converted with a scratch MDL/VVD/VTX/ANI converter (Source animation flag bits: RAWPOS 0x01, RAWROT 0x02, ANIMPOS 0x04, ANIMROT 0x08, RAWROT2 0x20); DAE/OBJ props (vehicles, power-ups, weapons) converted in the browser. All in `models/arena/`; HL2 sounds in `sounds/hl2/`.
   - Checked by script: models and animations load, vehicles grounded with turret / wheel parts, a blast gibs a citizen, the Jeep drives (0.42 m/frame), wall-run and wall-climb trigger. Not tuned by play yet: turret aim signs, the Warthog's seats, vehicle handling, the spire route.

34. Arena hitstun, wall movement and momentum (2026-12-03). Supersedes "no hitstun" in entry 28 for melee.
   - **Hitstun (arena.js `arenaKnock`):** melee hits (`m.melee`: hitboxes that aren't shots) put the victim in `hitstun` (no attacks, specials, weapons, jumps or dodges; a slight drift, `arenaStunDrift`). Stun is decoupled from knockback: a jab string's early hits stun until the next hit can land if it's thrown at once (`m.link` = `arenaLink`, worked out by the attacker, +6 slack); everything else stuns `max(8, 0.32 * kb - 6)` frames, well short of the launch, so victims are often still flying but free to act. Shots, rockets and so on still only knock back. Ending hitstun in arena leaves `fall`, not `tumble` (no knockdown once free). An interrupted string doesn't cool down.
   - **Surfaces:** a missed tech in hitstun with a launch at least `BOUNCE_KB` (0.25 m/frame, kb ~72) bounces off the floor or a wall (`arenaBounce`), the first bounce x1.25, later ones x0.8; below that, floor = knockdown, wall = stop. Wall splats need the launch itself at `SPLAT_KB` 0.5 (kb ~145) with 0.4 m/frame of it into the wall; only the launch (`kbN`) counts, never the fighter's own speed.
   - **Walls:** a jump at a wall wall-runs only when moving within ~40 degrees of its line and not facing into it (`WR_INTO`, `WR_FACE`); otherwise it's a wall jump (wall-climb no longer starts). Wall-runs take the full incoming speed (`FT.wallIn` remembers the speed into the wall that the collision removed), wall-run kicks keep all of it, wall jumps send back the speed they hit with.
   - **Momentum:** the double jump never slows you (below 0.9x run it redirects to the stick, faster it turns at most 0.6 rad). Bunny-hop strafing cap 2.4x -> 5x run (`BHOP_CAP`); physics steps up to 12 per frame.
   - **Melee cooldown:** an L-cancelled (arena: Shift in the air) or hitfallen aerial clears every melee cooldown (`arenaLCancel`); nothing else does.
   - Checked by script (Falcon vs Falcon bot): jab2 stun 11 linked into jab3; jab3 stun 20 with the launch carrying on to frame 48; console clean. Wall-run / bounce / bunny-hop not checked in play.

35. Main menu overhaul (2026-12-03). `src/menu.js` + the `#overlay.mm` markup and the `.mm-*` styles at the end of `css/game.css`: a Melee-inspired look (navy cyber grid, a perspective floor grid, blue-framed panels with slanted tabs, gold buttons, yellow selection, a white-framed description bar). Pick a game mode (`data-gm`: platform, 2d, foundry, mesa; remembered in localStorage `gameMode`), then Training (main.js runs that mode offline) or Create room (sets `NET.mode`; disabled for Red Mesa, offline only). The long description paragraph is gone. The fighter panel shows the name; the fighter itself stands at the stage centre in the 3D view playing a random victory clip (`menuFrame`: `fighterTick` with no input at 60 Hz, a fixed camera that frames it on the right, the stage and dummy hidden and a navy background while `body.menu`). Sounds (sounds/): `menu click` on menu buttons, `menu back` on Leave / Resume / Quit and disabled buttons, `pause` when the in-game menu opens, menu music `sounds/music/menu music (beginning|loop).wav` played intro-then-loop (`menuMusic` in audio.js) while the menu or lobby is up. The game loop now survives an exception in a frame (logged as `[frame]`, max 5): a guess at the Red Mesa solid-orange screen in the Artifact (a frame failing while things are half-loaded), which never reproduced locally. `sounds/common ko.wav` is new and unused.
36. One Arena mode with a map pick, Red Mesa online, power-up rework (2026-12-03). Supersedes "offline only" in entry 33 and the rune drops.
   - **Menu (menu.js):** the modes are Platform, 2D side view and Arena; picking one opens a second step listing its maps (`MODES[m].maps`: Floating Stage; Battlefield; Foundry and Red Mesa), with Training, Create room and Back. Saved as localStorage `gameMode` + `gameMap` (old `foundry`/`mesa` values map to arena). main.js starts `startArena(gameMap)`.
   - **Lobby (online.js):** `NET.map` ('foundry' | 'mesa'), a host-only map row (`#mapPick`, shown for arena), sent in `lobby` and `start`; `arenaOnlineStart(map)` runs `worldStart()`. GO also waits for `arenaReady()` (Red Mesa's static props join the collision grid when their models load). The win pose on Red Mesa is the Crown's shelf (last spawn).
   - **Red Mesa netcode:** the world rolls back with the fighters. world.js `saveWorld` / `loadWorld` / `hashWorld`, called from rollback.js (`st.w`, also through `encodeState`/`decodeState` for host corrections): rune and weapon timers, vehicles (all physics and gun fields, seats and run-over cooldowns stored by slot), physics props, citizens (position, node, state, timers, alive, `life`), rockets (by id; meshes reused or rebuilt). Citizens' decisions, the Ham's chance and vehicle gun spread use `srnd`; their starting spread uses a fixed-seed generator. Visual-only: ragdolls, gibs, decals, explosion flashes (`isQuiet` re-runs skip ragdoll blasts/pushes and decals). Online, ragdolls don't stop or take shots (`ragSim`). A citizen's body is keyed `N.i:N.life`, so a re-run death reuses it and a death a rollback took back removes it; worldFrame picks the citizen's clip from its state each frame. `FT.pick` is replaced, never mutated (saved states hold the old object).
   - **Power-ups:** none at the start; each pedestal's first rune comes after `first` frames (Crit 20 s, Agility 30, Strength 40, Reflect 50, King 2 min), then `respawn` after it's taken (45 s; King 2.5 min). A rune lasts 30 s (`RUNE_LIFE`, `FT.runeT`, shown on `#runeTag` as seconds) and is lost on a K.O. (no drops).
   - Checked in the browser: the menu steps; Red Mesa training with 2 bots, 400 scripted frames with a rocket blast, citizens walking and fleeing: live run, reload + re-run and the JSON-encoded state all hash the same; pickup gives 30 s and sets the pedestal to 45 s, expiry and death clear it; console clean. Not tested with two tabs or two machines.
37. Skin swaps, Marth's sword, victory end loops, title (2026-12-03).
   - **Skins (files swapped on disk, paths unchanged):** Falcon `falcon.glb` is now the Patriot model, `falcon-skin2.glb` the old default ("Respawn"); Fox `fox.glb` is No Shades, `fox-skin2.glb` "Shades"; Boy From Pluto `pluto.glb` and `pluto-*.glb` props are the human model, `pluto human skin/model_skin9*.glb` the old alien one ("Zora"). Defaults are named "Classic". Pluto's human mesh is 0.5% taller, so `CHARS.pluto.sizeBy` (rig.js) keeps sizing from the Zora model: same scale and hitboxes as before.
   - **Marth's sword:** `swordAt` [0, -0.05, 0.16]: the grip is in his palm (it sat 1.8 units off it). The blade still runs along joint_24's x like his sword hitboxes, which sit 1.76 units to the side (inside their radius). The user confirmed it looks right.
   - **Victory loops (clips.js):** most `victoryN_loop` clips don't start where their victory ends (Marth up to 161 degrees), which snapped into odd poses on the menu. At load, a loop clip that differs by more than 20 degrees on any bone is skipped (`C.endLoop`) and the victory holds its last frame (looping the end frames looked twitchy; the user chose a single held frame). Luigi keeps his loop clips. Menu sounds play unpitched (`sfx(..., vary = false)`).
   - Main menu title: "Arena Smash" (the `<title>` / Artifact title is still "Platform Fighter").
   - The Artifact still holds old-named packs (baron, dave, donny, ganno, spark models and character scripts) from before the rename; `publish_files` `remove` was refused (the Artifact belongs to another organization), so they stay. Unused by the build.
38. Arena online: up to 32 players (2026-12-03). Platform and 2D stay at 4.
   - `NET.players` has 32 slots; `roomCap()` in online.js (32 in Arena, else 4) limits joins. The host can't switch to Platform/2D while slots 5+ are taken. The lobby lists only taken seats plus an "N open seats" line (`.slots.many`, 2 columns).
   - `COLORS` (targets.js) has 32 entries (slots 5+ generated by golden-angle hue). Extra players share spawns: the second ring stands 1.6 m further toward the middle (`arenaOnlineStart`).
   - Host relay: with more than 4 players, relayed inputs are queued and flushed once per host tick as one `{t:'ins', a:[...]}` packet per player (otherwise ~60k sends/s at 32). `ak` is now indexed by position in the session's `slots`.
   - Cost: `simMatrices` (fighter.js) replaces the tick's two `fRoot.updateMatrixWorld(true)` calls, skipping leaf meshes (the sim reads only bones and joints). 34 fighters on Red Mesa: tick 6.2 to 4.7 ms, 8-frame rollback 50 to 27 ms, determinism test still matches. Input `DELAY` is 3 frames in rooms of more than 8 (set in `rbStart`), else 2. Not tested with real 32-player traffic.
39. Stand-in body (body.js, seen while a model loads) is now a plain mannequin: tapered chest, belt, gloves, boots, eye slits. The orange-fruit look (round belly, sprout, blush, big eyes) is gone. Joint positions are unchanged (hitboxes and moves rely on them); `fEyes` are the slits (blink still works).

## How the user works (important)

- **They're watching their usage limit.** In this long session, small changes became expensive.
  - Keep turns lean: edit precisely, and verify with one targeted check rather than many screenshot passes.
  - Skip browser verification when told to.
  - Prefer fresh sessions for new pieces of work.
- **They give art direction by reference** to the archetypes (Melee or Smash animations, for feel only) and by screenshots. They expect animation to read clearly: no stiffness, no clipping, feet planted, heads facing where they should.
- **Feels like Melee.** The game and engine are tailored around being a 3D brawler instead of a 2D platformer, but it is very important that the feel of the characters and movement are comparable, with you and the user making game design decisions based on that.
- **Combining games.** Various content in the game is imported from the user's own copies of various games, such as Melee or Half-Life, recreating the exact way it functions in the user's game engine. Content imported from other games must maintain accuracy to their original functions from their respective games. Assets are taken from the user's own copies.

## Open ideas, not requested

- **Donkey Kong's stats:** tune his movement and weight.
- **Previews:** render the other models with `tools/model-preview.html`.
- **Sounds:** add sound folders for Marth, Donkey Kong and Luigi once the user provides them. They currently use only the common sounds.
- **Hardware tests:** test the controllers and the GameCube adapter on real hardware.
- **three.js upgrade:** move from r128 to the current version (the split is done). Expect color-space and lighting changes in r152+ and r155+.
12. Online P2P (2026-11-29): `src/net/` — `net.js` (`NET` state + hooks), `online.js` (PeerJS rooms by 5-letter code, peer id `pfgt-<code>`; host is the hub and relays everything; lobby with character select + Ready; 3 stocks, 8:00 timer, host decides the winner; victory screen), `puppet.js` (remote fighters posed from streamed bone quaternions at 30 Hz, `targets()`, `touches()`, `lockTarget()`). Hits are attacker-detected and sent to the victim, who applies damage/knockback/`hitstun` itself (`takeHit`). Win animations: `src/characters/wins.js` (`CHARS[id].win`, state `victory`). Grabs/pummels/throws on players: the grabber streams `gt`/`gp` (who it holds, where), the held player sits in state `grabbed` at that spot; release/escape messages end it. Counters: a move with `counter: [first, last]` + `onCounter` (Marth's Riposte) turns an incoming hit into the counter. Not done: rollback netcode, grab mashing. PeerJS loads from jsDelivr and signals via the public 0.peerjs.com broker.
13. Rollback netcode, phase 1 of 4 (2026-11-29): the foundation. Done:
   - **Input frames:** the simulation no longer reads devices. `captureInput()` (core/input.js) turns keys/pads/touch into a frame `{ x, z, held, press, aim, lock }` (world-space stick quantized to ±127, `ACTS` bitmasks, aim in milliradians or `NO_AIM`); `applyInput(F)` feeds it (IN, held(), BUF presses, AIM, L-cancel, `FT.lock`). `fighterTick(F)` takes a frame (live play captures one). Sim code uses `FT.lock`; `S.lockOn` is only the camera's.
   - **Sim RNG:** `srnd()` in core/util.js (saved with the state); `rnd()` is effects only. Keep gameplay randomness on `srnd`.
   - **Save/restore:** `src/net/rollback.js` — `saveState()`, `loadState()`, `stateHash()`, `resimulate(state, frames)` (mutes audio via `resimMute`, particles via `setQuiet`), and `determinismTest()`: all five fighters replay bit-identical; restoring and re-running 8 frames costs ~0.4 ms per fighter.
   Next phases: (2) multiple simulated fighters — make the fighter context swappable (FT, CUR/TGT, BUF/IN/AIM, S.charId/FA/MOVES/LOOK/GLB, one model instance per player) so every client simulates every player; hits apply directly in the sim instead of `hit` messages. (3) The session: exchange input frames (unreliable, with redundancy), input delay ~2 frames, predict missing remote input (repeat last), save state each frame, roll back on mismatch, cap at ~8 frames, periodic `stateHash` desync check. (4) Remove puppets/state streaming; spawn/respawn must stop using `S.camYaw` (fighterSpawnAt) since that's per-client.
14. Rollback netcode, phase 2 of 4 (2026-11-29): several simulated fighters. Done:
   - `src/fighter/context.js`: a fighter context holds one fighter's FT, CUR/TGT, BUF/IN (held bits are now `IN.held`), AIM, GRIP, stand-in body (`makeBody()`), loaded models (`GLBS`, one instance per fighter), shot pools (`makeShots()`), and its S fields (charId, FA, MOVES, LOOK, WIN, GLB, hitstop). The modules export these as `let` bindings; `bindFighter(C)` repoints them all (ES live bindings), `withFighter(C, fn)` nests. `FIGHTERS[0]` is the local fighter and wraps the original module state. `addFighter(slot, char)` / `removeFighter`.
   - `simTick(frames)` (fighter.js) ticks every fighter in order; `main.js` calls it. Hitstop is per fighter. Hits on another sim fighter apply right away in the attacker's tick via `applyHit()` in the new `src/fighter/takeHit.js` (also used for online `hit` messages), so there are no trades yet. Grabs/pummels/throws/escapes work between sim fighters (`beGrabbed`, `releasedFrom`, `freeHeld`). Damage and invincibility are now `FT.pct` / `FT.inv` (NET.pct / NET.inv are gone).
   - Targets/lock-on include other sim fighters; contexts act as targets (`pos`, `vel`, `grounded`, `pct`, `rpos`, `k`).
   - Training: **B** adds/removes a sparring partner (next character, neutral input, "CPU n%" tag, respawns at (0,0,-4) and counts as a K.O.). It runs through the same code, as a visible check of the multi-fighter sim.
   - `saveState`/`loadState`/`stateHash` cover every fighter. `determinismTest()` now adds the partner and scripts both: same hash on all three runs, ~0.4 ms per 8-frame rollback with 2 fighters.
   - Online still uses puppets + streamed state (unchanged behaviour); phase 3 switches it to input exchange. Not re-tested two-tab online after this refactor.
15. Rollback netcode, phase 3 of 4 (2026-11-29): online matches now run on rollback. Done:
   - `src/net/session.js`: input frames `[x, z, held, press, aim, lock, quit]`, DELAY 2, sent every tick on the unreliable channel from the oldest frame anyone hasn't acknowledged (`ak` per slot, max 24 per packet). Missing remote input is predicted (last one held, no new presses). State saved before every frame (ring of 32); a late input that differs from the guess loads that frame and re-simulates silently. Stalls if more than MAX_RB (8) frames past the inputs it has; a machine ahead of the others (frame-advantage estimate from `fr`/`adv` in each packet) waits one frame in four. Desync check: every 120 frames (not 0) a `stateHash` of a fully-confirmed state is exchanged (`hash` messages); a mismatch sets `RB.desync` and warns in the console. Debug: set `RB.debug = new Map()` before a match to record `hashParts()` (per-fighter values by name) at each checksum frame, then compare two machines.
   - Match flow (online.js): `start` carries everyone's character; each machine builds the same fighters in slot order (`LOCAL` is this machine's fighter; `FIGHTERS` sorted by slot), `resetFighter()`s them, spawns at `SPAWNS` (stage.js) facing the middle, `setSeed(12345)`. GO waits for every model to load (up to 5 s extra): the hitboxes ride on the bones. K.O.s, stocks and respawns happen inside the sim (`matchKO` in fighter.js; `FT.stocks`, `FT.dead`). The host calls the result once it's older than any rollback (MAX_RB + DELAY + 2 frames) or at 28 800 frames (8:00); then the winner plays the victory pose at centre stage and everyone else steps off. A player who leaves: the host sends `gone` with their last inputs and the frame they quit at; from then on they're simulated with a `quit` input, which takes them out.
   - Determinism fixes found by the two-tab test: stick/aim values are `| 0` (a `-0` locally arrives as `0`, flipping `atan2` between -pi and pi); `resetFighter` clears CUR/TGT keys; the checksum no longer includes bone positions (between ticks the renderer has moved the model).
   - Tested with two tabs, Marth vs Marth and Fox, 100 ms of added lag on one side: 5 300 frames, hits both ways, ~120 rollbacks up to 6 frames deep, no desync; leaving mid-match ends it with a win and returns to the lobby. Not tested: K.O.s/stocks online, the 8-minute time-out, 3-4 players, two real machines.
   - Phase 4 left: remove the puppet code (puppet.js keeps only COLORS/targets/touches/lockTarget), the `remote` branches in hitboxes/grabs/projectiles/takeHit, and `net.js` send hooks no longer used; maybe hit trades (fighters tick one after another, so the first fighter's hit wins).
16. Rollback netcode, phase 4 of 4 (2026-11-29): cleanup and trades. Done:
   - `src/net/puppet.js` is gone. What was still used moved to `src/fighter/targets.js` (`COLORS`, `targets()`, `touches()`, `lockTarget()`). Removed: puppets and pose streaming, `activeShots`, `G.allBones`, the `remote` branches and network sends in hitboxes/grabs/projectiles/takeHit, the `grabbed` puppet path in the state machine, `NET.tick`/`NET.ko`. Online code now only does rooms, the lobby, match flow and the rollback session.
   - Trades: hits on other fighters (hitboxes, throws, shots) go into a queue (`queueHit` in takeHit.js) and `simTick` applies them with `flushHits()` after every fighter has ticked, so attacks that connect on the same frame both land regardless of slot order. The attacker's hitstop and the hit-once-per-group bookkeeping still happen immediately; the combo counter updates when the hit is applied. The dummy and pummels still apply at once.
   - Tested: Marth vs Marth jabbing on the same frame in training, both end up in hitstun at 4%; `determinismTest()` still passes. Not re-tested online after this cleanup (the online plumbing itself didn't change; the shared sim code did).

## Red Mesa: HL2 materials, map props and physics props (2026-12-02)

- **Textures:** every generated surface uses a Half-Life 2 texture, tinted toward the sunset palette. Sources: `sandfloor009a` (ground), `rockwall015a` (cliffs, columns, fins, strata tints over it), `dirtfloor003a` (roads), `concretewall001a` / `008a`, `plasterwall005a` (adobe), `woodwall009a`, `metalroof005a`, `metalwall021a`. They are packed into `models/arena/mesa-materials.glb` (one quad per texture, the mesh named after it); `mesa.js` `loadTextures()` hands each map to the materials whose `userData.tex` names it. UVs are world-space box mapping (`worldUV`, `userData.tile` metres per repeat). The terrain is split per chunk into sand, rock face and road meshes. Colours and normals are per vertex (`groundColor`, `smoothN`), so sand blends into rock and the strata blend band to band with no faceting.
- **Map props** (`prop(name, x, y, z, ry, s, collide)` in mesa.js; mesh colliders, the grid rebuilt once all have loaded): gas pumps, dumpsters, wooden fence, concrete barriers at the Gulch ends, cargo containers at the motor pool, coast rocks (`rock-a/c/e`, warmed) in place of the generated boulders, dead trees in place of the cacti.
- **Physics props** (`MESA.props` -> world.js `W.props`; `makeProp`, `propsTick`, `kickProp`, `propPush`, `propRay`): oil drums, red explosive drums, wooden crates. Values from the models' own HL2 data: drums `Metal.Medium` (unbreakable, mass 30); the red drum (mass 35) has 20 health, ignites at half health and burns down (3/s) to its blast, blasts ignite it instead of setting it off (`explosive_resist`: chain reactions ripple), blast 120 over 256 units (6.5 m; `BOOM_DMG` 60 on this game's scale); crates `Wooden.Medium` (40 health, break into splinters). Drums topple the way they're knocked and roll about their long axis; crates slide and spin. Hit by melee hitboxes and projectiles (`npcPoint(p, r, dir, dmg)`), hitscan (`npcRay`, `castShot`), explosions, vehicles (knocked aside, crates smashed above 0.2 m/frame), and fighters walking into them. Broken / blown props come back after 30 s. Plain sim state, no `Math.random`.
- **Converter:** `tools/source/props.py` exports the props and the texture library (`py props.py [names...]`). Fixes in `src2glb.py`: triangle winding reversed (Source is clockwise; this was the citizens' dark, inside-out look), alpha textures get `alphaMode: MASK`.
- Checked in the browser: all surfaces textured, 24 physics props loaded, a drum tips and lies on its side, a crate breaks, a red drum ignites at half health and its blast damages a nearby Warthog. Not checked in live play: rolling feel, chain reactions.

## Ragdolls, body-part gibs and HL2 blood decals (2026-12-02)

- **`src/arena/ragdoll.js`** (visual only, like the citizens: not in the rolled-back state). A ragdoll is a `SkeletonUtils.clone` of a posed model with verlet particles at the rig joints (`RIGS` keys: hips, torso, head, shoulders, elbows, fists, hips, knees, feet, toes, plus a point above the head). The torso's six points are one rigid block, shape-matched each iteration (`rigid`, `tbasis`); the head hangs on it (tied to the hips as well, or it swings round the near-straight shoulder line); limbs are distance chains with minimum lengths, knees bend forward and elbows back (`hinge`, momentum-neutral). World collision via `sphereVsWorld` (ground-like normals push straight up, so bodies don't creep down slopes; `groundAt` lifts anything shoved deeper), friction that sticks slow contacts, and sleep once barely moving (measured by real displacement, not p - o). Bones are turned from the particles each frame (`pose`: pelvis and chest frames, each limb swung from its parent's rotation), within 150 m of the camera. Stepped at 60 Hz from `arenaFrame` (`ragFrame`), so both arena maps have it.
- **Fighters:** on a K.O. (`FT.dying`), the fighter's model is cloned and falls with their velocity; the live model hides and keeps playing the K.O. clip, and the body is drawn 5% a step toward that pose (round its own hips) and 2% toward where the knockback takes them. 3 s after the respawn it sinks away.
- **Citizens:** dying (`killNpc`, any hit) leaves a full ragdoll for 30 s (cap 15). Parts (`PARTS`: head, upper arms, forearms, thighs, calves, torso) have their own health; a hit's damage goes to the part it struck (`ragRay`, `ragPoint`, blasts by distance via `ragBlast`), knocks the body, and at 0 the part bursts (its bone folds to nothing, its particles drop out, HL2 gib bones and blood). The torso at 0 bursts the whole body. Damage: guns 2x their `dmg` per pellet, melee hitbox `dmg`, blasts 1.2x, vehicles by speed. Corpses stop bullets and rockets, get knocked by vehicles.
- **Blood decals:** HL2's `decals/blood1-6` (splats) and `decals/flesh/blood1-5` (hits) in `models/arena/blood-decals.glb` (`py props.py blood`; alpha baked in as fading to grey), drawn like Source's DecalModulate (ground x 2x texture: `DstColor`/`SrcColor` blending) at their own sizes ($decalscale x pixels). A body bursting sprays 5, a part 2, each bullet hit 1 on the ground behind it. They replace the plain red circles.
- Checked in the browser: citizen bodies fall and settle in 2-5 s, bones within 1 cm of the particles, a head shot off, a blast bursting a body, a fighter's body falling on a K.O. and gone 3 s after the respawn, the decals on the sand. Not checked in live play at full frame rate (the hidden pane renders a few frames a second).

Fox's old voice clips stay (the user's decision, 2026-12-02), alongside the new set in `sounds/Fox/voice/new voice/`.

## Narrator, victory themes, countdown, metal Strength rune, Jigglypuff (2026-12-03)

- **Sounds** (`src/core/audio.js`): `narrate(name, then)` plays `sounds/narrator/<name>.wav` unpitched; `fanfare(file)` plays a `sounds/victory/*.ogg` (the packer and loader keep `.ogg` keys as they are) and ducks the menu music while it runs. Each `CHARS` entry has `victory` and `announce`. Where they play: "melee" on first load (it waits for the first click or key if autoplay is blocked); "choose your character" back from a match (`leave()`, and `sessionStorage.toMenu` across the offline quit's reload); the fighter's name and fanfare on picking them (`menu.js`); "this game's winner is", the name and the fanfare at match end; "wallsplat kill" on a wallsplat K.O. (`arena.js die()`).
- **Countdown** (`src/countdown.js`): sprites cut from `textures/in game text.png` (black keyed out). Once everything has loaded, "Ready" and 3-2-1 start together, then "Go!" at zero (`online.js onlineFrame`). `serve.py` now serves `/textures/`; the build packs it as `textures/pack.js` (`window.PACKED_TEXTURES`, read through `texUrl` in `util.js`).
- **Metal Strength rune** (`world.js setMetal`): while `FT.rune === 'strength'` (not King), every mesh gets a skinned matcap material (`textures/metal_effect.png`) with a rim sheen; the originals come back when the rune ends, at a K.O., and on `worldStop`.
- **Jigglypuff** (`src/characters/jigglypuff.js`, index 7, `skin7`):
  - **Rip:** scratch scripts (not in the repo) read `PlPrNr.dat`, `PlPrAJ.dat` and `GmRstMPr.dat`. Her rig is Melee's 50 joints (`joint_NN` is the JObj index), so `CHARS.jigglypuff.meleeBones` makes `boneBox` use each bone's own axes. TransN's motion is folded into joint_02, and locomotion clips have their x/z travel stripped. 153 clips, victory1-3 included.
  - **Facing ahead in Arena:** Melee turns her HipN (joint_04) toward the camera in most clips. `idle_front` (mrip `idle_front`: that joint's Euler Y at 0) and the run / jump family (`dash run skid jumpsquat rise_* fall* double_jump_* land`, made by `py tools/melee-rip/glb_front.py models/jigglypuff-anims.glb joint_04 idle_front <clips>`; re-run it after a re-rip) are copies facing ahead. glb_front turns the joint about world up, each frame, until the body heads the way idle_front does, which keeps a clip's lean and roll (zeroing Euler Y skewed the run);
  - **Costume hats** (Re bow, Bu cap, Gr headband, Ye crown): `ftPurin` draws them at `fp->parts[FtPart_LLegJA]`, and `fp->parts` is indexed by joint, so that is joint 6 (her body, at the centre, unrotated), not the LLegJA part (joint 36, the leg: the hats sat on her back, tilted). The hat root takes that matrix as it is (`JOBJ_USER_DEF_MTX`: its own SRT is skipped), and its children chain on from it. Rip: `MC=Pr MCOST=<Re|Bu|Gr|Ye> py tools/melee-rip/mrip.py <out> jigglypuff model jigglypuff-<code>.glb`. The Green headband's two long tails are skinned single-weight to the hat's own tail joints (3-7, 9-13), each vertex in its joint's space, so they take that joint's chain matrix in its bind pose. Their pobjs have no `POBJ_CULLBACK` (GX draws both sides), so mrip marks hat dobjs with such a pobj `doubleSided`. Their untextured reflection shell (plain grey) takes the headband texture's colour: mspec `hat_tint: ["Gr"]`. Her voice is the US set: msnd uses `audio/us/smash2.sem` plus the `us/` banks for `Pr` (the root set says "Purin"; the US table numbers samples to match its banks, so the two are never mixed). `animTick` plays `<clip>_front` in Arena when it exists, and `settle()` treats a `_front` copy as its clip. Attacks keep the turn (their hitboxes follow the bones).
  - **Data:** the sources are in `work folder (temp files)/jigglypuff/`. Regenerate with `py tools/gen-data.py 7 jigglypuff JIGGLYPUFF jigglypuff`. Attributes come from the user's screenshot (weight 60, fall 1.3, walk 0.7, run 1.1, dash 1.31 for 12 frames, jump squat 5, no wall jump); the rest are from PlPr.dat. Ledge and get-up attacks are parsed from her subaction scripts.
  - **Multi-jump:** `S.FA.djumps` holds five jump speeds, used in order (`actions.js doubleJump`, `FT.djN`).
  - **Specials:**
    - Specials follow doldecomp ftPurin.
    - Rollout charges 50 to 180, then rolls for 90 frames at 0.03 x (charge - 40) units a frame.
      - It hits only above 2 units a frame, for 3 x (2 + speed).
      - A hit bounces her back, then she falls helpless.
      - In 3D the stick steers the roll; pushing it far behind her turns her round (an adaptation of Melee's turnaround).
    - Pound in the air lunges on frame 12.
    - Rest is intangible to frame 26.
  - **Sing** puts grounded fighters to sleep, using the `sleep` element in `takeHit.js` and on the dummy.
    - It has three pulses.
    - Sleep lasts 95 + 2 x percent frames; each mash takes 6 off (SSBWiki's Melee formula, with no hitlag term).
  - **Approximations:** Pound's ±20 degree stick angle is left out, and the fall while charging Rollout in the air is approximate.
- Checked in the browser:
  - Her model and 153 clips load.
  - Forward smash hits the dummy and Sing puts it to sleep.
  - The metal material swaps on and back.
  - The narrator and victory files load.
- **Not checked:**
  - The countdown sprites: the server running at the time predated the `/textures/` fix.
  - The sounds by ear.
  - Online match flow.

## Melee rigs, animation fix, pose viewer, posed gun holds (2026-12-03)

- **Melee rip scripts now live in `tools/melee-rip/`** (they were in a temp scratchpad).
  - `mrip.py` rips a fighter's model, costumes and anims: `MC=<code> py mrip.py <out dir> <id> [all|model|anims]`. Per-fighter settings (extra clips, hidden parts, `idle_front`) are in `mspec.json`.
  - `mlib.py` holds the archive loading and track sampling; `parts.py` reads PlCo.dat's parts table (joint names such as HeadN, RHandN, RThumbNb per fighter); `mitem.py` and `scopeitem.py` rip items.
  - They read the user's Melee files in `C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/` and use `hsd.Archive` from `C:/Users/shaya/Documents/little mac wip/tools`.
  - Use the decomp at `../melee-wii` (`src/sysdolphin`, `src/melee/ft`, `src/melee/it`) for how Melee does things, not binary guesswork.
- **Animation fix:** track sampling (`mlib._sample_track`) is an exact port of HSD's FObj (`fobj.c`):
  - A segment's interpolation is the op loaded before the next key, so an SLP op makes the segment a spline.
  - A track starts `start` frames in.
  - The earlier "missed slope" bug broke Marth and others. All 7 `<id>-anims.glb` were re-exported with the port; the user confirmed Marth.
- **RIGS fix:** `el`/`fist` in every `RIGS.<id>` pointed one joint short (at the shoulder's coincident twin and at the elbow). They now hold the real elbow and wrist joints. This affects IK, seat poses and procedural arms.
- **Stock icons** are the skin swatches (`textures/stock-<id>-<code>.png`, from IfAll.usd).
- **Training starts with no bots** (B adds them).
- **Pose viewer:** `index.html?viewer` (`src/viewer.js`).
  - Arena Training, with the fighter held still and an orbit camera: drag to orbit, right-drag to pan, the wheel to zoom.
  - The panel picks the fighter, weapon out, aim pitch, a clip and frame (or play), and the views.
  - Keys and the mouse never reach the game.
- **Gun holds** (`src/arena/arena.js` `arenaHoldGun`, data in `src/arena/holds.js`):
  - **Falcon, Donkey Kong and Sheik (`hold.posed`):** the user's own Blender poses. Sheik's (2026-12-05, `sheik_gun_hold.blend`) holds her procedural Needle SMG: the gun's group takes the posed matrix as it is.
    - Every joint under the chest takes the pose.
    - The chest takes its posed turn relative to the model, pitched to the aim, so the legs keep their clip and the upper body rides their bob.
    - The gun sits on the right hand by its posed matrix.
  - **Marth:** keeps the stance plus two-hand IK, with finger curls from Melee's Super Scope hold. His Falchion is hidden while the revolver is out (`hold.hide`, `heldParts`).
  - **DK's gun is the "Coconut Gun"** (`models/dk-coconut-gun.glb`, the user's model).
  - **To re-pose** (scripts in `tools/gun-poses/`):
    1. Run `py tools/gun-poses/recv.py`.
    2. In the viewer, paste `capture.js` into the console.
    3. Build the files: `blender -b -P tools/gun-poses/blend_hold.py -- <cap json> models/<id>.glb . <out.blend> shL elL fistL shR elR fistR`. They go to `work folder (temp files)/gun poses/`. Blender is at `C:/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe`.
    4. The user poses: `gun_ctrl` carries the gun and both hand targets; there are `IK_hand.L/R` and `pole_elbow.L/R`.
    5. Read it back: `blender -b <file.blend> -P tools/gun-poses/read_hold.py -- models/<id>.glb <fistR> <out.json> [<gun.glb>]`. With the last argument, the meshes under the `gun` empty are exported.
    6. Write the data: `py tools/gun-poses/gen_holds.py <dir> falcon:joint_18 dk:joint_25`.
- **DK's face:** `RIGS.dk.face` (joints 45-48: lips and teeth, from the user's pose) is applied over every clip by `applyFace()` (rig.js, called at the end of `fighterTick`). Melee's clips purse his lips open, with the teeth through them. Joint 44 carries the head's tilt, so it isn't in that list.
- **Fire and reload motion (2026-12-04):** `heldKick(G)` in arena.js adds to every held gun's aim pitch (stance, IK and posed holds): +`G.kick` rad on a shot (default 0.15; Marth 0.28) easing out over 8 frames, and a 0.5 rad dip across the reload. Visual only: the next shot always comes after the kick, and nothing fires while reloading.
- **capture.js** now asks `GUNS[id].model` whether a gun is a file (procedural guns' meshes carry `userData.glb` too, which made Marth's revolver look like a file).
- **Abandoned:** holding guns with Melee's Super Scope clips (`ItemScope*`, actions 149-156). It looked wrong in 3D, and the user chose their own poses instead.

### Pinned / still to do
- **Tie and cape physics (pinned by the user):** DK's tie and Marth's cape are static and clip into the body. Melee drives them with dynamics bones.
  - Port it from the decomp: `src/melee/ft/ftdynamics.c` sets them up from ftData `x2C`, and the solver is `src/melee/lb/lb_00F9.c` (params `lb_00F9_UnkDesc1Inner` in `src/melee/lb/types.h`).
  - Run it after the clips, next to `applyFace()`.
  - **Temporary (2026-12-05):** DK's tie is turned down by `RIGS.dk.trim` (dk.js; `joint_66`, 70.6° about its local x, the user's pose from `dk_idle_pose.blend`), applied in `applyFace()` only while `idle` plays (`trim.clips`, weighted through the cross-fade), and not with the secondary out (`FT.wpn === 1`: the Coconut Gun hold poses the tie itself). Delete `RIGS.dk.trim` once the tie physics are in.
- ~~**Marth's idle with a gun:** Melee's 2D idle has his legs side-on.~~ Fixed 2026-12-04: `models/marth-anims.glb` re-ripped (`MC=Ms py tools/melee-rip/mrip.py <out> marth anims`) with mspec `idle_front: [90, 4]` (HipN, joint 4); Arena plays `idle_front` for every idle (clips.js), with or without the gun.
- **Link (Boy From Pluto):** his bow is oversized and turned sideways.
- **Vehicle seat poses:** may need a look (the RIGS fix may have changed them).
- **Earlier backlog:**
  - Arena gametypes (CTF, KOTH, Juggernaut).
  - Melee-themed arena maps: blocked out and reviewed (see "Melee-themed arena maps" below); Battlefield's and Final Destination's animated backgrounds are in (first pass, waiting on the user's look).

## Melee voice and move sounds (2026-12-03)

- **Rip:** `MC=<code> py tools/melee-rip/msnd.py <id> [extra ids]` writes `sounds/<id>/melee/<Melee sound id>.wav` and `tools/melee-rip/out/<id>-sounds.json`; then `py tools/melee-rip/msnd_js.py` writes `src/characters/melee-sounds.js` (generated, don't edit by hand).
  - Sound id -> `audio/smash2.sem` command stream (bank = id / 10000, decomp `axdriver.c`) -> sample in the bank's `.ssm` (DSP ADPCM; header: header size, data size, count, first sample index). The stream's pitch (cents) and volume are baked into the WAV.
  - Voice set: ftData +0x4C (`FtSFX`): smash list, die (x4), jump (x10), double jump (x14), damage (x1C, mid knockback), damageFly (x20, strong), tech (x24), ledge (x28). 540000 means no sound.
  - Move sounds: subaction commands 0x11 (sound), 0x12 (random smash voice) and 0x26 (pseudo-random sound), with their frames. Behavior 2 / 6 is the voice channel (a new line cuts the last); 1, 3, 4, 5 are channels; 0 plays freely (`meleeSfx` in sounds.js).
  - Sounds from C code, added by hand in `msnd_js.py` `EXTRA`: Fox's blaster shot 110103 (`ftfoxspecialn.c`), Jigglypuff's Rollout start 250070.
- **In game:** `index.js` replaces each fighter's `sounds` with its `MELEE_SOUNDS` entry (keeping `step`). With `melee: true` the old swing whooshes and random grunts are off: the script plays the swings (main.ssm ids under 10000) and voices. New voice hooks: ground jump, ledge grab, tech.
- The old `sounds/domingo/` and `sounds/fox/` (non-melee) files are no longer referenced but are still on disk.

## Samus (2026-12-03)

- **Files:** `src/characters/samus.js` (index 8, skin8), `samus-frames.js` / `samus-attrs.js`, `models/samus*.glb` (Nr + Aq Bk Gr La Pi Wh), Melee sounds in `sounds/samus/melee/`.
- **Rip:** `MC=Ss MCOST=<code> py tools/melee-rip/mrip.py <out> samus all|model [name.glb]` (mspec.json `samus` clips 295-310). Data: `MC=Ss py tools/melee-rip/ss_data.py "work folder (temp files)/samus"`, then `py tools/gen-data.py 8 samus SAMUS samus`. Frame data: `Downloads/Samus.framedata.json` (melee.theshoemaker.de full hitboxes); attributes straight from PlSs.dat (dash frames from her Dash script's flag, as Fox's 11).
- **Specials** (decomp ftSamus + PlSs.dat articles; the shots are gear kinds `cshot`, `missile`, `sbomb` in projectiles.js):
  - Charge Shot: +1 level every 17 frames to 7; special fires, shield stores (`FT.ssC`); air fires the stored level. Shot: speed 1.5-3.0 units, 70 frames, hits from her item script (3-25 dmg by level, electric). Charge hum by level (sounds 260006-260018).
  - Missile: homing (5%, steers for 60 of 110 frames) or Super Missile with **smash held** (12%, accelerates to 2.2). Fired frame 22 (air: 24 / 15).
  - Screw Attack: 2.5 units up (frame 4 grounded), sideways capped 0.57, helpless, 24 landing lag.
  - Bomb: dropped frame 10 (air hop 0.9); 72-frame fuse or on touch; her own blast Bomb Jumps her (1.7 units, stick tilts to 45 degrees).
  - Approximations: throw release frames are where her scripts end the throw (16 / 12 / 32 / 22); Super Missile needs smash held (no flick input).
- **Arena weapon** (`GUNS.samus`, arena.js `G.cannon`): tap (released within 10 frames) for a three-round burst that homes like Luigi's flames (bolt kind 4); hold to charge one hard-homing shot (kind 5, 8-22 dmg over 60 frames). Fired on release.
- Checked in the browser: her model, costumes, victory clip and data load. Not yet played: specials, Bomb Jump, the arena cannon.
- **Fixes (2026-12-04):**
  - **Double jump:** `SAMUS_FA` had no `djumpH`, so the double jump set NaN velocity. It is now PlSs.dat `air_jump_h_multiplier` (+0x54, 0.9; `ftCo_JumpAerial.c`: stick x × it).
  - **Shot models:** her shots were always the primitive stand-ins, because `fireChargeShot` / `fireMissile` / `dropSamusBomb` never called `dress()`. Now `CHARS.samus.gear` = PlSs.dat articles via `mitem.py`: 0 `samus-bomb.glb`, 1 `samus-chargeshot.glb` (drawn additively), 2 `samus-missile.glb` (tip at +z). Article 3 is a flat 4×4 quad, not used yet (probably the grapple beam).
  - **Held Charge Shot:** while charging, the shot model sits on her right hand, scaled 0.5 → 2.0 by level (itsamuschargeshot.c attrs x18 / x1C). It's a child of her `fRoot` (`userData.ssBall`), hidden in `fighterTick` outside `nspecialCharge`.
  - **Model effects:** `src/fighter/meleefx.js` (`spawnFx`, `updateFx` from main.js) plays EF model effects ripped by `mstagebg.py` in its new effect mode (`py tools/melee-rip/mstagebg.py EfSs models/samus-effects.glb 0 1`: a code starting with `Ef` reads `Ef<xx>Data.dat`'s `EffectDataTable` descs). Effect ids per decomp `efalt.c`: 1154 (0x482) = model 0, Screw Attack, on YRotN (here her `fRoot`), spawned on up-special frame 1; 1158 (0x486) = model 1, the Charge Shot muzzle flash at the shot's start. The exporter now handles `TEX_COLORMAP/ALPHAMAP_BLEND` (lerp by `tobj->blending`) and additive PEDesc (`extras.additive`).
  - **Morph ball:** PlSs.dat's model lookup (ftData x8, group 0) has state 0 = her body, 1 = DObj 19, 2 = DObj 39. Her SpecialLw scripts' subroutines "Change Model State" on frames 3 (1), 10 (2), 43 (1), 49 (0). mrip's mspec `show: [19, 39]` exports those DObjs; `CHARS.samus.partStates` / `partState(FT)` drive `setPartState()` (rig.js: shows by material name `dobj_N`, outline copies follow) every tick in fighterTick.
  - **Grapple Beam:** grab / dash grab use `m.hook` (Link's system) with itsamusgrapple.c's numbers: article 3 attrs, 30 links of 1 unit (max 30 × MU), out at 2.6 units a frame from the data's frame 17. The data's grab boxes from frame 20 are on the beam item's bone 11, so they're dropped (`beamGb`). `hook.look` sets the drawn style (hers glows green). Not done: zair / ledge tether, the rope's physics sway.
  - **Visor:** DObjs 69 (head) and 72 have only a reflection-mapped TObj (coord 1, colormap REPLACE). mrip now exports a reflection-only part's texture with `extras.matcap`, and rig.js swaps it for a skinned `MeshMatcapMaterial`.
  - **Gun pose:** `work folder (temp files)/gun poses/samus_gun_hold.blend` (gun empty on joint_49 with a marker sphere: the cannon is her arm). Waiting on the user's pose.
  - **Gear models fixed (2026-12-07):** the Charge Shot, Missile and Bomb models are skinned, and `dress()` cloned them with `clone()`, which keeps the template's bones: they drew off at the template, never on the shot. Now `cloneGear` (SkeletonUtils.clone). The Charge Shot's look comes from its MObjs (unlit; shells dobj 0/1 additive at alpha 0.5, flare dobj 2 alpha-blended; TObjs mirrored, repeat 2×2, offset V −1 as `mstagebg.py uvxf`), and its item animation (`itemanim.py 1` → `src/characters/samus-cshot-anim.js`: shells spin, the flare on joint_07 pulses 0.5→1 and faces the camera, RBILLBOARD). `cshotPose` drives it on the held ball, the flying shot and the arena cannon's charged shot (kind 5, `cshotModel`). The green placeholder ball is gone. Arena cannon: `full` 99 (2.4 s from the press, with `tap` 45).
  - **Still procedural:** the particle effects (charge-shot sparks 0x480 / 0x481, missile trails 1156 / 1157, missile smoke 1155, the bomb blast). They are Melee particle generators (`EfSsData` cmd / tex banks, `psInitDataBankLocate`), and the engine has no port of that particle system.

## Bunny-hop height toggle (2026-12-03)

- Arena: **Z in the air** (input action `hopMode`, last in `ACTS`) flips `FT.bhopShort`; a hop taken on landing with Space held (`FT.autoHop`, set in `arenaLand`) is short or full by that mode instead of by Space. A normal jump is unchanged (tap short, hold full). A press on the ground is dropped. The user confirmed it in game.

## Melee-themed arena maps (2026-12-03, blockouts)
- **What the user wants:** FPS-style arena layouts blocked out from basic shapes, sized for their player counts, then textured and dressed as the Melee stages. Most surfaces use the stages' own textures; now and then a part is copied straight from a stage model. Not the stages imported whole (a first attempt did that and was rejected). The user liked Dreamland as floating islands.
- **Code:** `src/arena/melee-maps.js`, registered in map.js `MAPS` (`useMap` builds on first use; `arenaMapFrame` calls `ARENA.frame`). They're also in the menu's Arena maps and the lobby's map row, and `arenaOnlineStart` takes any `MAPS` id. Helpers: `box` / `cyl` / `ramp` / `soft` (soft platforms, `addPlatform`) / `island` / `trim`, then `pad` / `pack` / `spawn` / `hill` / `flag`. Materials name a texture (`lam(color, tex, tile)`, `glow` unlit), mapped in world space (`worldUV`, as Red Mesa). Each map also carries `hills` (King of the Hill spots), `bases` (flag spots) and `teamSpawns[2]` for the gametypes (item 4).
- **Layouts (local metres):**
  - **Battlefield (2-8):** a 64 x 44 deck. A dais in the middle (top 1.5) under Melee's three platforms (4.6, 7.7), a bunker at each end (x +-25, roof 4.5 up a ramp), flank cover, and jump pads to the top platform.
  - **Final Destination (2-4):** a 44 m octagon with a centre step, four diagonal cover walls and a ledge each side (2.5).
  - **Yoshi's Story (2):** a 34 x 22 board with a hill (1.5), three platforms (4.4, 6.6) and crates.
  - **Dreamland 64 (8-16, teams):** a middle island (r 22), lane islands at z +-35, flank islands at x +-45 (jump pads) and team base islands at z +-70 (forts with roofs). Whispy Woods (the stage model's GObj 5) stands behind each base.
  - **Pokémon Stadium (8-16, teams):** floating platforms. The stage sits on its own in the middle (top 2, platforms 5.4), with jump pads up from the team platforms (x 19 to 56, forts at x +-44). Low bridges at z +-20 and high bridges (4) at z +-29.5 join them. Around it is the stadium as in Melee, x0.75 (`g2_j1`: the bowl of stands, with a floor at y -78 below the kill height; the big screen `g1_j1` + `g1_j3` on its back wall). Far out is the skyline ring (`g1_j11`, unlit: `unlit` makes it MeshBasic) with the city (`g1_j10`), x2.25 and raised 100 m so the mountains show over the stadium rim, plus a ground disc at y -140 (camFar 7000). Lit as twilight: a dim, cool-blue sun and hemisphere light (sunI 0.7, hemiI 0.68). Its lights glow: part option `glow` (an emissive map of the texels brighter than a threshold, `glowMap`) on the city's windows, and on the stands' lamps only (`glowSize: '64x64'`, the lamp texture; the crowd's speckles glowed otherwise). It is the one map with bloom (`look.bloom`, `src/core/bloom.js`; main.js uses it when the map's look has it). The scene is drawn to the canvas as usual (its own antialiasing, the stencil the player outline needs), copied into an RGB texture (the canvas has no alpha: an RGBA copy is a GL error and a black screen), and UnrealBloomPass adds the glow at half resolution: ~4 ms at 2048 x 1536. The first version, an EffectComposer on a multisampled target, cost ~14 ms there and was Stadium's frame drops. The FPS readout (`#fps`, top right under the buttons) is updated twice a second by main.js. Yoshi's Story and Dreamland sit halfway between their first, too-bright lighting and the dimmed pass (sunI ~0.85, hemiI 0.7). The sky and fog are black, the ring's highest colour (its sky panel is a vertex-colour gradient, black at the top). The ring's open camera side is patched by `fillGap`: the panel beside the gap, copied one gap-width round the ring's own centre (it isn't Melee's origin) and stretched 3% about the gap's middle to close the seam. Coplanar layers (`layers`: the ring, stands and screen) get growing polygon offsets in Melee's draw order, so they no longer z-fight. Rejected earlier: stands built right against the field, the city without the stadium, and a patch rotated about the wrong centre.
  - **Review notes (2026-12-03):** Battlefield's ripped backdrop is left out until the background work (it clipped through the deck). Yoshi's Story and Dreamland are lit softer (they were harsh). Whispy Woods stands on its island (`bottom` alignment; it had been hung below the map).
- **Assets:** `tools/melee-rip/mstagetex.py <Gr code> <out>` writes `models/arena/melee-<stage>-materials.glb` (one quad per texture, named after its image, e.g. `GrdBattleWall0`). `mstage.py` writes `models/arena/melee-<stage>.glb` (every map_head model at rest, one node per joint `g<GObj>_j<joint>`, Melee units, wrap modes and UV repeat kept). `mrip_tex.py` lifts mrip.py's texture decoder and GLB writer. `tools/stage-preview.html?model=...&only=g6&hide=g6_j12` views a stage rip's pieces. Stage files: GrNBa, GrNLa, GrSt, GrOp, GrPs. Pokémon Stadium's transformations live in GrPs1-4 (not ripped).
- **Checked:** every spawn, hill, pack, pad target and flag spot stands on ground at its height (`groundAt`), and all five maps render with no console errors. Not played through. Bots and the gametypes aren't wired to `teamSpawns` / `hills` / `bases` yet.
- **Animated backgrounds (Battlefield, Final Destination; 2026-12-03):** recreated from the decomp (`gr/grbattle.c`, `gr/grlast.c`, `gr/granime.c`).
  - **Rip:** `tools/melee-rip/mstagebg.py <Gr code> <out .glb> <GObj ...>` (NBa 1 2 3 4 -> `models/arena/melee-battlefield-bg.glb`; NLa 4 5 6 7 8 9 -> `melee-final-destination-bg.glb`). It keeps each GObj's joint tree (nodes `g<G>_j<J>`, meshes `g<G>_j<J>_d<K>` under the joint they're bound to) and turns each animation set into a glTF clip `g<G>_a<n>`: joint rotation / translation / scale as channels; in the clip's extras, material alpha / colour and the texture's UV transform (Melee's `MakeTextureMtx` as three.js offset / repeat), `BRANCH` show / hide keys (`vis`), its length and whether it loops (the GObj's `anim_loops` table, desc +0x28). Keyframes come from figatree.py's FObj decoder. Meshes with only a reflection-mapped texture (TObj coord 1: Battlefield's sky shells) are flagged `matcap`.
  - **Player:** `src/arena/melee-bg.js`. `Bg.play(G, set, part, all, loop)` plays a set on part p (joint p in tree order, as `Ground_801C3FA4`) with its subtree (`grAnime_801C7FF8`) or alone (`801C8098`, once). JOBJ_HIDDEN is kept per joint and hides only that joint's meshes; `BRANCH` sets / clears it on the subtree in tree order (jobj.c). (A first try folded hiding into scale, which hid FD's whole scenes: their hidden containers hold shown children.) Unlit materials, no fog; reflection-mapped ones are `MeshMatcapMaterial`. Steps run at 60 a second from the map's frame (`M.bgFrame`; `M.bg` is the background, handy in the console).
  - **Battlefield:** GObjs 1, 2, 4 are sky shells (dark, green aurora, red-violet), each turning once every 400 frames. Every 2400-3600 frames GObj 3 (the warp) plays its 400 frames, then a different shell at random takes over and the old one fades. Scale 1.5, two copies back to back (the shells are open on Melee's camera side).
  - **Final Destination:** GObjs 4-8 go through phases 1-12 (`grLast_8021B920` / `8021B5C4`): part 2 of each loops one set throughout (4: 0, 5: 4, 6: 6, 7: 8, 8: 10), part 1 plays the phase's set once; a phase moves on when Melee would (its anims through, and either at once or after 1800 frames). Then they fade for GObj 9's scene (13-16, with the random dim background colours of phase 15) and come back. The background colour follows `grLast_8021C40C` (0xaacaff at 10, 0xc8c8c8 at 13, black at 14 / 16). A cycle is about 12,900 frames. Scale 0.3, two copies; the map's camFar is 8000 (Melee sets 30000 for FD).
  - **Left out / approximated:** particles (joint track 40, FD's phase-9 generator), KONST / TEV colour tracks, the colour overlays (Battlefield's swap, FD's fades: a 60-frame opacity fade instead), FD's fog / light colour changes (`8021C640` / `8021C6AC`), and the exact frame tests (`AObj` flags 0x40000000 / 0x04000000 read as 'played through').
  - **Checked:** both state machines run through a full cycle (simulated frames: Battlefield swaps at the timer, FD shows every scene in turn), and both render in the arena: FD's galaxy, Battlefield's three shells. Not watched through a whole cycle in real time.
- **Stage music (2026-12-03):** Melee's own `.hps` streams, copied unchanged from the user's Melee audio folder into `sounds/music/stages/`, decoded in the browser by `src/core/hps.js` (DSP ADPCM; coefficients at 0x10 + 0x38*channel + 0x10; the loop is the block the last block's "next" points back to) and played as one looping AudioBuffer (`loopStart` = intro length) by `stageMusic(name)` in `audio.js` (`null` stops it). Each map's `music: { main, alt, chance }` follows Melee's StageParam rows (behaviour 6: alternate when chance > a roll of 0-99): Battlefield sp_zako / hyaku 12%, Final Destination sp_end / hyaku2 12%, Stadium pstadium / pokesta 12%, Yoshi's Story ystory, Dreamland old_kb. `pickMusic(M, r)` in `map.js`; online the host's `start` message carries the roll (`music`), so every player hears the same song. Foundry and Mesa have none.
- **Menu map previews and desktop size (2026-12-03):** `previews/maps/<id>.jpg` (960x540) are stills of each arena map, taken in the game with the fighter hidden (camera from the spawn points' centre and spread; Stadium with its bloom). The Map step shows the picked map's still beside the panel (`#mapPrev`, `showPrev` in `menu.js`; a map without a file shows nothing). The menu is laid out for about 1280 x 900 and `fitMenu()` scales the whole overlay with CSS `zoom` (1 to 1.75) for larger windows, and the menu camera gets a view offset (`setViewOffset`, cleared in `hide()`) so the fighter is drawn above the larger Fighter panel. To retake a preview: load the map, hide `fRoot`, render with your own camera and `toBlob` straight after the render.


## Fox's blaster, character select icons, Falco / Sheik / Pikachu, themed guns (2026-12-04)

- **Fox's arena gun** is a projectile again (projectiles.js kind 6: a thick red bolt grown out of the muzzle, damage only). The trigger plays the click (`tsnd`), and the bolt leaves `delay` frames later with the laser sound. The model is Melee's blaster (`models/fox-blaster.glb`, PlFx article 1), parented to RThumbNb (`joint_67`) as Melee holds it (`G.bone`). The pose .blend is `work folder (temp files)/gun poses/fox_gun_hold.blend`, waiting on the user's pose. Then: `read_hold.py -- models/fox.glb joint_67 <out.json> models/fox-blaster.glb`, then `gen_holds.py`, then `G.pose`.
- **Character select**: the menu's fighter group is an icon grid in Melee's CSS order (`index.html`, `.mm-chars` in game.css). The icons `textures/css-<id>.png` are from MnSlChr.usd: the `mexSelectChr` JObj at root+0, where each joint carries 2 textures and the second is the icon. Joint order: 15 Fox, 16 Falco, 22 Link, 30 Pikachu, 33 Jigglypuff, 44 Marth, and so on. Sheik's icon is from the user's mod `Downloads/sheik-csis-and-csps.zip` (`Sheik Icon.png`), since vanilla's slot shows Zelda.
- **Pikachu's costume hats** (Re cap, Bu party hat, Gr hat) are extra DObjs on joint 15 in the costume's own tree. PlPk.dat's model lists index DObjs as laid out in the plain costume, so mrip now maps the low-poly and swap lists by joint (Nr's layout to this costume's) instead of raw index; before, the hats' DObjs took the low-poly indices and were hidden.
- **Stock icons**: IfAll.usd `Stc_icns`, texanim 0xf6c00 (521 icons). Within each fighter's block: vanilla costumes, then ACE extras.
- **Announcer**: MxDt.dat holds int32 sound ids 510000+k at offset 0x29d0, indexed by external char id (Falco 4, Pikachu 29, Sheik 32).
- **New fighters**: rip as the others (mrip.py, msnd.py with BANK `Fc` / `Sk` / `Pk`, `mspec.json` clips). Frame data comes from `tools/melee-rip/fd_data.py`:
  - Usage: `MC=<code> py fd_data.py <work dir> <N> <id> "<Name>"`.
  - It renames the subaction hex keys from the mspec clips and fills hit-less specials from their scripts.
  - Then run `py tools/gen-data.py N <id> <ID> <id>`.
  - Item hits (needles, Thunder Jolt, Thunder) come from PlXx.dat articles (ftData+0x48; item scripts decoded with `ftcmd.decode_script`). They are projectiles.js kinds 7 / 8 / 9 (`fireItemShot`).
- **Engine additions**:
  - `move.hide(f)` hides the fighter (Vanish; the arena camera honours `fRoot.userData.hid`).
  - `hook.noGrab` makes a tether that only hits (Sheik's chain).
  - Fox's reflector mesh is flagged by `tick.field`.
- **Approximations**:
  - Sheik's chain is straight (Melee's is a physics chain) and Transform is the motion only.
  - The Vanish travel speed, the Quick Attack zip frames and Thunder Jolt's ground damage are close to Melee but not taken from its code.
  - Pikachu's idle toes point mostly sideways in arena (not changed; Melee's side-on idle).
- **Themed guns** (`GUNS` + procedural `gunModel` in arena.js):
  - Falco: Heavy Blaster, formerly Hand Cannon (deagle-style, blue and gold, 11 dmg). He holds it in his blaster pose.
  - Sheik: Needle SMG (30 rounds, 1.6 dmg each).
  - Pikachu: Volt SMG (electric).
  - Jigglypuff: Double-barrel (2 shots, 10 pellets). Her Echo Notes are gone.
  - `G.rate` / `G.vol` set the shot sound and `G.el` sets the hit element.

## Script events, the Reflector effect, ported specials (2026-12-04)

- **Why specials broke on import.** The rip took only the hitboxes and sounds from Melee's subaction scripts. Every other command was dropped:
  - the flags the specials' C code waits on (`Set Flag` → `fp->cmd_vars`);
  - body state (intangible / invincible);
  - model state;
  - invisibility;
  - graphic effects;
  - colour animations.

  Each special's behaviour was then written by hand from descriptions, with guessed frames, instead of ported from the decomp. A second cause: the two hitbox readers disagreed on frame numbering. `fd_data.py` counts from 0 and ignores loops and subroutines; `mfd.py` counts from 1 and follows them.
- **`tools/melee-rip/mevents.py`** (`MC=<code> py mevents.py <id> [-v]`) runs each move's script as `ftaction.c` does (1-based frames, timers, loops, subroutines, gotos). It writes the events into `src/characters/<id>-frames.js` as each move's `ev`. Run it after `gen-data.py` / `mfd.py`. It has been run for all 11 fighters. `fromFD` copies `ev` to `m.ev`.
- **`src/fighter/events.js`** plays them every tick, before the move's own code:
  - flags → `FT.cmd0..3`, read with `cmdVar(n)`;
  - body state → `FT.evBody` (`isIntangible`);
  - model state → `FT.evMs` (Samus's morph ball now comes from her scripts: `SAMUS_PARTS` plus `setPartState`);
  - invisibility → `FT.evHide`.

  All of these reset when a new move starts (`resetEvents` in `startMove`). `m.sndAs` lets a move play another move's script sounds.
- **Not drawn yet:** the `gfx` events (most are Melee particle generators, `efLib_CreateGenerator`), colour animations (PlCo colour-anim table), body auras and sword trails. The ids are in each move's `ev`.
- **Reflector** (`src/fighter/reflector.js`): Melee's model effects from `EfFxData.dat`. Falco has no effect file of his own; the code is shared.
  - Rip: `py tools/melee-rip/mstagebg.py EfFx models/fox-effects.glb 0 1 2`.
  - The effects (ftfoxspeciallw.c, efalt.c 0x488-0x48A → 0xBB8-0xBBA):
    - 1161 → model 1: the start burst.
    - 1160 → model 0: the looping hexagon, held through loop / hit (`spawnFx` `loop`).
    - 1162 → model 2: the reflect flash.
  - They sit at HipN, scaled with the fighter; the hexagon faces the camera.
- **Laser:** Fox's and Falco's blaster shots and Falco's arena Heavy Blaster (formerly Hand Cannon) use the red laser (projectiles.js kind 6 look). The Hand Cannon fires it slower and heavier, with the click-then-laser sound.
- **Ported from the decomp:**
  - **Sheik's Vanish** (ftseakspecialhi.c, PlSk.dat attributes 0x30-0x5C):
    - invisible, intangible travel for 20 frames at `1*stick + 1` units a frame (`uspecialTravel`);
    - the reappear motion carries 0.3 of the speed and its script flickers her in;
    - flag 0 starts the drift;
    - landing lag 30.
  - **Pikachu's Quick Attack** (ftpikachuspecialhi.c):
    - the air start hangs for 10 frames;
    - a 5-frame zip at `4*stick + 5.9`, which leaves 0.1 of its speed;
    - the end motion's flag 0 on frame 10 decides a second zip (more than 38 degrees of turn, at 0.9 of the speed);
    - landing lag 24.
    - The visual stretch along the zip (XRotN, scale 0.8 / 0.8 / 1.2) isn't done.
  - **Samus's Bomb:** the morph ball now comes back out.
- **Still hand-written, to port the same way:** every other special. Rollout (ftpurinspecialn.c, 1,423 lines) and Sheik's Chain (ftseakspecials.c) are the biggest. Use the scripts' flags (`cmdVar`) and the PlXx.dat special attributes, not frame guesses.

## Arena HUD redesign, melee cooldown (2026-12-04)
- **Melee cooldown:** a jab string that connected has none (`JAB_CD_HIT = 0`); a whiffed one still cools down for `JAB_CD_MISS` (62).
- **Ammo / gun name bug:** the HUD read `LOCAL.charId`, but the bound fighter's character lives in `S` (context.js only syncs the context's copy on unbind), so it always showed Falcon's Shotgun and 6 rounds. `updateArenaHud` now uses `S.charId` / `S.skin` when the local fighter is bound. `FT.gunOf` refills the magazine when the fighter changes.
- **Layout (Melee-style, matching the main menu):** bottom left is the player plate (stock icon, name tab, a big italic outlined health number, health and guard bars). Bottom centre has the abilities as slanted gold plates. Bottom right is the inventory (`#inv`: 1 melee, 2 secondary with ammo, 3 pickup with uses; the one in hand is yellow). By the crosshair: ammo on the right, the melee cooldown on the left, and the three dodge pips (`#dodgeTxt i`) below. The key hint moved to the top left.

## Volume options, FPS-style CPU AI (2026-12-04)
- **Volume:** audio.js routes everything through `mainOut` (master slider; the mute button silences it). Under it are `master` (the sound-effects bus every sound already joins) and `musicBus` (menu and stage music, victory fanfares via `say2D(..., bus)`). `VOL` / `setVolume(k, v)` save to localStorage `volume`. The sliders (`[data-vol]`, built in menu.js) are under Options on the main menu (`#mmOpts`) and the pause menu (`#gmOpts` toggles `#gmVol`), and the two sets stay in sync.
- **CPU AI (`botInput` in arena.js), rewritten for an FPS:**
  - **Targets:** the bot prefers the one it can see and who hit it last over the nearest. It re-picks every 30 frames.
  - **Line of sight:** a ray from its eye to the target's chest against the map colliders, every 4 frames. A target it can't see is chased to where it was last seen, and the bot looks around from there.
  - **Aim:** it sees the target `react` frames (9-14) late. It leads its projectiles (`BOT_SHOT` speeds); with hitscan it makes up half the delay. Its view turns at a capped, eased rate (`turn`, 0.15-0.2 rad a frame). A target behind it takes a few frames to notice. A wandering error (in metres at the target) grows with distance and the target's sideways speed, and shrinks while it keeps tracking. It fires only when its view is within the target's body width (plus the gun's spread), and hitscan guns only within their range.
  - **Movement:** it holds a preferred range for its weapon (shotguns close, rifles and revolvers far, about 11 m otherwise) while strafing ADAD (direction changes every 18-68 frames, sooner when shot at). It bunny-hops in runs, jumps when shot at or blocked, and double jumps up to a higher target. Below 35% health it goes for the nearest health pack. A step toward a drop is refused (it strafes the other way).
  - **Weapons:** melee within about 2.6 m (back to the gun past 4 m), otherwise the gun. Bow and Samus charge shots are drawn and let go when on target. It reloads when out of sight below half a magazine. It uses a picked-up rocket launcher past 7 m.
  - **Recovery:** off the stage (nothing below), it heads for the last place it stood: double jumps, side special for distance, up special when out of jumps (aimed up toward the edge).
  - **Checked by script on Final Destination:** two bots, 1,800 frames, both shooting (23 and 42 shots), with kills on each other and the player. Recovery from 4 m and 8 m off the edge with outward speed landed every time (Jigglypuff, Fox). Not checked: live play feel, the other maps' layouts, or every fighter's recovery.

## Ramps, background fixes, FD floor (2026-12-04)
- **Ramps** (`ramp` in melee-maps.js) are solid wedges down to their base (slope, sides, back wall, floor). The old tilted slab left a low gap underneath that players walked into and clipped through.
- **mstagebg.py fixes** (both backgrounds re-ripped):
  - `TEX_COLORMAP_MODULATE` (colormap 4) textures now take the material's colour as their base colour. Before, a textured material ignored it: Battlefield's warp grid (`g3_j1_d1`, black, alpha from its I4 texture) drew solid white, and FD lost its blue and purple tints.
  - A track with a negative `startframe` waits `-start` frames before it applies (fobj.c: time starts at startframe and nothing runs below 0). BRANCH tracks keep that wait, and melee-bg.js `stepAt` changes nothing before a track's first key. FD's sets 9 and 10 hid every layer at frame 0 instead of at their end, which blanked the cloud phase to the plain blue sky.
- **FD vortex wobble:** ported grLast_8021AC30 / 8021ADD0 into `finalDestinationBg`. GObj 7's root turns about X and Y by a bounded random walk (±15° / ±10°), scaled by a weight that rises over 180 frames in phase 9 and falls over 58 in phase 10. Still missing: the phase-9 particle generator (0x7531) and the camera quake.
- **Checked by simulation:** the FD cycle shows the clouds (GObj 8) for about 2,000 frames before the grey fade into GObj 9, and the wobble peaks near 15°.
- **FD floor:**
  - **Floor:** `GrdLastTile2` tinted dark grey at 1.4 m per repeat (it was pale, at 5 m), with a darker outer octagon band inside a pink ring.
  - **Inlays:** two slanted chevron bands (`GrdLastYuka1`, purple) and two dashed bands (`GrdLastYuka0`), all edged in plain pink (`T.pink`, untextured).
  - **Rims and walls:** a second pink rim line, pink bands round the centre step and the cover-wall tops, and darker blue sides.

### Secondary rebalance, CPU navigation and AI rework, Coconut Gun, DK fixes (2026-12-04)
- **Secondaries do damage only.** Every arena secondary (the hitscan guns, Fox's and Falco's lasers, Luigi's flames, Samus's cannon, the bow and the Coconut Gun) lands through `gunHit` (projectiles.js) as `ns` damage, with no knockback or hitstun. It still carries `hx` and `hz`, so blocking from the front works. Specials, pickups and melee are unchanged.
- **Fire rates:**
  - Luigi: `cd` 20 → 62.
  - Link: `BOW_CD` 34 frames after each arrow (was 10).
  - Fox: holding the trigger autofires every 18 frames (`cd`). A fresh click fires once 9 frames have passed (`tapCd`), so mashing is faster.
  - Samus: `cd` 40, and a full charge takes 130 frames (was 60). Neither the burst nor the charge starts until the cooldown is over, and a charged shot sets 1.5× `cd`.
  - Luigi and Samus don't slow down with their secondary out (`NO_GUN_SLOW`).
- **Coconut Gun (DK):** `kind: 'proj'`, firing one coconut slug per shot (projectiles.js kind 10: a 0.17 m brown sphere at 1.3 m/frame with a slight drop). It has 3 rounds and does 9 damage per shot (the old rifle did 24), with a shotgun sound.
- **DK showing Falcon's gun:** the posed-hold matrix (`MHS`) was a single global. Simulation sets it per fighter, but rendering happens later, so every posed gun was drawn in the hand of whichever posed fighter was simulated last. It's now per model (`GL.mhs`, relative to the fighter's root).
- **DK's run:** his run clip's hips sit about 4 model units behind his idle and move 7 units forward and back each cycle (other fighters move under 1.6), so his body seemed to trail his position. `rootV.center` (clips.js) re-centres the hips along z on the idle's mean and keeps 35% of the forward and back movement in the run and 60% in the dash.
- **Navmesh (`src/arena/nav.js`):**
  - A walkable grid baked from the collision world the first time a bot runs on a map, then cached. Columns are 1 m apart (2 m when the map is more than 110 m across). Each column holds a node for every floor with 1.7 m of headroom and 0.35 m of clearance from walls.
  - Link types: walk (a step of up to 0.6 m), jump (up to 2.2 m up), drop, and pad (from a jump pad to where it lands, so pads work as shortcuts).
  - Nodes beside a drop are marked as lips, and stepping onto a pad that isn't on the route costs 60.
  - A* runs over the grid (`navPath`); `walkLine` handles string-pulling.
  - Builds take 10–40 ms per map. The grid covers every spawn and pad plus 20 m, because Dreamland reaches past its `half`.
- **Bot AI (botInput, rewritten):**
  - **Fighting pattern:** a bot picks a firing spot near its target, chosen for range from a per-weapon band, line of sight, height, and a new angle. It runs there along a path with melee out, which is faster, then switches to the secondary and strafes in an ADAD pattern while firing. It moves on after 100–240 frames, when hurt, or while reloading.
  - **Hunting:** with no line of sight, it paths to where it last saw the target. After about 200 frames it paths to where the target actually is.
  - **Aim:** reactions are 12–20 frames late and turning is slower (0.09–0.13 rad/frame). The error is larger and grows with the bot's own movement. Most importantly, bots fire when their view is on their own noisy guess of where the target is, not on the target's real position, so the error actually causes misses.
  - **Recovery:** bots head for the nearest safe node, not a lip, and land a little past the edge. In order, they double jump when falling and level, air dodge or side special for distance, and up special last.
  - **Movement safety:** bots steer clear of pads that aren't on their route. Strafing checks `navSafe`, so bots don't walk off edges or onto pads. If a bot makes no progress for 40 frames, it hops and paths again.

### Damage HUD, hit zones and falloff, reload, DK strafe, Samus visor, bot aim (2026-12-04)
- **Damage HUD (arenaDamage → `dmgNumber` / `hurtFlash`; skipped while a rollback re-runs frames):**
  - **Damage dealt:** TF2-style numbers by the reticle. Hits within 0.6 s add up into one number; headshots show in gold and kills in red.
  - **Damage taken:** a red flash around the screen edge (stronger for bigger hits) and an arc pointing toward the attacker.
  - **Low health:** below 30% health, the screen edge pulses red.
- **Hit zones (`hitZone`, projectiles.js):** the zone is the height on the body where the shot's line passes the target's axis.
  - Head: `GUNS[id].head`, from 1.3 (Luigi) to 2.0 (Marth's revolver); 1.6 if unset.
  - Legs: 0.8. A shot through the edge of the body at chest height (an arm): 0.85. Body: 1.
  - Jigglypuff, Pikachu and DK have their own head and leg heights.
  - Hitscan guns apply zones per pellet.
  - Aim assist now pulls toward the body point nearest the aim, with its height clamped between shins and head, not the chest, so headshots and leg shots survive it.
- **Damage falloff:** the hitscan guns already fell off from `near` to 40% at `range`. Projectiles and the bow now fall off with distance flown (`GUNS[id].fall`): Fox 15→40 m to 50%, Falco 20→50 m to 60%, DK 6→20 m to 45%, Luigi 10→30 m to 60%, Samus 14→40 m to 60%, and the bow 25→60 m to 65%. Falloff stacks with zones.
- **Reloading:** a gun reloads on its own only when empty. The top-up after 150 frames without firing is gone, so switching weapons no longer refills a partial magazine.
- **DK strafe offset:** in `poseSlot`, turning the legs' clip toward a strafe (slot 2, `legY`) now turns only the hips' movement from their rest spot. It used to turn their whole offset about the origin, and DK's hips sit well behind his origin, so his body swung out to the side.
- **Samus visor:** DObj 73 is Melee's translucent green glass. Its render mode is XLU, its material colour is (85,255,0) at 0.9 alpha, and its TObj is set to MODULATE colour and BLEND alpha. mrip exported it untinted with an alpha cutoff, so its rim drew gray. `tools/melee-rip/fix_samus_visor.py` patches each costume's .glb with that costume's colour and alpha blending. Re-run it after re-ripping Samus.
- **Bot aim:** the aim error is 0.8× what it was, scaled per fighter (`BOT_AIM`: DK 0.5, Luigi 0.75, Samus and Link 0.8, Falco 0.85). Slow shots get a fuller lead, and DK aims up for his coconut's drop. Luigi now runs with melee out; only Samus keeps her gun out on the run.

### Stuck in walls, respawn ammo, hit / kill / hurt sounds (2026-12-04)
- **Stuck inside the map:** the body spheres (physics.js `resolveBody`) ignore any contact facing mostly up, because floors belong to the ground probe. A fall past a wall's top edge could therefore sink the feet below the top, and once inside the block the spheres touch nothing. New `insideSolid(x, z, y)` (collision.js) checks whether the first surface above the feet, within 2.5 m, faces up. If it does, `unstick()` (arena only, after every physics step) stands the fighter on top when the top is within 1 m, or otherwise steps them out sideways to the nearest free spot (8 directions, up to 3 m). Tested by placing a fighter inside an FD cover wall: they were out within half a second.
- **Respawn:** respawning clears the magazine, the reload and the gun cooldowns, so you come back with a full magazine.
- **Sounds:**
  - `aHitSnd` (`arena/hitsound.mp3`) plays on hits you land, at most once every 45 ms. `aKillSnd` (`arena/snd_se_common_stage_fall.wav`; `killsound.mp3` is kept in the folder, unused) plays on kills. Both are unplaced. Sound keys that end in .mp3 or .ogg now load as named.
  - The hurt sound is your own fighter's Melee damage cry (their voice set's 'damage' lines), local player only, at most once every 0.6 s.
  - Options in both the main menu and the pause menu have On/Off toggles for the hit, kill and hurt sounds (`SND_OPTS`, saved in localStorage 'sndOpts').

### Arena round D
- Melee cooldown: `JAB_CD_MISS` 62 → 31, then 0 for now (the attacks' own end lag is enough; put 31 back if melee gets spammy).
- The local player's hurt sound is no longer a voice line. It's the user's own `sounds/arena/hurtsound.wav` (taken from Melee); the earlier rip of SE 142 was near silent and is gone. It's throttled to 120 ms and gated by the Hurt sound option.
- Every damage-only hit (gun rounds) used to play the generated `sfxHit` thud, which drowned out the hit and hurt sounds. In the arena it's now skipped when you deal or take the hit (takeHit.js). The old "King" powerup sound no longer plays on your kills; the kill sound replaces it.
- Main menu: the grid is now the page background (`body.menu` in game.css), and the renderer clears see-through (`alpha: true`, `scene.background = null` while the menu shows), so fighters draw over it.
- The hit, hurt and kill cues play through `sfxCue` (audio.js): their own bus (`cueBus`, still set by the sound-effects slider), and every other sound effect dips to half (`duck`, between `master` and `mainOut`) for about 0.25 s, so gunfire doesn't bury them. Volumes: all three at 1.0.
- K.O. heal: the killer gets back a quarter of their health bar (`KO_HEAL`, arena.js `die`), capped at full, with a "+N health" message for the local player.
- K.O. voice: when you make the kill, the victim's `die` cry plays at 1.0 on the cue bus (`voice(kind, vol, cue)` → `sfxCue(..., 1)`, no dip), so the kill sound doesn't bury it.
- Coconut Gun: dmg 9 → 25 (×2.5 = about 62 health a body hit: 3 body hits or 2 head hits kill anyone), falloff [10, 30, 0.6]; coconut radius 0.17 → 0.3, hit radius 0.7 → 0.9.
- Training CPU picker (pause menu, offline arena only): `src/arena/cpupick.js` fills `#gmCpu` with fighter and skin dropdowns (Random or a pick), Add CPU (up to 3) and a Remove per CPU. It sets `CPU_PICK` in arena.js, which `addBot(id, skin)` and the B key use. online.js `gameMenu` calls `arenaHooks.cpuMenu` on opening.
- Dominations (TF2's rule, arena.js `die`): `FT['domK' + slot]` counts a fighter's kills on that slot since that slot last killed it (plain numbers, so rollback copies them). The 4th (`DOM_KILLS`) is a domination: a gold feed line for everyone ("X is DOMINATING Y"), plus `incredible.wav` and a banner for the dominator and `failure.wav` and a banner for the victim. Killing your dominator is revenge: a feed line, `congratulations.wav` for the avenger and `complete.wav` for the dominator. Only the dominated player sees the icon over the dominator's name tag (`.ptag.dom`, fighter.js): the dominator's series emblem on a flat circle in their slot colour (`CHARS[id].emblem`, characters/index.js), Melee's own HUD emblems from IfAll.usd `Eblm_matanim_joint`, ripped to `textures/emblem-*.png` by `tools/melee-rip/memblem.py`. `clearDom()` resets on a new match, a reset and when CPUs change.
- Fonts: every HUD and menu font is now Melee's own text font, `css/fonts/melee.ttf` (`--font-hud` in game.css, with `size-adjust: 88%`). `tools/melee-rip/mfont.py` builds it from main.dol: 32x32 I4 glyph tiles from file offset 0x3b6840 + 256 + 512·n (0–9 at 666, A–Z 676, a–z 702, punctuation 893–929), traced into outlines and written as TrueType by hand (fontTools isn't installed). Digits share one width, and the hyphen is a trimmed minus sign, since Melee's font has no hyphen. Characters it lacks (·, ✖, kana) fall back to Arial Black. The Google Fonts link (Chakra Petch) is gone. (The font sits under css/ so the server serves it without a change to its allowed folders.)
- Main menu: the info box (`#mmBar`) is in `.mm-side` beside the panel, under the map preview on the map step. Its text (modes, maps, the Other and Options pages) is in `src/descriptions.js`. The footer's controller line wraps instead of widening the grid (`minmax(0, 1fr)`). The font has é/É (Melee's e/E with an acute drawn on, `mfont.py`). The `@font-face` is weight 700 only, with `font-synthesis-weight: none` on everything (and `font-synthesis: style` on body), so Firefox shouldn't embolden the already-bold font (untested in Firefox; see NEXT-SESSION.md). `previews/maps/fd.jpg` was retaken for the new Final Destination.
- Next (asked for): the menus and HUD built from Melee's own assets. MnMaAll.usd is the main menu as HSD scenes (`MenMain*_Top_joint` / `_animjoint` / `_matanim_joint`: the backdrop, the base panels, the buttons); IfAll.usd is the HUD (`DmgNum`, `ScInf*`, `Stc_*`).

## Jigglypuff rebalance, Mario / Ganondorf / Ness / Peach, Rapier plan (2026-12-05)

**Jigglypuff**
- Air control: `JIGGLYPUFF_FA.airCtl: 1.35`. The arena's `airMove` scales the air max speed and acceleration by `FA.airCtl` (fall speed and gravity are unchanged, so she stays floaty); index.js multiplies her platform `airAccel` / `airMax` by it.
- Rollout cancels into anything from 25% of its charge time (`RO_CANCEL = round(PR.x34 * 0.25)` = 23 frames: `iasa` on `nspecialRoll(Air)`, with `keepStick` so a held stick doesn't block the IASA, stateMachine.js). A jump out of a **fully charged** roll (`FT.prFull`) is a full hop that keeps vx / vz (`rollJump`).
- Arena shotgun (GUNS.jigglypuff): dmg 4.5 a pellet, range 16, near 6, and pellet radius `pr: 0.3` (`rayHits` takes a radius). Fire sound `aJigglyShot` = the user's `sounds/arena/jigglypuff_gun_shoot.wav`; DK's Coconut Gun fires `aCoconut` = `sounds/arena/coconut_gun_fire.wav`.

**New fighters (indices 12-15).** Ripped like Falco / Sheik / Pikachu: model, costumes, anims, frame data, attrs, script events, sounds, announcer clip, stock and CSS icons. Character-select buttons are in Melee's order.
- New tools: `tools/melee-rip/fd_game.py` (frame data and attributes read from the game's own scripts and PlXx.dat, no website file needed; checked against Pikachu's website file: only looped windows differ) and `art.py` (dumps an article's attrs and item-state hitboxes). `vis.py` survives empty / short display-list tables (Peach). `memblem.py` also writes `emblem-mother.png` (index 8).
- Melee facts found on the way: script frames are 1-based; a figatree's frame count includes the end frame; aerial landing lags are ftData attrs 0xE8-0xF8; the website frame data's throw `baseKb` is the script's value >> 2 (Pikachu's fthrow shows 11 for 45).
- Announcer clips (MxDt.dat table at file offset 57796, by external char id): Mario 510021, Ganondorf 510006, Ness 510026, Peach 510027.
- Stock icons (`textures/stock-<id>-<code>.png`): mario 008-014, ness 064-069, peach 070-076, ganondorf 175-181.
- **Mario** (`mario.js`): all four specials ported from ftMr*: Fireball (projectile kind 11 in projectiles.js: falls, bounces off floors and walls, 6% fire), Cape (counter / reflect window [6, 33] from the script's flag 1, turns the victim round in takeHit.js, air boost 0.7 once per landing via `FT.landN`), Super Jump Punch (root motion, helpless, landing lag 30), Mario Tornado (stick drift, tap-to-rise 1.2 capped at 1.4 once per landing). physics.js counts landings in `FT.landN`.
  - Left: Fireball and Cape models (articles 0 and 2 are untextured placeholders now), helpless drift 0.6, Tornado's slope rotation, particle gfx.
- **Ganondorf** (`ganondorf.js`): normals, throws and frame data are Melee's; specials ported from ftCaptain's C (second round, untested in play; see NEXT-SESSION.md). walkAccel is 0.08 (Melee's +0x4 is 0). Head joint is joint_19 (guessed from PlCo's HeadN; looks right in the viewer).
  - Left: the C code of all four specials (Warlock Punch's turn-around, Gerudo Dragon's grab, Dark Dive's catch / throw, Wizard's Foot's landing). They play as motion chains now.
- **Ness** (`ness.js`): normals and frame data. Left: PK Flash / PK Fire / PK Thunder (and PKT2) / PSI Magnet's absorb, the yo-yo charge holds (usmash / dsmash), the victory fanfare (ff_nes.hps is in the audio folder; `victory: null` for now).
- **Peach** (`peach.js`): normals and frame data; height 1.8 (rip 19.07 units). Her forward tilt has one version only. Left: float, Toad (counter), Peach Bomber, Parasol (with its float and open-parasol drift), turnips (pull, item, the random faces), the random fsmash item (club / pan / racket).

**Rapier.** `RAPIER-PLAN.md` (project root) is the plan for moving collision and vehicles to Rapier; nothing is rewritten yet, waiting on the user's go-ahead.

**Model sets (second round).** Melee's FtPartsDesc model sets are handled by `setPartGroups` (rig.js) from `CHARS[id].partGroups`; Peach's fsmash props and Ganondorf's sword are hidden at spawn, and the rip now drops every set's low-poly copies. Details and the Ness / Peach findings are in NEXT-SESSION.md.

## Matchmaking queue (2026-12-05)

**Find match** (`#findBtn`, on the map step under Training / Create room) puts players into a room with strangers. It needs no server of its own (`findMatch` / `qScan` / `qClaim` / `qAuto` in `src/net/online.js`).
- **Queue rooms:** 20 fixed room codes, `QA01`-`QA20` (`Q_ROOMS`), on the same broker as coded rooms. A friend can also join one by typing its code.
- **Joining:** the player tries each code in turn through `guestWire`.
  - A host in its lobby takes them in.
  - A room that is full or in a match answers `full`, and the player moves to the next code. So does a host that doesn't answer within 8 s (`Q_STEP`).
  - `peer-unavailable` means nobody hosts that code, so the player claims it and hosts it (`hostOpen(code, true)`).
  - If two players claim the same code at once, the loser (`unavailable-id`) scans again, up to 4 times.
- **Start:** a queue room starts by itself 20 s (`Q_WAIT`) after a second player joins, or sooner once everyone is ready. The host sends the time left in the `lobby` message (`q`). Back in the lobby after a match, the timer starts again.
- **Tested:** two tabs through serve.py's relay (`RELAY`) matched into QA01 and reached the countdown on their own. Not yet tested on the public PeerJS broker or between two computers.
- **Limits:** no region or skill matching. Connections that need a relay are slower, since they go through PeerJS's free TURN servers. The host decides who won.

## Lobby cap, post-match vote, text chat (2026-12-05)

- **Rooms hold up to 8 players** (`roomCap`, online.js; arena was 32). The user asked for this until the networking improves.
- **Vote after every match, Halo-style** ("Post-match vote" in online.js): when the lobby comes back (`backToLobby`), the host runs `voteStart`.
  - First the next game mode (`GAMEMODES`), then the next map. Each stage offers up to 3 random options and lasts 12 s (`VOTE_MS`), or ends once everyone has voted.
  - Most votes wins. A tie, or no votes, is a random pick among the leaders.
  - The test maps (`TEST_MAPS`, now exported from arena/map.js; menu.js imports it) are never offered.
  - The game-mode stage is skipped while `GAMEMODES` holds one mode (only `ffa`, Free for all, for now).
  - The vote state rides in the `lobby` message (`vote`), so a player who joins mid-vote sees it. A 'cast' message carries a vote to the host. Matches can't start (ready-up or the queue timer) until the vote ends. The result is posted as a yellow system chat line.
  - **Teams:** see "Teams mode" (2026-12-08). Matchmaking rooms now get a game-mode vote (Free for all / Teams).
- **Text chat** ("Text chat" in online.js; `#chat` at the end of index.html, `.chat-lobby` in the lobby; CSS at the end of game.css):
  - In the lobby, the chat box is always shown.
  - In a match, Y opens the input (Enter sends, Esc cancels). A new message pops the window up for 7 s.
  - Messages go `{ t: 'chat', s }` through the host, which echoes them to their sender too. 120 characters at most; the host drops a slot's messages that come within 300 ms of its last one.
  - input.js ignores keys typed into text boxes, so typing doesn't move the fighter. Y was the platform mode's up-smash key; online it opens the chat.
- **Tested in two tabs** (through serve.py's relay): the 8-player cap, lobby chat both ways, the map vote on host and guest with tallies and the result, and Y → type → Enter in a match state. Not tested: a real match ending into the vote. Background tabs stall the countdown, so the end of a match was faked by setting `NET.phase`.

## Samus's cannon pose (2026-12-05)
With her secondary out, Samus's upper body holds the first frame of her `nspecial_shoot` clip (Charge Shot's fire), the user's choice. It's set in `aimPose` (arena.js), which also covers the menu's weapon preview. Before this she used jab1's hit frame, the fallback for fighters with no hold of their own. Checked in the preview: `FT.upC` is `nspecial_shoot` at frame 0.

## Fox's and Falco's blaster grip (2026-12-05)
The blaster's grip hung below Fox's hand. The bone was already right (RThumbNb, `joint_67`; Falco's `joint_61`). The fault was the offset. Melee's `it_802742F4` → `it_80274F48` pins the article's `bone_attach_id` joint to the hand joint's position and rotation. That id is 1 for both blasters (the modelDesc at article +0x10, word +8), so it's `joint_01`, under the root. Pinning it cancels the root `joint_00`'s offset of (0, -1.6, -2.3), which our attach kept. The item keeps its own scale, 0.85 × its scale attribute (1.0), from `it_8026BAE8` in ftfoxspecialn.c. The `G.bone` loader in arena.js now zeroes `joint_00`'s position and gives it `G.boneScl` (0.85 for both). Checked in the preview: `joint_01` sits exactly on `joint_67`.

## Fox's blaster pose (2026-12-05)
With his secondary out, Fox's upper body rests on frame 3 of `nspecial_loop` (the user's pick; the pose viewer counts frames from 0). A shot still plays the loop for 12 frames, now starting from frame 3. Falco keeps frame 0 for now. Set in `aimPose` in arena.js. Checked in the preview: `FT.upC` is `nspecial_loop` and `FT.upT` is 3.
- Raised slightly at the user's request: `aimUp: 0.105` (radians, about 6 degrees; first 0.06) on `CHARS.fox` (characters/index.js). The arena's aim lean in clips.js adds a fighter's `aimUp` to the crosshair pitch, so any fighter can take this trim. Checked in the preview: his hand pitched 3.4 degrees higher at 0.06.
- Tail: Fox's tail (`joint_17`-`20`) hangs off HipN, the split joint, so the arena's split pose (clips.js `legSet`) had counted it as upper body and frozen it on the gun pose. Joints listed in a rig's `legTail` (`RIGS.fox.legTail: ['joint_17']`; `G.legTail` in rig.js) now join the legs' set and play the regular animation. Checked in the preview: the tail moves with the idle while the upper body holds `nspecial_loop` frame 3. Falco's tail (`joint_17`) is set the same way (`RIGS.falco.legTail`).

## Fox's blaster in his victories (2026-12-05)
Fox holds his blaster in `victory1` and `victory2` (and their loops). `victory3` is the arms-crossed pose and has none.
- The user set this from the poses. A first pass followed `ftdemo.c`'s `on_create_fighter` table, which spawns the blaster for demo motions 0, 1, 5 and 6. Read as indices into Fox's demo table (Win1, Win1Wait, Win3, Win3Wait), that gave Win1 / Win3, and that was wrong for Win3. So that table isn't indexed the way it looked.
- It's a held prop on `CHARS.fox`: `models/fox-blaster.glb` on `joint_67`, shown while `state === 'victory'` and `winN` is 1 or 2.
- When it shows comes from the demo motions' own scripts (Fox's demo table at ftData +0x14, script pointer at +0xC; decode with `ftcmd.decode_script`). Their Held Item Visibility event (opcode 35, `ftAction_80071F34` → `ftCommon_8007F5CC`; 1 = shown) works like this:
  - **Win1:** hidden, shown at frame 4, hidden at frame 90, once he's put it away after the spin. Win1Wait has no events, so it stays hidden.
  - **Win2, Win2Wait1, Win2Wait2:** shown.
  - **Win3:** has none.
  - So victory1 shows it for `FT.f` 3 to 88 (script frames are 1-based).
- Props can now take `article: <scale>` (rig.js). That pins the article as Melee holds it: `joint_00`'s offset is zeroed and the root is scaled relative to the bone. Fox's is `article: 1`, his own model scale, as Win1's `it_8026BAE8`.

### Link's bow (2026-12-05)
- The bow was huge and lopsided because of a bad export, not a wrong model. In `models/pluto-bow.glb`, the 142 vertices of the limb mesh (primitive 0) that carry more than one skin weight were stored in the grip joint's local space (joint_03's bind), not model space. That threw the lower limb about 14 Melee units below the grip.
- Fixed in the file: those positions and normals were moved by joint_03's bind world matrix, using a one-off script. The bow is now about 10.2 units, symmetric about the grip, and 1.17 m in game against Link's 1.8 m.
- The prop is now on `joint_64` (Melee's RThumbNb; the bow article's bone_attach_id is 1) with `article: 1`. rig.js zeroes `joint_00` through `joint_<attach>` so the attach joint sits on the bone, as `it_80274F48` does.
- The bow's resting pose is its bind pose. Melee's bow item animations bend the limbs (joints 5/6 and 10/11, with an x-scale of 1.4 on 6/11) and pull the string (joint 8, z down to -8) while charging. They now play.
  - The data is in `src/characters/pluto-bow-anim.js` (`BOW_ANIM`), exported from the item's 6 state AnimJoints. States 0/1/2 are draw, hold and release; 3-5 are the air versions.
  - `pluto.js` `bowState` picks the state from his nspecial move (start, Loop, End, Air) and the frame from `FT.f - 1`. The hold state loops.
  - A prop's optional `anim: { data, at(FT) }` is applied each frame by `poseArticle` in rig.js. Each track replaces that part of the joint's rest TRS, as HSD's AObj does, with rotations in Z·Y·X order. `at` returning null puts the joints back at rest.
- Other Melee-ripped article glbs could share the export bug. Check them if one looks warped.
- **Link's secondary (bow) pose (arena.js):**
  - Between shots he holds `nspecial_start_air` at frame 26 (`BOW_REST`, the user's pick). The menu and viewer preview use the same pose through `aimPose`.
  - Drawing plays the start on from frame 26, counted by `FT.bowT`, which has no cap. `FT.bow` is still the power and caps at `BOW_FULL`. Past the start's end the draw loops `nspecial_loop_air`, and the release plays `nspecial_end_air`.
  - The bow item follows with its air states 3/4/5 on the same frame (`bowState` in pluto.js).
- **Link's bow pose, the user's trim (2026-12-05):**
  - The user posed `nspecial_start_air` frame 26 in Blender: only the head (`joint_39`) and `joint_40` changed.
  - The turn from the clip to the user's pose is `CHARS.pluto.upFix` (index.js): per-bone quaternions, post-multiplied onto the clip's local pose. clips.js `animPose` applies it while one of `upFix.clips` (the three air bow clips) is the aim clip, so the whole draw, hold and release carry it.
  - To redo it, use the scripts in `tools/gun-poses/`:
    1. `py clip_pose.py models/pluto-anims.glb nspecial_start_air 26 <pose.json>`
    2. `blender -b -P blend_clip.py -- <pose.json> models/pluto.glb <out.blend> models/pluto-bow.glb joint_64 <bow pose.json>`
    3. Edit the .blend.
    4. `blender -b <out.blend> -P read_clip.py -- models/pluto.glb <edit.json>`
    5. The deltas are `clip⁻¹ · edit` per bone.
  - The files are in `work folder (temp files)/gun poses/pluto_bow_*`.
- **Arena leg split fix (clips.js `legSet` / `legPose`), all fighters:**
  - A leg's top is now any keyed leg bone whose parent isn't a keyed leg bone, including through joints no clip keys. Link's right leg hangs off the hips through `joint_11`, which nothing keys, so it used to inherit the hips' blend toward the aim clip and turn his knee in.
  - The tops' positions are also mapped onto the legs' hips. With an aim clip up, the legs now match their own clip exactly, measured at 0° on every leg joint.
  - **Chest turn:** `joint_17` (the chest) is also turned −27.7° about up, the user's number, with `joint_18` riding it. The bones hanging off `joint_18` (19, 39, 51, 69, 72) carry the opposite turn plus `upFix.pos`, offsets in the parent's frame, so they keep their world pose at frame 26.
  - **Unkeyed bones:** `joint_72` isn't keyed by any clip, so clips.js builds its trim from its rest pose each frame and restores it when the bow is away.
  - **How it was made:** a scratch script that takes the edit pose, turns 17/18, keeps every other bone's world matrix, then recomputes locals minus the clip's.
- **Unfinished fighters (2026-12-05):** `WIP_IDS` (registry.js: mario, peach, ganondorf, ness) are left out of bot picks: arena.js `addBot`'s random fighter and the Training CPU picker's list. Their menu buttons were already `hidden` in index.html. The V / controller-back swap still cycles through every fighter. Remove an id from `WIP_IDS` when that fighter is done.
- **Player outlines (2026-12-05), `src/core/outline.js`:** drawn like Halo Infinite's, as a clean line around each fighter's silhouette in the slot's colour. The line shows through walls, and the hidden body is never filled in. There is no model copy any more: the old normal-pushed shell meshes and the body materials' stencil writes are gone.
  - After the frame (and bloom) is drawn, `renderOutlines` (main.js) draws each fighter in `OUTLINED` into a mask render target with depth ignored. The skinned meshes use `G.outline` and the rigid props use `G.outlineR`. Each mesh's material is swapped for the mask material and put back afterwards.
  - A full-screen pass then draws the ring outside the mask: 16 directions at the full and half width, `WIDTH` 2.2 CSS px times the pixel ratio, with coverage as alpha.
  - fighter.js still sets `G.outline.color` and `.visible`; it's hidden in the menu.
  - The cost is about 1.8 ms a frame at 1536×1152, against about 3.3 ms for the scene.
  - Only fighters within `RANGE` (45 m from the camera) and in view are outlined. The mask clear and the edge pass are scissored to the union of their screen rectangles (projected from each model's culling sphere).
- **8-player lobby performance (2026-12-05):** Training allows 7 CPUs (`MAX_CPUS` in arena.js; cpupick.js disables Add at the cap). `COLORS` in targets.js has 8 slot colours. `?prof` adds sim / anim / misc / draw / out timings (gl.finish waits) to the FPS readout.
  - **Culling:** fighter meshes are frustum-culled again. `cullSphere` (rig.js) gives each mesh a whole-body bounding sphere: the bind bounds ×1.5 plus 1.5 m, so animation never pops a limb out (`model.userData.cull`).
  - **Shared skeletons:** GLTFLoader makes one Skeleton per SkinnedMesh. `shareSkeleton` pools identical ones, so each fighter's bone matrices are computed and uploaded once, not once per mesh.
  - **LOD (Melee's own low-poly models):** each fighter model has its `-lo.glb` beside it (`models/<id>[-<Code>]-lo.glb`, from `MLOD=1 py mrip.py`: the model lookup's lo groups replace the hi ones in the main group). `addLod` loads it and binds its meshes to the hi model's bones by name. `lodFrame` (fighter.js, every tick) switches by camera distance: lo past `LOD_FAR` 24 m, hi again under `LOD_NEAR` 21 m. A fighter in a part state (Samus's morph ball) stays hi. About a tenth of the triangles (Samus ~40%).
  - **Layers:** the camera sees layer 0. The sun's shadow camera also sees `LAYER_SHADOW` (1). The lo meshes always cast the shadow (layer 1, plus layer 0 when far). The hi meshes cast none and go to `LAYER_OFF` (2) when far. Ragdoll clones hide the lo meshes and put the hi ones back on layer 0 with shadows.
  - Measured in the pane, 7 bots ~30 m out: 9.0 ms a frame with hi models, 5.7 ms with lo (render plus outlines).

## Samus's double jump (2026-12-05)
- **Cause:** `faFromAttr` (fighter/framedata.js) never read `maxJumps` from the attributes file. Every other fighter sets `maxJumps` in its own `fa`; Samus's `SAMUS_FA` doesn't, so her `S.FA.maxJumps` was undefined, `FT.jumps` became NaN and `FT.jumps > 0` was never true (Platform, 2D and Arena all read it). Fix: `faFromAttr` now takes `a.maxJumps`, else the base's. All the other attribute files agree with their fighters' own values.
- Checked by script in Platform: full hop, falling, air jump rises (vel.y -0.06 -> +0.22), a third press does nothing, landing restores 2. `determinismTest()` passes. 2D and Arena use the same field; not played there.

## Online bots, direct connections, net readout (2026-12-05)
- **Bots online (Arena):** the host adds them in the lobby (`#botAddBtn` / `#botClearBtn`) or mid-match with B. Lobby entries are `NET.players[s] = { ..., bot: true, ready: true }`; a joiner arriving at a full lobby replaces a bot. The host runs their AI (`arenaHooks.botIn`) and sends their inputs as `'in'` with `bot: slot` (session.js: `bots`, `humans()` for acks / frame advantage, `remotes()` for waiting). Mid-match: `botAdd` builds the fighter everywhere out of play (`botDormant`: `FT.dead`), each machine sends `botReady` once it has the model, then the host sends `botGo` with frame f (`rbBotGo`; `doActs` brings it in as f starts, `arenaHooks.botActivate`; a rollback past f takes it out again). Saved states are now matched to fighters by slot (`fs[i].s`); the hash skips dead fighters and includes the slot.
- Checked with two tabs (driven by a worker timer: background tabs in the pane don't run requestAnimationFrame): a lobby bot plays from GO, a mid-match bot joins on both machines with matching K.O.s; ~2000 frames, 783 rollbacks on the joiner. The host flagged one desync at frame 2040 (about 550 frames after the bot joined): unknown yet whether bots cause it or it's the desync the user already saw without bots.
- Netcode plan and the direct WebRTC path / F9 readout: `NETCODE-PLAN.md`.

## Host-authoritative Arena netcode (2026-12-05)
Online Arena runs on `src/net/authority.js` instead of rollback (`session.js` still runs Platform / 2D). See NETCODE-PLAN.md steps 3-4 for how it works. Wiring: online.js picks `auStart` / `auTick` when `NET.mode === 'arena'`; messages `ai` (client inputs, to the host only) and `snap` (host state) go on the unreliable channel; `gone`, `botGo` and `swap` go to `auGone` / `auBotGo` / `auSwap` while `AU.on`. `session.js` exports its input packing (`toA`, `toF`, `NEUTRAL`, `QUIT`, `N`). Effects travel with the snapshots (`fx`; `particles.js` fxNote / fxEvent / setFx, see NETCODE-PLAN.md). Next: lag compensation for hitscan (step 5), delta snapshots.

## Balance pass, Marth's Shield, ammo (2026-12-07)
- **Ammo:** every secondary has a reserve (Link's bow too, since 2026-12-08: 12 arrows, no magazine, one spent a shot) (`GUNS[id].res`, `FT.res`); reload draws from it, out of ammo says so. Ammo packs (`src/arena/ammo.js`, `models/arena/ammopack-medium.glb`) are on every map, away from the health packs. They're scarce on purpose, to push melee: none for the first `AMMO_FIRST` frames of a match (45 s, `resetPacks` in arena.js), back `AMMO_BACK` frames (45 s) after being taken. Clips: Falcon 4, Fox 18, Falco 8.
- **Blocking is gone** (superseded: blocking is back, see "Arena shield, teching, landing marks" below) for everyone; right click (the `block` bind, now labelled "Alt fire / shield") is Falco's stun laser (2 rounds, projectile kind 13, hitstun) and Marth's Shield.
- **Marth:** no gun; his secondary is the Shield (`src/arena/guard.js`, `models/marth-shield.glb`). The pose and placement there are temporary: the user is posing `work folder (temp files)/gun poses/marth_shield_pose.blend` (shield parented to joint_29); read it back and replace `guardPose` / `renderShield`'s placement.
- **Pikachu:** gun-pose file `work folder (temp files)/gun poses/pikachu_gun_hold.blend` (blend_hold.py), waiting on the user. Up special: one tap one zip, a tap within 14 frames the second.
- **Samus:** the arena cannon's charge shows Melee's Charge Shot on her cannon (`CHARS.samus.chargeBall`, through the character entry to avoid an import cycle) and the shot itself uses that model (projectiles.js kind 5, `b.cs`). Gear models preload (`gearPreload`). The Missile is fired on the run in the arena (`arenaMob` moves keep driving and striding; no air stall).
- **Mario:** his cape (`models/mario-cape.glb`, PlMr article 2) is a prop on joint_42 during the side special; static (the article's own cloth animation isn't ripped). Its reflect was already there (`capeWindow`, `arenaReflect`). His broken moves: the user will report them after playtesting.
- Other: tech rolls x2 distance; grab magnetism on a grab's first frames; Falcon's nair second hit homes if the first hit; Jigglypuff's Pound reusable in the air, no headshots on her; Sheik's air needles no longer leave her falling on the ground (and any air move that ends grounded now lands).
- Not checked in play: Falco's alt fire and reserve ammo under real input (the browser pane was throttled), grab and nair homing.

## Muzzles and bloom (2026-12-07)
- **Every secondary fires from the drawn gun's muzzle** (`recordMuzzle` after `placeWeapon` in arena.js: the visible gun's far face along the aim, from its meshes' box in its own axes; kept as an offset from the fighter, `fRoot.userData.muzzleOff`). Glowing hands and Samus's cannon (`kind: 'burst'`) still fire from the hands. Shots go straight at the crosshair's point (`IN.tp`); aim assist is now a slight magnetism (cone 0.012 + 0.2/dist, at most 0.05 rad).
- **Bloom (Halo: Reach):** `FT.bloom` 0-1 of `bloomMax(G)` (single-round guns: their old `spread`; projectiles 0.03; shotguns 0, their pellet pattern stays, centred). The first shot from a settled reticle is exact; each shot adds `bloomUp` (0.35); it settles over `BLOOM_REC` (18) frames, `BLOOM_HOLD` (4) after the last shot. Per gun: `G.bloomMax`, `G.bloomUp`. The reticle (`#xhair`, `--bl`) opens to the same cone in screen pixels.

## Mario's cape, Mario's pose file (2026-12-07)
- **Item rips skin against the stored inverse binds.** `mitem.py` sets `USE_INV`, so `mrip.py` binds each joint with a stored inverse bind (JObj +0x38) to that matrix rather than to the rest pose. Mario's cape rests at scale 0.04 but is bound open at scale 1. Against the rest pose, its envelope vertices exploded once `CAPE_ANIM` scaled it open. `models/mario-cape.glb` has been re-ripped (`MC=Mr py mitem.py 2 ...`).
- **Mario's arm joints:** joint_07 / joint_30 are the shoulder twist joints (they sit on the shoulder), joint_08 / joint_31 the upper arm, joint_09 / joint_32 the elbow, joint_10 / joint_33 the wrist. `RIGS.mario` now uses them (2026-12-08): `elL/elR` joint_09 / joint_32, `fistL/fistR` joint_10 / joint_33. They were one joint short, so his glowing hands and throw grips sat at the elbows.
- **Pose file:** `work folder (temp files)/gun poses/mario_flame_pose.blend` starts from idle frame 0. It has arm and leg IK, plus a free waist (joint_04) and chest (joint_05). **Applied 2026-12-08:** the user posed it in `mario_flame_pose_old.blend`; read back with `read_clip.py` (`mario_flame_pose.json`), joint_04 and the torso (joint_05) up went into `src/characters/mario-hold.js` (`MARIO_HOLD`, `GUNS.mario.upPose`), played on the upper body like Pikachu's.
- **Marth's idle is Melee's own again.** His `idle_front` clip (an arena-only idle remade to face ahead, mrip.py SPEC `idle_front`) is removed from `models/marth-anims.glb` and from his `mspec.json` entry. The game plays `idle_front` only when a fighter has it (clips.js), and only for the upper body, over the legs' `idle`, so his chest was twisted about 60° off his hips. Jigglypuff keeps hers.
- **Marth's raised guard** is the user's pose (HOLDS.marthGuard, written by `tools/gun-poses/gen_guard.py` from `read_hold.py`, which now reads a `shield` object when there's no `gun`). The shield model's top is glTF +z and its face +y; `add_shield.py` and `renderShield` used to have it upside down and back to front.
- **Ganondorf is back** (out of `WIP_IDS`, his menu button unhidden). His secondary is Falcon's Super Scope (`GUNS.ganondorf`): two shots a clip, 12 in reserve, 3.0 a pellet, slightly harder knockback. His posed hold is the user's own (`work folder (temp files)/gun poses/ganondorf_gun_hold.blend`, read back with `read_hold.py` using hand joint_69, then `gen_holds.py ganondorf:joint_17`). It started from Falcon's hold, retargeted by `tools/gun-poses/retarget_hold.py`. The rig uses arms `joint_21 joint_23 joint_25 / joint_65 joint_67 joint_69`, legs `joint_05,07,09 / 11,13,15` and body `joint_04,joint_17`.
- **`blend_hold.py` locks meshless links in IK chains.** Ganondorf's forearm is skinned to joint_23, a stub past the elbow, and his hand hangs off joint_24, which carries no mesh. IK bent at joint_24 and the hand floated off the sleeve. Chain bones that deform no vertex now get `lock_ik_x/y/z`.

## Dummy CPUs, explosions, Samus tweaks, ghost outlines, Marth's parry (2026-12-07)
- **Dummy CPUs:** the pause menu's CPU picker has a Dummy box (`CPU_PICK.dummy`; B in a match adds one the same way). `C.dummy` makes `botInput` return after its recovery block: it never moves or attacks, only recovers. Tagged "(Dummy)".
- **Explosions:** `spawnExplosion(p, size, snd)` in core/particles.js: pooled puffs, a red fireball that darkens, black smoke that rises, sparks, and `arena/explosion.wav` (`aExplosion`). Used by Link's bombs (`boom`), Samus's bombs (`ssBlast`) and missile impacts; the rocket launcher (world.js `explode`) keeps its own. A stand-in until Melee's explosion effect is ripped.
- **Samus:** Bomb (down special) runs on the ground in arena (`arenaMob`). Missile (the user's call, past Melee): homing 2.0 units a frame, super 0.9 accelerating to 3.2, turn 0.042 rad a frame, hitbox and model × `MISSILE_K` (2.2). Forward air: its script's gfx 1041 events (frames 6, 13, 20, 27, 32) now call `m.onGfx` (events.js), drawn as small explosions past the cannon tip.
- **Ghost outlines:** `removeFighter` left the fighter's model in `OUTLINED`, and `shown()` only checked visibility up to a parentless root, so a removed fighter stayed outlined where it last stood. `removeFighter` now drops its models from `OUTLINED`, and `shown()` needs the chain to reach a Scene.
- **Marth's Shield (arena):** right click guards (guard.js `held('block')`). With the sword out, holding right click auto-swaps to the Shield and guards; letting go swaps back (`FT.autoG`); a Shield picked by hand stays. Left click with the Shield out is the parry (marth.js `PARRY`, moves `parry` / `parryAir`, on his Counter motion): 3 frames startup, catches for frames 4-31 (Mario's Cape window length), projectiles reflected (`arenaReflect`), melee nullified (takeHit.js `mv.parry`). A catch switches to the sword and `arenaIasa` turns to 1 (cancel into anything); a whiff hands over to `parryLag` after the window (frame 31), which plays the rest of the Counter motion (32-58) slowed over `PARRY.lag` (61) frames (a `clipHold` getter), no cancels. He runs at full speed through the parry (`arenaMob`, `m.mobK` 1: stateMachine.js passes `mobK` to `arenaDrive` / `arenaAirMove`); the whiff cuts his speed to `PARRY.crawl` (12%) at once. A white flash on the 3 start-up frames (`lcFlash`), his Counter sound (190097) as the window opens. 240-frame cooldown (`FT.parryCD`). Bots keep the sword out and hold block to auto-shield.
- **Mario's Cape (arena):** a whiff (no reflect, its hitbox hit no one) runs `CAPE.extra` (24) frames longer, with the motion past its hitbox (frames 14-34) slowed to fit (`FT.capeT`, a `clipHold` getter; `total` / `iasa` getters), and sets a 1.5 s cooldown (`FT.cd_sspecial` 90). A reflect (`onCounter` → `FT.capeOK`) or a hit (`FT.hit`) puts the motion back on its normal clock (it catches up at double speed): it ends on frame 35 as before, no cooldown. Offline it's unchanged.

## Arena shield, teching, landing marks (2026-12-07)
- **Blocking is back** for everyone (arena.js `BLOCK`, `canBlock`, `arenaBlock`): right click on the ground, front only (`BLOCK.front`), 45% speed. A blocked hit takes `chip` 0.1 of its damage, costs the gauge 1.6 per damage point (out of `max` 100), and slides the guard back along the ground: `slide` 0.5 of the launch the hit would have given, flat, at most 0.3 m/frame, carried as a launch (`kbDir` / `kbN`) so steering doesn't cancel it. It never lifts you or knocks you out of the guard. The gauge drains 0.05 a frame while held and refills `regen` 0.133 a frame otherwise (fighter.js); at 0, a guard break (100 frames of stun, gauge back to 40). Right click stays Marth's Shield, Falco's stun laser (gun out) and Ganondorf's heavy swing (sword out). Bots block again. The guard bar shows for everyone.
- **Teching (arena):** holding dodge as you land in hitstun is a tech (recovery.js `hitGround`; also no floor bounce, arena.js `arenaBounce`). Pressing it within 20 frames still works, and walls still need the press. Tech rolls snap to four directions relative to the camera (in, out, left, right). No dodge lock after a tech; the buffered dodge is cleared.
- **Tech rolls (arena):** 4x their clip's distance (`TECH_ROLL_K_ARENA`; 7.7-7.9 m measured on Falcon), the clip sped up to 20 frames (`TECH_ROLL_T`, `FT.rollSp`, `clipStep`'s new `df`), intangible all the way plus 6 frames after (`TECH_AFTER`). A tech roll that leaves an edge keeps at most 0.3 m/frame (physics.js). Dodge rolls are left alone: **slidedashing** (the user's movement tech, an engine quirk kept on purpose) is a dodge forward at a platform's edge that slings the fighter off with its roll speed; moves that push forward (Falcon's and Fox's side specials) do it too. Don't cap speed leaving an edge. Tech in place: over after 8 frames (clips.js `TECH_IN_T`), 16 frames intangible (`TECH_IN_INV`). Platform mode is unchanged (x2, the clip's own length).
- **Landing marks** (`src/arena/landmark.js`, render only): a drop mark under every fighter, always (see below), and, for a launched fighter, a yellow ring where the launch sets them down, worked out by running the launch decay and gravity forward (240 frames at most). The ring shrinks over the last 50 frames. Measured: lands within 1 m of the ring on the predicted frame in open space. It ignores walls, bounces and the fighter's own steering.
- Checked by script: a 16-damage blocked hit slid Falcon 1.5 m and he stayed grounded; tech rolls in four directions; edge fling fixed. Not checked in real play or online.

## Drop marks, throw hitstun (2026-12-07)
- **Drop mark** (landmark.js): always under every fighter, grounded or not. A filled circle in the player's colour (`COLORS[slot]`, radius `DOT_R` 0.42) and a thin ring in the same colour, radius `HR0` 0.52 on the ground plus `RING_PER_M` 0.16 per metre of height (at most `HR_MAX` 4). The yellow landing ring for launched fighters is unchanged.
- **Hits no longer free a stunned fighter (arena):** takeHit.js keeps a victim's hitstun, and their launch when it's stronger than the new hit's (`keep`, `FT.stun0`). arenaKnock never shortens hitstun: melee takes the longer of the new and the remaining stun; a shot or projectile on someone in hitstun leaves them in it. Before, any non-melee hit (Fox's throw lasers, a gun) set the stun to 0 and replaced the launch.
- **Throw lasers** (Fox's and Falco's b/u/d throws, `b.thr` in projectiles.js): damage only, everywhere.
- **Throw hitstun (arena):** at least the thrower's remaining frames plus `THROW_ADV` 15 (`arenaThrowLink`, hitboxes.js). Fox measured on a Falcon dummy at 60% health: down throw +22 frames, up throw +15, forward throw +23.
- **Fox's down throw base knockback is 37** (user's call, 2026-12-07): `fox-attrs.js` said 150, `fox-frames.js` 37; the attrs entry now matches.


## Jab resets, wavedash slide (2026-12-07)
- **Fox's down throw stays a tech chase** (user's call): no extra hold on a missed tech.
- **Jab resets in the arena** (takeHit.js): a hit too weak to tumble (`!FT.tumble`, kb < `TUMBLE_KB` 80) on someone in `down` / `downHit` jolts them on the floor (`downHit`), then forces the get-up in place (`getup`). Before, arena hits went straight to `arenaKnock` and the victim was up almost at once. Measured on a Falcon dummy: `downHit` 17 frames, `getup` 30 frames, intangible for the get-up's first 22, so it's open for 7 frames before it can act (frame 48). Falco's special laser resets too, since it has knockback; damage-only shots (Fox's arena laser, the guns, throw lasers) don't.
- **Wavedashes slide further, for everyone** (state.js `WD_FRIC` 0.62, was 0.75; `WD_SLIDE_T` 56 frames, was 44). The fighters' own attributes are unchanged. Measured: Fox 4.5 m (about 3.7 m before). Used by stateMachine.js (idle, land), arena.js (`slide`, land) and actions.js / physics.js.
- **Ground moves carry a wavedash slide** (actions.js `startMove`, stateMachine.js `attack`): a move started while still sliding keeps the slide as `FT.wdVx/z`. It's set aside while the move moves itself (arena drive, root motion, friction), added back, and slowed at the slide's own traction. `setState` clears it when the attack state ends; a jab string keeps it. Measured: Fox's wavedash plus a jab on frame 6 travels 5.0 m, the jab carrying the slide.
- **Ganondorf's sword in victory3.** His sword is part group 1, state 0 of his own model (dobjs 82-85). Melee's Win3 and Win3Wait turn it on with Change Model State, but the victory screen doesn't run demo scripts, so `GANONDORF_PARTSEL` shows it while `state === 'victory'` and `winN === 3`. Part groups are set in the sim tick (fighter.js), not the render.

## Ganondorf: jab, float, float rig (2026-12-08)
- **Jab:** `STRING.ganondorf = ['jab1']` (arena.js). The default string, `jab1, jab2, ftilt`, gave him three swings because his jab2 is Melee's unused, hitless motion. His jab1 is Melee's own: frames 3-5, 7-8%, BKB 30, KBG 100, electric.
- **Float** (`src/arena/float.js`, `CHARS.ganondorf.float`): hold jump in the air while falling and he hangs for up to 300 frames (5 s). His horizontal velocity is pinned to what it was when the float began, with no gravity, drift or air friction, and it carries on after the float ends. It ends on release, at the limit, on a hit, or on landing. It can happen once per airtime. `floatTick` runs in fighter.js between `stateLogic` and `fighterPhysics`. He has no float animation yet: the user is animating one.
- **Symmetric-named rigs:** `tools/gun-poses/sym_names.py` renames a pose .blend's joints to mirrored `.L` / `.R` names, for Blender's X-Axis Mirror and Paste Pose Flipped. It takes optional labels from a JSON file. Each bone keeps its game joint in a custom property, `joint`, and `read_hold.py` / `read_clip.py` read that. Ganondorf's float rig is `work folder (temp files)/gun poses/ganondorf_float_rig.blend`, built from his rest pose (`ganondorf_rest.json`, labels in `ganondorf_names.json`; the earlier fall-frame build is `ganondorf_float_rig_old.blend`). Build such rigs with `blend_hold.py ... sym=1`: it disconnects the joint bones and gives each left / right pair mirror-exact rest frames (right head and tail = left's mirrored across X, roll negated) and puts middle bones on X = 0. Without that, the game's rest frames aren't mirror images, so Blender's mirror copies the rotation onto a differently oriented bone and the sides drift apart. Checked: posing a left bone or IK target and pasting it flipped puts the right side at the exact mirror, and `read_clip.py` reads the unposed file back as rest. His sword (DObjs 82-85, with the low-poly 86-89 the game keeps off) is split into a hidden object, `sword (hidden)`, by `tools/gun-poses/hide_parts.py`, since the float never shows it: `GANONDORF_PARTSEL` hides it in game while `FT.flt > 0`, in melee and sword mode alike.
- **Float pose (2026-12-08):** the user posed the float in `ganondorf_float_rig.blend` (one frame); read back with `read_clip.py` into `ganondorf_float_pose.json`, then the changed joints (46: rotations, plus local positions where the pose moved them) went into `ganondorf.js` `GANONDORF_FLOAT_POSE`, which is `CHARS.ganondorf.float`. `float.js` `floatPose()` (called first in `arena.js arenaHoldGun`, which skips the weapon stance while it shows) eases the pose in and out over 16 frames on a smoothstep curve (`FLOAT.ease`), replacing the clip underneath entirely (joints the pose leaves alone go to rest, as in the .blend) and bobs his hips straight up and down by `FLOAT.bob` (0.035) every `FLOAT.period` (96) frames. Joints the pose turns that no clip keys are added to the clip player's list so they reset afterwards. Checked in the viewer by calling `floatPose()` directly (pose applied, bob ±0.035), not in a live match.
- `read_clip.py` reads only the current frame. An animated float will need a multi-frame read-back.

## Samus's cannon charge waits for the tap window (2026-12-08)
- Holding left click with the Arm Cannon: the first `G.tap` (10) frames are only the tap window (a release there is the 3-shot burst). The charge begins on frame 11: the charge loop clip, the smash-charge flash, the green ball, the hum and the sparks all start then, and the level counts from there (`FT.cnH - G.tap`; full after `G.full` frames of charge, then it fires by itself). Before, the flash and the clip started on the click. Not checked in play.


## Ganondorf's sword smashes: the Sword Ganon mod (2026-12-08)
- **Ike scrapped:** the user found the Ike retarget far off. Its clips, frame data file and tools (`ike_smash.py`, `ike_retarget.py`) are gone; `ganondorf-anims.glb` was restored from the copy taken before them.
- **Source:** the user's "Sword Ganon" Melee mod (`Downloads/Sword Ganon.zip`: a `PlGn.dat` and `PlGnAJ.dat` that put his Smash Ultimate sword smashes on his Melee rig). It replaces AttackS4S (one fsmash, no angles), AttackHi4, AttackLw4, and his forward tilts (AttackS3*, still kicks; not used).
- **Tools:** `mlib.py` reads `Pl<code>.dat` / `Pl<code>AJ.dat` from `MPL` when set (a mod's folder; model and costumes stay the filesystem's). Ripped with `MC=Gn MPL=<mod>/ py mrip.py <tmp> ganondorf anims`, `fd_game.py <tmp> 13 ganondorf`, then `sword_mod.py` (events and sounds of the three scripts) and `glb_clips.py` (copies clips between glbs by node name, renamed): `fsmash_m` / `usmash` / `dsmash` → `ult_fsmash` / `ult_usmash` / `ult_dsmash` in `models/ganondorf-anims.glb`. No `_charge` clips: mrip cuts those at the original moves' charge frames, so the moves hold their own frame while charging. Raw data copy: `work folder (temp files)/sword_ganon_smashes.json`.
- **Data** (`src/characters/ganondorf-sword-frames.js`, the mod's as is): fsmash 87 frames, charge 14, hit 28-30 (blade 22, hilt/body 14; 50°, bkb 40); usmash 68, charge 10, hits 20-23 (19, 80°) and 24-26 (14-12, 361); dsmash 82, charge 6, hits 16-18 (8) and 36-39 (14, 120°). Change Model State events are dropped (the arena keeps the sword out). Sounds from the scripts (`GANONDORF_SWORD_SND`, merged into `MELEE_SOUNDS.ganondorf.moves`): his voice 300043 (newly rendered, `sounds/ganondorf/melee/300043.wav`), the sword swing 159, his smash cry.
- **Moves:** `swordFsmash`, `swordUsmash`, `swordDsmash` (ganondorf.js); Q on the ground with the sword out, aimed like the usual smashes (arena.js).
- Not checked in a live match.

## Teams mode (2026-12-08)
Online Arena game mode, picked by the host in the lobby (`#gmPick`, built from `GAMEMODES` in online.js: Free for all / Teams; matchmaking rooms vote on it instead).
- **Teams in the lobby:** each lobby entry has `p.team` (0 Red, 1 Blue), sent in the `lobby` message. A newcomer, player or bot, joins the smaller team (`fixTeams`, run by `pushLobby`). Switching to Teams, the host's **Random teams** button and a vote for Teams deal balanced random teams (`shuffleTeams`). Players pick a side with **Join Red / Join Blue** (`#teamPick`, message `team`), with no cap; the host can move anyone by clicking the team chip on their lobby line (`team` with `s`). A match needs a player on each team (`teamsOneSided`; a matchmaking room re-deals instead of waiting).
- **Sync:** `start` carries `teams` (`teamsFor`: a team per slot, -1 for empty), stored as `NET.teams` for the whole match; a CPU added mid-match gets the smaller team in `botAdd` (`team`). Online Arena is host-authoritative (authority.js), and the team table never changes during a match, so it can't drift.
- **Helpers** (fighter/targets.js): `TEAM_COLORS`, `TEAM_NAMES`, `teamOf(slot)` (-1 outside a teams match, also offline and in the lobby), `allies(a, b)`, `colorOf(slot)` (team colour, else the slot colour).
- **No friendly fire:** `targets()` leaves teammates out, so melee hitboxes, grabs, projectiles, guns, aim assist and lock-on pass them by; `queueHit` (takeHit.js) drops hits between teammates (explosions, vehicles: `gearHit`); `arenaDamage` ignores damage from a teammate; rockets fly through teammates (world.js). Bots don't target teammates; melee assist and dash targeting (`assist`, `pickTarget`) skip them.
- **Score:** a team's score is its players' K.O.s (`teamScore`, arena.js); the first team to `TEAM_KILLS` (20) wins (`onlineTick`). `decide` sends `end` with `team` and the host's final score `sc`; the result reads "Blue Team wins! (20 - 14)", the narrator says "red team" / "blue team", and the team's top scorer takes the win spot. A time-out tie is no contest. On the result screen the whole winning team lines up across the win spot facing the camera, the top scorer in the middle and the rest out to either side by K.O.s (1.7 m apart; the camera backs off 1.4 m per extra player), and the top scorer's victory theme plays (`endMatch`). The top HUD bar shows both team scores (`.as-team`); the Tab board colours names by team.
- **Outlines and tags:** fighter.js colours the outline and the name tag with `colorOf`, so each fighter keeps a red or blue outline for the match.
- **Tested** in two tabs through the local server: mode switch, auto-balance, Join Red/Blue on a guest synced to the host, start with `NET.teams` matching on both, team colours on outlines and tags, `targets()` without teammates, direct and explosion damage blocked on a teammate but not on a foe, team scoreboard, and the Blue win text on both machines (the end was sent by hand). Not tested: a full match played to 20, real projectiles and guns in play (they go through `targets()` / `queueHit` / `arenaDamage`), two computers.
- **Open:** a player who leaves mid-match takes their K.O.s out of their team's score; spawns aren't grouped by team.

## Capture the Flag (2026-12-08)
A third online game mode (`GAMEMODES.ctf` in online.js, `teams: true`, `maps: CTF_MAPS`), built on Teams: the same lobby teams, `NET.teams`, no friendly fire and team outlines. Code: `src/arena/ctf.js`.
- **Maps:** Dreamland 64 and Pokémon Stadium only (`CTF_MAPS`). Picking CTF moves the room to Dreamland if needed, the other map buttons are disabled, and a matchmaking vote for CTF only offers those two maps (`mapOK`). The flags stand on the maps' existing flag spots, the rooms inside each team's fort (`ARENA.bases[team]`, melee-maps.js `flag()`). Players start and respawn at their own fort (`ARENA.teamSpawns`; arena.js `respawn` and `arenaOnlineStart`).
- **Rules** (`ctfFighter` / `ctfWorld`, run inside `arenaTick`): touch the other team's flag to take it, and it rides on your back. Bring it to your own flag spot while your own flag is home to capture. A carrier who is K.O.'d drops it where they last stood on the ground. Touching your own dropped flag sends it home, and a dropped flag goes home by itself after `CTF_RETURN` (1800 frames, 30 s). A carrier who leaves sends it home. First team to `CTF_CAPS` (3) wins; at time, more captures wins and a tie is no contest (`decide`, `onlineTick`).
- **Carriers:** `runMax` × `CTF_SLOW` (0.75), and no secondary: `setWeapon(1)` refuses, Marth's auto-shield doesn't come out, and a secondary already out is put away (`ctfCarrying(slot)`).
- **Sync:** `CTF` (`caps`, `f[team]` = { st 0 home / 1 carried / 2 dropped, by, x, y, z, t }) is plain numbers in the saved state (`cf` in rollback.js `saveState` / `loadState`), so the host's snapshots carry it.
- **The flag model** is original, built in ctf.js (`makeFlag`; not a .glb): a steel pole, a gold knob, a cloth in the team colour with a white band, waving (vertex wave; faster when carried), plus a dark stand with a team-coloured ring marking the capture spot. Carried, it's placed behind the carrier's back, scaled to their height, cloth trailing. Both flags are in `OUTLINED`, so they're outlined in their team's colour through walls (within the outline's 45 m range).
- **HUD:** the team pills show captures / 3, plus "flag taken" / "flag down"; the kill feed gets coloured lines for taken / dropped / returned / captured (`ctfFrame` compares with the last frame drawn, so clients show the host's events), and the narrator calls "red team" / "blue team" on a capture.
- **Tested** on the host with a bot on Dreamland: lobby (CTF in the mode row, maps limited, room moved to Dreamland), start at the team forts, take, carry (secondary put away), capture (score 1 / 3 in the HUD and feed), drop on K.O., the enemy returning their own flag, and how the flag looks. Not tested: a guest machine (snapshot sync of `cf`), Pokémon Stadium in play, a full match to 3.
- **Open:** CPUs ignore the flags (they just fight).

## Achievements and achievement skins (2026-12-10)
- **Data:** `src/achievements-data.js`. Every fighter has two generic achievements, Top Scorer (win 3 matches: the top
  `kills*1000 - deaths` of everyone in the match, so in Teams you must out-score your own team and the other) and
  Dominator (dominate a player), plus its own (`ACH_OWN`, signed off by the user: Falcon Punch K.O., reflected-shot K.O.,
  Falco's shine K.O., tipper K.O., DK's Leader of the Bunch (5+ Coconut Gun K.O.s and no other K.O.s in one match),
  Luigi's misfire K.O., Link 3 arrow K.O.s in a match, Rest K.O., full Charge Shot K.O., Vanish K.O., Thunder K.O.,
  Super Jump Punch K.O., Warlock Punch K.O.; Ness and Peach are placeholders). An own achievement is a `kill(how)`,
  `match(M)` or `end(M)` test.
- **What counts (the user's choice):** only online Arena matches with another human at the start, and only K.O.s and
  dominations on human players. A win needs the match to end by "Game!" or "Time!" (not the host's manual end).
- **Kill credit:** every hit carries `how` (takeHit.js `queueHit`): the attacker's `FT.moveName` (with `*` for a
  sweetspot, Marth's tipper), `'gun'` for a secondary's round, or the projectile's kind while projectiles tick
  (`setHow` in projectiles.js: `reflect`, `charge` / `chargeFull`, `arrow`, gear kinds). `arenaDamage(dmg, from, hs, how)`
  keeps it as `FT.lastHow`; arena.js `die()` sends `{ k, v, how, dom }` to `achKO`. Online the host's K.O.s go to the
  clients as `ty: 'k'` entries in the snapshot fx list (particles.js `fxSend`, unmarked so clients never skip them;
  authority.js `playFx`), so a client only ever counts the host's K.O.s, not its own predictions. Match start / end:
  online.js (`achMatchStart` after `arenaOnlineStart`, `achMatchEnd` in `endMatch`).
- **Saved:** localStorage `achievements` (`{ [fighter]: { win, dom, own } }`). Unlock toasts (`.ach-toasts`, with the
  domination sound); Options > **Achievements…** (main and pause menus, next to Controls…) lists every fighter on the
  select screen with progress.
- **Fighter display rework (main menu):** when the box is at least 700x340 px, menu.js `frameBox` adds `.wide`:
  achievements on the left (`#fbAch`: a progress bar each, "Progress to completion" across all three, and the skin
  button `#fbSkin`), the fighter in its own lighter box in the middle (`.fb-figure`, which the camera now frames), and
  HP/speed plus the Melee/Secondary buttons on the right with flavour text under each. A smaller box keeps the old
  layout with no achievements. The skin button selects the achievement skin when it's unlocked; when it's locked it only
  previews the skin: not saved, never sent to a lobby (online.js `mySkin`), and `hide()` puts the saved skin back when the
  menu closes, so a match starts with the default/saved skin. Clicking it again goes back to the saved skin.
- **Flavour text:** `src/weapon-descriptions.js` (for the user to edit): `WEAPON_TEXT[fighter]` = `{ melee, secondary }`,
  and `SKIN_WEAPON_TEXT['<fighter>:<skin code>']` overrides either line for an achievement skin. The starting lines are
  placeholders I wrote; Ness and Peach are blank.
- **Achievement skins** (`ACH_SKINS`): Funky Kong (DK), Shirtless Falcon, Phantom Ganon (Ganondorf), RapMonster (Luigi),
  from the user's zips in `models/arena/achievementskins/`. characters/index.js appends them after the Melee costumes with
  `ach: <id>`; locked ones are greyed with a lock in the skin picker and the training CPU picker, `savedSkin` falls back
  to the default, and bots never pick them at random. **To add one:** rip with `MC=<code> MCOST=<costume whose layout it
  follows, Nr usually> MCF="<mod .dat>" py tools/melee-rip/mrip.py models <id> model <id>-<Code>.glb` (and with `MLOD=1`
  to `<id>-<Code>-lo.glb`; mlib.py's new `MCF` reads the mod file in place of `Pl<code><costume>.dat`), put its stock icon
  (24x24) at `textures/stock-<id>-<Code>.png`, and add a line to `ACH_SKINS`. Luigi's is a Pink costume (`MCOST=Pi`).
- **Checked:** the four skins load and render in the fighter display; the dialog; locked / unlocked picker; a simulated
  online match (tally, win, domination, DK's end test, toasts); real hits in Training tagged with move names, and bot
  K.O.s reaching the tally. **Not checked:** two real machines online (the `ty: 'k'` path to a client).
- Console helpers: `achDebug(id, k)` (marks one done; `k` null clears the fighter), `achTally()`.

## Star Fox Assault import: started (2026-12-10)
The user's dump: `C:/Users/shaya/Documents/Games/Star Fox Assault dump/files/`. Tools in `tools/sfa-rip/`; outputs so far
(GLBs, contact sheets) in `work folder (temp files)/sfa-rip-out/`.
- **Formats worked out:**
  - `.fpc` archives: u32 entry count, u32 offsets; each entry is an `NPAC` block. A level is `fpc/s_<mission>_01.fpc`.
  - `NUDC` = one mesh (one material): see the layout at the top of `nudc.py` (bounding sphere, uv-layer count at +0x3B,
    attribute descriptors at +0x80, GX display list of u16 indices per attribute). Positions are float, y-up.
  - `NUTC` texture packs: see `nut.py` (formats 3 RGBA8, 4 CMPR, 5 C4, 6 C8, 10 I8, 11 RGB5A3; palettes). A NUDC's
    material names its texture by the GIDX id, and ids are only unique within a pack: in an .fpc each model pack is
    paired with the NUTC entry just before it.
  - Root `nud_pack_XX.pac` / `tex_pack_XX.nut` are skies and backdrops (sky domes), not level geometry.
- **Corneria City** is mission 7's level, `fpc/s_07_01.fpc`: model packs at entries 40, 42, 44 with textures at 39, 41,
  43. Export: `py tools/sfa-rip/sfa2glb.py <out.glb> "<dump>/fpc/s_07_01.fpc@42" "<dump>/fpc/s_07_01.fpc@41"`; look with
  `tools/sfa-rip/view.html?model=<glb>,<glb>&eye=x,y,z&at=x,y,z&maxr=300` (maxr hides sky-sized pieces).
- **Corneria City in the arena (2026-12-10, second session):** map id `corneria` (`src/arena/corneria.js`, registered in
  `map.js` `MAPS` / `useMap`, menu text in `descriptions.js`), at world offset (-1500, 0, 0). Model
  `models/arena/sfa-corneria-city.glb` = `py tools/sfa-rip/sfa2glb.py models/arena/sfa-corneria-city.glb
  "<dump>/nud_pack_01.pac" "<dump>/tex_pack_01.nut"`. Drawn unlit (MeshBasicMaterial, vertex colours); its meshes are
  the collision (not the sky, sea or blended layers). It loads when corneria.js is imported (page load), so it's ready
  for the first match there. No preview still yet (`previews/maps/corneria.jpg`). Checked in the browser (training).
- **What the missing buildings were:** a NUDC holds several submeshes (u16 count at +0x0A; one 0x80-byte record each
  from +0x20, every record with its own material, attributes and display list). The exporter read only the first.
  Now nudc.py `count()` / `parse(d, base, k)` and sfa2glb.py export every submesh as a primitive. Also fixed: the uv
  layer count can run past the real layers (dropped when the attribute is invalid).
- **The VS map is the root `nud_pack_01.pac`** (+ `tex_pack_01.nut`), the VS build of mission 7's city; the root
  `nud_pack_XX.pac` files are level model packs (`nud_pack_20` = `s_07_01.fpc@42`), not only skies. Its spawns are
  `_vs_A05.bin` (matched by checking every `_vs_A*.bin` point against the meshes). `_vs_A*.bin` layout: u32 n (12),
  n u32 section offsets, n u32 counts; sections alternate point lists (x, y, z f32, u16 angle in degrees, u16 group)
  and byte lists (index lists, maybe per player count). A05 sections as used: 0 = 12 player spawns; 4 = 8 spots with a
  facing (taken as vehicle spots); 6 and 8 = 24 ground spots (taken as item / weapon spots); 1 and 10 = high points
  (air?). These roles are read from where the points sit, not from code. Not yet known which `_vs_A` is which other map.
- **Scale:** 1 SFA unit = 1 m (the characters in `fpc/b0101-b0901.fpc` are about 1.35 units tall; buildings 30-80).
- **Materials:** submesh record +0x30 bit 0x04000000 = lit (vertex colours at half scale, 0x80 = 1, doubled on
  export); unlit (the sky) as they are. The material table has one 0x20-byte entry per texture layer (count at record
  +0x3A): flags, texture id, sampler bits, ..., +0x18 four blend bytes. sfa2glb.py writes one primitive per layer on
  that layer's own uv set (glTF material extras: `layer`, `env`, `bm`); the first is the surface, later layers are
  blended over it (in game: polygon offset, no collision). Layer flags with bit 0x100 (0x80000181, 0x80000281, 0x500)
  are **reflection maps** (e.g. 0x10000267, a sunlit sky): GX sphere-maps them from the normals, so the game draws them
  with MeshMatcapMaterial. Drawn by their uvs they were the "chrome ball" tile the user saw on glass towers.
  Blend bytes: `00000f0f` opaque, `01000f08` **additive** (neon rings, sign glows, lights: opaque textures on black),
  `01000008` blended over the layer below, or, as a
  lone layer 0, the cloud-shadow, ground-shadow and sky cloud/moon overlays. Those lone overlays are **hidden** in game:
  their C8/IA8 textures have no clear background (alpha 150-250), so their GX blend isn't plain alpha; decode it to
  bring back the clouds. Textures go through rig.js `brighten` (linear, as the Melee and Half-Life 2 models).
- **UV scroll (Corneria):** material entry +0x14 -> a record `u32 kind (1 = scroll), f32 u, f32 v` in repeats/s;
  `extras.scroll`, animated by `CORNERIA.frame` (untested). **Test Range** / **N camera** / viewer pickups: NEXT-SESSION.md.
- **Weapon pickups (Corneria):** CORNERIA is a `world: true` map; its 24 `_vs_A05` item spots carry the five guns in
  turn (respawn 20 s). Models: `s_07_01.fpc@40` meshes 188 Blaster, 197 Machine Gun, 189 Gatling, 196 Sniper Rifle, 190
  Homing Launcher, textures in **@39** (`sfa2glb.py models/arena/sfa-<gun>.glb <fpc>@40 <fpc>@39 --only N`).
  `nud_pack_30` is the special weapons (Fireburst Pod, Demon Launcher, Demon Sniper, Predator Rocket ...).
  Shots: the disc's `_vs_shot.bin`, 0x28-byte s16 records, id at +0x22, read as speed (0.1 m/s), life (frames), turn,
  spread (f32 deg at +0x08), damage to pilot / Landmaster / Arwing at +0x0E. Ids: 1-4 Blaster and its yellow/blue/red
  charge, 5 Machine Gun, 6 Gatling, 7 Sniper (8 Demon Sniper), 11 Homing (10 Demon Launcher). world.js `SFA_SHOT`,
  `SFA_DMG` (0.12, x DMG_MUL 2.5: the Sniper one-shots); arena.js `sfaWeapon`. Ammo from the game's guides (MG 200,
  Gatling 100, Sniper 10, Homing 10). **Not from the disc (my picks):** fire rates (MG 10/s, Gatling 15/s, Sniper and
  Homing a click, cd 45/50), the Blaster's charge times (30/60/90 frames), the missile's lock (nearest foe in 30 deg,
  80 m) and blast radius (4 m), the sounds (the arena's own; SFA's are in the CHDp banks, undecoded) and the bolts
  (the red laser, kind 6). `_aw_shot.bin` is the same table for the Arwing (ids 17-26).
- **Other s_07_01.fpc entries, now known:** 0-29 `CHDp` pairs are **audio** (DSP ADPCM banks, 32 kHz; entry 21 is
  5 MB), not collision. 30-34 are **particle / effect** packs (a NUTC, a SELT name table, then node-tree effect
  scripts: `AW_PLASMA1`, `AW_EXP1`, ...). 45 is the render-group table (`BUILD_VS`, `PIER_3_VS`, `SIGNAL_E`, ...).
  `fpc/vs_city.fpc` is a table of 42 records of 0x28 bytes (u16 fields; probably shot / weapon parameters: compare
  with `_vs_shot.bin`). `fpc/b0101-b0901.fpc` = the playable characters (skinned NUDCs: most submeshes don't export
  yet).
- **Still missing on the map:** the clouds (above), trees (no tree meshes found yet), the smoke plumes (mission
  effects), a map boundary (you can walk out over the 3.5 km ground plane; SFA's own limit isn't decoded), real-time
  lighting (only baked vertex colours). ~1060 draw calls, ~10 ms a frame for the renderer.
- **Motions (`mot_pack_XX_2.mot` / `_4.mot`), decoded 2026-12-10:** `tools/sfa-rip/mot.py` (layout at its top). Each
  file is motions back to back: a 16-byte header (step 2 / 4 game frames per sample, slot count = 2 per joint, track
  count, length in game frames, u32 byte size), a slot table (slot 2j / 2j+1 = joint j's translation / rotation -> track
  index or 0xFFFF), a base pose (6 s16 per joint: t xyz, r xyz; 0x8000 = 180 degrees; bones along +x), then frames of
  only the animated triples (absolute values). `_2` and `_4` are the same motions at two sample rates. Pack 00: 95
  motions, 29 joints; pack 01: 81 motions, 25 joints (so each pack is one skeleton). `mot.py` stops 0x2058 bytes before
  the end of pack 00 (a record it doesn't recognise yet). **Not known yet:** which pack is which pilot, which motions
  are the weapon holds, the joint hierarchy (not in the .mot), the Euler order and the translation unit (pack 00's
  hip is 28329). The `b0X01.fpc` packs are mission-briefing scenes, not the pilots (their JNT*/MOT* tag hits are
  coincidences inside texture data). Next: the pilot models, probably `nud_pack_XX.pac` with the same XX
  (`nud_pack_00` is 23 small NUDCs, likely rigid parts one per joint).
- **Pilot models (found 2026-12-10, later):** `nud_pack_24`-`28` and `62`-`66` each hold one pilot-sized NUDC (the
  character-select models; `select.fpc` entry 1 has the same ones). `nud_pack_24`'s is at 0x7880: 8 submeshes in model
  space (bounds about 1.35 m tall). Each submesh record has one more attribute at +0x98 (u32 offset, u16 count 0x140,
  then 0) that reads as zeros, and the display lists carry only position / normal / uv indices: no per-vertex joint
  indices found yet, so how a submesh follows a joint (one joint per submesh? a field in the record?) is open.
  Motion packs are not one per pilot: `mot_pack_24` mixes 8- and 18-joint motions (a scene's several objects), so the
  pack number names a scene or map, and a motion's skeleton is whatever its slot count says. The joint tree is in none
  of these files; it may be in the game code (`m*.rel` modules or main.dol).
- **Not started:** the five weapon pickups (Blaster, Sniper Rifle, Homing Launcher, Gatling Gun, Machine Gun: their
  models are probably in `nud_pack_41-51`), the Arwing (flight on the vehicle system in world.js).
