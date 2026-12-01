# Handoff: 3D platform fighter (formerly Red Ball Roll)

Read this first. It tells a new Claude session what the project is, how it's built, what the user cares about,
and what has already been decided, so you don't re-derive or re-litigate it.

Last updated: 2026-12-01.

## What this is

An original Three.js **3D platform fighter** in the vein of Rivals of Aether 2, played against a training dummy (a punching bag that shows its damage %). The old Red Ball Roll ball mode, its terrain playground and the grapple anchors were removed on 2026-11-29; the game is fighter-only now.

Everything runs in the browser, with no build step. The fighter side is the active focus.

### Fighters

All five are original characters. Each is loosely inspired by a familiar archetype, which the user describes this way:

| id | Name | Inspired by | Notes |
|---|---|---|---|
| `donny` | Donny Domingo | Captain Falcon | Fast, heavy rushdown brawler. Model: `models/fighter.glb`. |
| `spark` | Spark | Fox | Light, very fast, fast-faller. Model: `models/spark.glb`. Energetic, nimble animations with a Sonic-like run (forward lean, arms trailing behind). Two-shot laser burst with leading auto-aim. Laser auto-cancels on landing. Long side special. |
| `baron` | The Baron | Marth | A stern English commander and fencer: graceful, big swooping sword arcs, and a low lunging run. Model: `models/baron.glb`. The sword is a separate model, `models/baron-sword.glb`, held in `joint_15`, with its tip as the `tipR` joint. Tipper hitboxes. Has a cape. |
| `ganno` | Great Ape Ganno | Donkey Kong | A mythical, yellow, sun-powered ape. Gorilla-sized (height 2.75) and top-heavy. Knuckle-walks on all four limbs and runs by slamming his fists down (`plantHands`). Model: `models/ganno.glb`. |
| `dave` | Dave | Luigi | A Black take on the plumber-brothers archetype, with a goatee. Floaty and slippery, with a huge wavedash and odd, powerful specials. Model: `models/dave.glb`. |
| `pluto` | Boy From Pluto | Link | A blue alien swordsman, left-handed, with a bow, boomerang, bombs and a hookshot grab. Model: `models/pluto.glb`, props `models/pluto-<prop>.glb`. |

The movesets were written from SSBWiki descriptions and frame data of each archetype's moves.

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
| `src/characters/` | `donny.js`, `spark.js`, `baron.js`, `ganno.js`, `dave.js` (each: `*_FA`, poses, `LOOKS.<id>`, `RIGS.<id>`, moves, throws, sounds) and `index.js`, which registers them into `CHARS`. Engine code never imports a character file; it goes through `CHARS`. |
| `red-ball-roll.legacy.html` | The old single-file game, kept as a backup only. |
| `models/*.glb` | Character models. These must stay separate files and never be embedded in the HTML (user requirement). |
| `sounds/` | WAVs. Common sounds sit at the root of `sounds/`; per-character folders hold `domingo/` and `spark/`. Voice grunts are named `<name><n>`, and hurt sounds have descriptors such as `<name> damage`. The clips contain no dialogue. Fighters without their own folder use only the common sounds. |
| `build-artifact.py` | Builds `artifact-build/` for the shared Artifact. It packs each model and each sound folder as base64 `.js` files (`window.PACKED_MODELS` / `window.PACKED_SOUNDS`), because Artifacts can't serve `.glb`/`.wav`. `loadGlb()` reads the packed data when it's present. The page is `index.html` minus its wrappers, with the packed `<script>` tags before the import map; `src/**/*.js` and `css/` are copied alongside and must be published through `files`. |
| `tools/model-preview.html` | A standalone model renderer (front and three-quarter views). Usage: `tools/model-preview.html?model=../models/dave.glb`. |
| `previews/` | Rendered PNGs (`dave.png`). |
| `../three.js/` | A shallow clone of the latest three.js (r188dev): `src`, `examples/jsm`, `docs`, `manual`. It's for reference only, and the game uses **r128**, so check API differences. |

- **Artifact:** https://claude.ai/artifact/8PyNhdRW9ftSZroq6J9APp (the module build). The old link, https://claude.ai/artifact/SBjYfEiU2jQr88dnfwTLGq, is the pre-split single-file build; leave it alone.
- **Rebuild:** run `python build-artifact.py`, then publish `artifact-build/index.html` to that URL, passing every file the script prints through `files` (unchanged `models/*.js`/`sounds/*.js` can be left out).
- **Read first:** a new session must `read` the artifact before publishing to it.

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
- **Arm angles are relative to the torso.** When the body leans forward, add the `lean` into `aRf`, or the arm points at the floor. The Baron does this automatically: `bp()` for look poses, and a pass after `finishMoves` adds `lean` to every key's `aRf`. His keys are authored as if the torso were upright.
- **`hL` (0 to 1):** keeps the model's head level and facing straight ahead, whatever the body does. Only the GLB path uses it. The Baron's run uses it.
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
  - **Joints and IK:** `jointWorld(name)` gives a joint's world position. `legIK` is two-bone IK. `plantFeet()` plants the lowest foot point (toe or heel) in the `PLANT_STATES` without rotating the ankles. `plantHands()` handles Ganno's knuckles.
  - **Hands:** they only have whole-hand curl (`GLB.fist`); there's no per-finger posing.
  - **Cape:** The Baron's cape is three side-by-side strips (`joint_26`, `28` and `30`, each with one child). Each strip steers toward a world angle measured back from hanging straight down. That angle is 55° at rest (the model's own drape), streams out to about horizontal with speed, and always stays at least about 50° off the line of his back.
- **Input:**
  - **Keys:** WASD, Space jump, Shift shield (Shift + direction rolls, Shift + C spot dodges), C crouch, E up-modifier, Q smash, F grab, X walk, R/T or middle click lock-on, Enter reset, V switch fighter, H hitboxes and blastzone outline.
  - **Mouse:** left click attacks, right click is special, and the camera uses pointer lock.
  - **Buffering:** a press buffer, `BUF`/`took()`/`held()`.
  - **Controllers:** the Gamepad API covers XInput, DInput and SDL controllers. A WebUSB GameCube adapter driver supports native mode (VID 057E, PID 0337, init byte `0x13`, 37-byte reports). Neither was tested on real hardware. WebUSB may be blocked inside the Artifact iframe.
- **Lock-on:** while locked on, attacks auto-face the target (`turnFace`, `targetAng`).

## Mechanics as tuned (the user asked for these specifically)

- **L-cancel:** universal 9-frame window (`LC_WINDOW = 9`). A successful L-cancel gives `landLag / 3`. Aerial landing lag is ×1.25.
- **Wavedash:**
  - **Input:** air dodge (Shift) during jumpsquat. Jumpsquat is 4 frames for Donny and 3 for Spark.
  - **Not a unique animation:** it's a normal landing (landing lag, then the landing pose, then idle) while sliding. `FT.slideT` lowers friction (×0.75). Holding the direction keeps the slide going.
  - **Air dodge landings:** a landing from an air dodge with momentum slides the same way.
  - **Speed:** `wdSpeed` was raised by about 12% for everyone.
- **Roll:** a fast dodge of 24 frames, intangible on frames 3–15, covering about 3.4 m (twice the old distance).
- **Dodges:** Shift + direction rolls immediately, with no need to shield first.

## History (oldest to newest, condensed)

1. Ball mode, terrain, grapple; then Feebling, a stand-in fighter, became Donny with his own model.
2. Spark was added with his model. Then:
   - Energetic animations and a Sonic-style run.
   - Sound system (common plus per-character sounds and voices).
   - Feet planted firmly in idle. The user rejected ankle-flattening because it rotated the feet into the body; the idle poses themselves were edited instead.
3. Lock-on auto-facing. Spark's burst, auto-cancel and longer side special. The Shift dodge rework, L-cancel and wavedash. Mouse and keyboard controls. Controller and GameCube adapter support.
4. Three new fighters from SSBWiki moveset descriptions and framedata. Then the user's models were hooked up and the fighters renamed (Valen became The Baron, Tusk became Great Ape Ganno, Wendell became Dave).
5. Ganno was made gorilla-sized and turned into a four-legged knuckle-walker.
6. Dave's PNG preview. Dave's mustache was reweighted from the leftover `neutral_bone` to the head (`joint_04`) in `models/dave.glb`.
7. Rolls doubled in distance and sped up. Wavedash reworked as a normal landing while sliding.
8. The Baron got his own look and sweeping attack arcs.
   - **Cape:** fixed; it was flipping upward.
   - **Run:** a reference pose from the user (`model_skin3_run.glb` in Downloads) was fitted numerically. **The user rejected it** ("isn't really working"), so it was rolled back to the earlier procedural low-lunge run. The level head (`hL`) and the cape fix were kept. Don't re-apply the reference fit unless asked.
9. The three.js clone and this handoff.
10. Module split: the single file became `index.html` + `css/` + `src/` ES modules (r128 via import map), with no behaviour change; `build-artifact.py` publishes the modules, and the build moved to a new artifact link (see Files).
11. Fighter-only: ball mode, terrain and grapple anchors removed. New stage: a floating octagonal main platform (radius 14, top at y 0) with three low soft platforms (y 3.2, 120 degrees apart) and one high centre platform (y 6.4). Soft platforms are pass-through from below; crouching on one drops through (`FT.dropT`). Blastzones are a cylinder (`BLAST`: r 34, top 30, bottom -20): the dummy is K.O.d past them (counted in `FT.kos`, respawns dropping from above); the fighter respawns at `SPAWN`.

17. Donny on authored clips + Melee frame data (2026-11-29). The user is hand-animating every character (one .glb of named clips on the character's rig) and has a separate chat generate Melee-style frame data JSON.
   - Donny's model is now `models/donny.glb` (finger rig, 42 joints: fingers 10-19 L, 24-33 R; right arm 21-23, legs 34-41); clips in `models/donny-anims.glb` (`CHARS.donny.anims`). `fighter.glb` is unused.
   - `src/fighter/clips.js`: clip playback (state picks clip, blends, settle clips; anim state lives in FT so rollback stays deterministic), root motion from the hips bone drives movement for move clips that travel; `rootV` per clip ('apply'/'strip').
   - `src/characters/donny-frames.js` is generated from `work folder (temp files)/donny framedata.json` (script recreated as needed: keep totalFrames/iasa/chargeFrame/autocancel/landing lags/throw/hitFrames). `donny.js` `fromFD()` builds moves; touching hit windows = one hit, a gap = a new hit.
   - Hitbox offsets (`boneBox` in hitboxes.js): limb bones z along the bone; bone 0 x forward; bone 1 (hips) z forward, in facing space. Sizes/offsets in model units.
   - `src/fighter/melee.js`: Melee knockback (kbg/bkb/wdsk, 361 angle, hitstun kb*0.4, hitlag, 0.051 decay, MU = 0.115 m per Melee unit), used for any hitbox with `kbg`; other fighters keep the old kb/kg. Also clanks (9% rule), shieldstun, grab mashing / escape jump, reaction clips (hitstun_{high,mid,low,air}{1-3}, tumble).
   - Throw release frames aren't in the data: fthrow 11, bthrow 12, uthrow 11, dthrow 31, uspecial throw 2 (from hand motion in the clips). Data oddities flagged to the user: fsmash_l has a stray usmash hitbox at frame 63; rapid loop hits only on 4-5.

18. All five fighters on authored clips + frame data (2026-11-30). Spark, The Baron, Dave and Ganno got finger-rig models (`models/<id>.glb`), clip sets (`models/<id>-anims.glb`) and frame data (`characters/<id>-frames.js`, generated from `work folder (temp files)/framedata_skin2-5.json`: skin2 Spark, skin3 Baron, skin4 Dave, skin5 Ganno). Old models are in `work folder (temp files)/old models/`.
   - Shared builder `src/fighter/framedata.js` (`fromFD`, `pummelFD`, `nameMoves`); windows: a gap or the same boxes again = a new hit. Back-throw angles under 90 are mirrored. `projectiles` frames call `m.fire`.
   - Engine hooks: `m.then()` (next move when one ends), `m.pick()` (variant chosen at start), `m.onLand(vy)`, `m.helpClip`, `m.reflect` (counter window that only catches shots), cargo throws `c<x>throw` + `carry_*` clips, `FT.thrownT` (throw shots aim at it).
   - Rigs: Spark/Ganno = Donny's layout (Spark tail 42-44); Baron 49 joints (sword joint_24 in the mesh, cape 43-48, legs 35-42); Dave 41 joints (arms off joint_02, legs 33-40). Cape/tail are keyframed.
   - Gaps in the data, flagged to the user: Spark's side special and up-special launch have no hitboxes; Dave's rocket flights have none except `sspecial_1_air`; Ganno has no cargo-throw or pummel data (cargo throws borrow his b/u/dthrow launches) and no air down special; several Baron air side-special entries carry extra windows copied from other moves.
   - The Artifact build is ~70 MB: publish it in two parts (the page, src and half the models, then the rest).
19. Character index and attribute files (2026-11-30). **Character index** (the skin numbers in every data file name): 1 Donny, 2 Spark, 3 The Baron, 4 Dave, 5 Ganno, 6 Boy From Pluto.
   - `attributes_skinN_1.json` (Melee-unit movement) and `throws_skinN.json` (grab frames, pummel damage, throw launches, Ganno's `carry_*` cargo throws) are generated into `characters/<id>-attrs.js` and applied in `characters/index.js` via `faFromAttr` / `applyThrows` (framedata.js). The attribute files replace the hand-tuned `*_FA` numbers they cover (gravity, speeds, jumps, traction, weight...); accelerations, wavedash and jump drift stay. Throw release frames still come from the animations (the throw files' active frames are bystander/laser windows).
   - Hitboxes added in code where the data had none (`addHits` / `hit` in framedata.js): Spark's Streak dash (trails back along its path) and Ignition launch; Dave's rocket flights. Spark's dash moves by its clip's full root distance over 3 frames (the clip jumps on its last key).
   - Not implemented: `canWallJump` (no wall jumps in the engine). Dave's traction was 0.0025 in his file; the user confirmed 0.025 (Melee Luigi's) and the JSON was corrected.

20. Recovery, controls and lock-on (2026-11-30).
   - src/fighter/recovery.js: ledges on the main octagon's 8 edges (grab while falling with hands near the edge; one fighter per stretch; jumps restored; 30 intangible frames only once per landing/hit; options after 8 frames: toward/up climb, attack -> ledgeAttack, shield -> roll in, jump, away/down drops, 300-frame timeout). Knockdown: a tumbling (or hard) landing in hitstun -> down (26-frame bounce, then attack -> getupAttack, shield/stick -> roll, jump/up -> getup, auto after 2 s). Tech: shield within 20 frames before floor/wall/ceiling (in hitstun, or tumbling: in tumble shield is a tech, not an air dodge); floor tech in place or rolling with the stick. Clip names it uses when a character has them: ledge_hang, ledge_getup, ledge_attack, down_bounce, down_wait, getup, getup_attack, tech (stand-ins otherwise).
   - Shield drop: crouch while shielding on a soft platform. Runs can only be cancelled into a dash attack (plus specials, grab, jump, shield).
   - Lock-on targets one opponent: S.lockT (1 dummy, slot+2 fighter) travels in the input frame's lock field -> FT.lockT; R / middle click cycles, T off; pads: D-pad left/right cycle, up last hit (S.lastHitT), down off. Camera sits 45 degrees off the fighter-target line.
   - Controllers (controllers.js), GameCube layout (user-designed): Z = up modifier, L light = down modifier (L hard also crouch/fast fall); R = shield; R+A = grab (A with R held, or A then R: also a jump-cancelled grab). A/B wait 2 frames for each other: A+B on the ground = smash (Z: up, L: down, else forward aimed by the stick). Z/L + A or B = up/down tilt or special (air: Z+A uair, L+A dair). A in the air = nair (pad held bit). C-stick left/right = camera always; in the air a flick up = fair, down = bair (Z held: uair, L: dair). Checked with a simulated pad; not tested on hardware.
   - Baron's drawn sword is models/baron-sword.glb on joint_24 at [0, 0, 1.8] (lined up with his sword hitboxes). Donny's up-B rises ~7 m; Spark's side-B dash is capped at 5.5 m and loses its speed as it ends.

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

22. Boy From Pluto, character index 6 (2026-12-01): a blue alien swordsman, inspired by Link, with Link's Melee kit. He replaced a placeholder called Rowan (Donny's model with approximate data). His id is `pluto`, confirmed by the user; the `rowan` files are gone. Note that a browser that had Rowan saved as its fighter falls back to the default.
   - **Sources:** `work folder (temp files)/boy from pluto/` holds `model_skin6*.glb`, `framedata_skin6.json`, `attributes_skin6.json` and `throws_skin6.json`. They were copied to `models/pluto.glb`, `pluto-anims.glb` (121 clips, victory1-3 included) and `pluto-<prop>.glb`. `py tools/gen-data.py 6 pluto PLUTO "boy from pluto"` regenerates `pluto-frames.js` / `pluto-attrs.js`, and works for any skin.
   - **Rig:** 48 joints (`RIGS.pluto` in `pluto.js`). He's left-handed: the sword bone is joint_13 (left), the item bone joint_28 (right), and the sheath is on his back at joint_39.
   - **Held props** (`CHARS[id].props: [{ model, bone, show(FT) }]`): rig.js loads each one onto its bone and fighter.js shows or hides them every frame. The sword is out except during the bow, when it's sheathed and the bow is in hand. The shield is held unless the hookshot (grab) or a bomb (dspecial, first 16 frames) takes that hand. Thrown gear uses `CHARS.pluto.gear` models. `shotHand: 'fistL'` is where shots leave from and the boomerang returns to, and `onRangCatch` plays the catch clip.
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
     - Boy From Pluto: the arrow (data damage plus 3 to 11 for the bow's charge: 4-12), the boomerang (state 0 for its first 18 frames out, 1 later out, 2 coming back), and the bomb (state 1 the bomb itself on contact, state 2 the blast).
     - Spark: the laser's damage and size (state 0; no knockback, as before). The side-B afterimage boxes come from the data: state 0 on the ground, 1 in the air.
     - Dave: the fireball now hits with Melee knockback from the data.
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
   - **Not used yet:** `knockdown_spot_up/down` (standing straight to lying, 20 frames; the engine has no trip), `tech_walljump` (no wall jumps), Donny's `ledge_hang_2` and `uspecial_throw_alt`.
   - **Gaps in the new data:**
     - Null or empty entries: angled ftilt/fsmash for everyone except Donny's ftilt; `jab3` for Spark, Baron and Ganno; rapid jabs for Baron, Dave and Ganno; Donny's `uspecial_throw_alt`.
     - Pluto's `fsmash_m_2` still has no entry, so it still borrows the first slash's boxes.
     - Spark's laser has a second state (electric, 2%, large) that nothing uses yet.
24. Boy From Pluto's boomerang and bombs (2026-12-01).
   - **Boomerang:** it leaves on frame 24 (`RANG_AT` in pluto.js, where the clip's right-hand throwing swing ends), not on the data's frame 5, which comes before the wind-up. Until then the boomerang model shows on his right-hand item bone (joint_28). It's thrown from and caught by the right hand (`itemHand: 'fistR'` in characters/index.js; `shotHand` stays `fistL` for the bow).
   - **Bomb:** down special pulls a bomb out on the data's frame 16 and he holds it (`FT.bomb`: fuse frames left, 240 = 4 s; it shows in his right hand). While he's holding it, any attack, special or grab throws it (`tryItemThrow` in actions.js, using the move `itemThrow` / `itemThrowAir`, which plays the boomerang clip from frame 16 and lets go on frame 8). The aim follows the stick, the lock-on target or his facing. Up (E or up smash) throws it about 3.3 m up; down (C) sets it at his feet, or throws it down in the air. A smash throw goes 1.3× harder. A forward throw goes about 8 m, then bounces and rolls. When the fuse runs out in his hand, it goes off there (it hits others, not him). He drops it if he's hit or grabbed, and loses it on respawn.
   - Moves can now start partway into a clip: `m.clipFrom` in clips.js `moveClip`.
   - **Checked by script:** the boomerang fires on frame 24; the bomb is held, the forward, up and smash throws work, a hit drops it, `determinismTest()` passes and the console is clean. I didn't look at the throw's animation.

## How the user works (important)

- **They're watching their usage limit.** In this long session, small changes became expensive.
  - Keep turns lean: edit precisely, and verify with one targeted check rather than many screenshot passes.
  - Skip browser verification when told to.
  - Prefer fresh sessions for new pieces of work.
- **They give art direction by reference** to the archetypes (Melee or Smash animations, for feel only) and by screenshots. They expect animation to read clearly: no stiffness, no clipping, feet planted, heads facing where they should.
- **Feels like Melee.** The game and engine are tailored around being a 3D brawler instead of a 2D platformer, but it is very important that the feel of the characters and movement are comparable, with you and the user making game design decisions based on that.

## Open ideas, not requested

- **Ganno's stats:** tune his movement and weight.
- **Previews:** render the other models with `tools/model-preview.html`.
- **Sounds:** add sound folders for The Baron, Ganno and Dave once the user provides them. They currently use only the common sounds.
- **Hardware tests:** test the controllers and the GameCube adapter on real hardware.
- **three.js upgrade:** move from r128 to the current version (the split is done). Expect color-space and lighting changes in r152+ and r155+.
12. Online P2P (2026-11-29): `src/net/` — `net.js` (`NET` state + hooks), `online.js` (PeerJS rooms by 5-letter code, peer id `pfgt-<code>`; host is the hub and relays everything; lobby with character select + Ready; 3 stocks, 8:00 timer, host decides the winner; victory screen), `puppet.js` (remote fighters posed from streamed bone quaternions at 30 Hz, `targets()`, `touches()`, `lockTarget()`). Hits are attacker-detected and sent to the victim, who applies damage/knockback/`hitstun` itself (`takeHit`). Win animations: `src/characters/wins.js` (`CHARS[id].win`, state `victory`). Grabs/pummels/throws on players: the grabber streams `gt`/`gp` (who it holds, where), the held player sits in state `grabbed` at that spot; release/escape messages end it. Counters: a move with `counter: [first, last]` + `onCounter` (the Baron's Riposte) turns an incoming hit into the counter. Not done: rollback netcode, grab mashing. PeerJS loads from jsDelivr and signals via the public 0.peerjs.com broker.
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
   - Tested with two tabs, Baron vs Baron and Spark, 100 ms of added lag on one side: 5 300 frames, hits both ways, ~120 rollbacks up to 6 frames deep, no desync; leaving mid-match ends it with a win and returns to the lobby. Not tested: K.O.s/stocks online, the 8-minute time-out, 3-4 players, two real machines.
   - Phase 4 left: remove the puppet code (puppet.js keeps only COLORS/targets/touches/lockTarget), the `remote` branches in hitboxes/grabs/projectiles/takeHit, and `net.js` send hooks no longer used; maybe hit trades (fighters tick one after another, so the first fighter's hit wins).
16. Rollback netcode, phase 4 of 4 (2026-11-29): cleanup and trades. Done:
   - `src/net/puppet.js` is gone. What was still used moved to `src/fighter/targets.js` (`COLORS`, `targets()`, `touches()`, `lockTarget()`). Removed: puppets and pose streaming, `activeShots`, `G.allBones`, the `remote` branches and network sends in hitboxes/grabs/projectiles/takeHit, the `grabbed` puppet path in the state machine, `NET.tick`/`NET.ko`. Online code now only does rooms, the lobby, match flow and the rollback session.
   - Trades: hits on other fighters (hitboxes, throws, shots) go into a queue (`queueHit` in takeHit.js) and `simTick` applies them with `flushHits()` after every fighter has ticked, so attacks that connect on the same frame both land regardless of slot order. The attacker's hitstop and the hit-once-per-group bookkeeping still happen immediately; the combo counter updates when the hit is applied. The dummy and pummels still apply at once.
   - Tested: Baron vs Baron jabbing on the same frame in training, both end up in hitstun at 4%; `determinismTest()` still passes. Not re-tested online after this cleanup (the online plumbing itself didn't change; the shared sim code did).
