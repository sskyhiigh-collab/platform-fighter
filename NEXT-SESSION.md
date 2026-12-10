# Next session: Star Fox Assault content (maps, weapons, Arwings)

Read `CLAUDE.md` and `HANDOFF.md` first. Done 2026-12-10 (not committed): **achievements and achievement skins**
(HANDOFF "Achievements and achievement skins"). Still to check: an online match between two real machines.

Started 2026-12-10: the Star Fox Assault import (HANDOFF "Star Fox Assault import"). The format decoding works and
Corneria City (mission 7, `fpc/s_07_01.fpc`) exports with textures, but:
1. **Corneria City:** decode the prop packs and their placements (fpc entries 30-38) so the buildings appear; decode
   the collision (`CHDp`, entries 0-29) or build collision from the meshes; find the VS map's bounds and spawns
   (`fpc/vs_city.fpc`, `_vs_A*.bin`) and the unit scale; then load it in the arena like the Melee maps (`map.js`,
   `melee-maps.js`).
2. **Weapon pickups** (Blaster, Sniper Rifle, Homing Launcher, Gatling Gun, Machine Gun) on Red Mesa's pickup system
   (`world.js`), with SFA's models and numbers.
3. **Arwings** as flyable vehicles (flight controls, camera, collision, entering / exiting, damage, weapons).

# Next session: Melee's own menus and HUD, and a Firefox font check

Read `CLAUDE.md` and `HANDOFF.md` first. Everything done in the 2026-12-04 arena rounds (A to D and after) is listed at the end of HANDOFF.md. Nothing from these rounds is committed: commit only when the user asks.

## Resume here first (2026-12-10, later): SFA weapon-hold animations (the user's request)
Nearly every fighter holds the pickups wrong: world.js `renderPick` puts the gun at the right fist's position but sets
its rotation from facing + aim pitch only (not the hand's), and the upper body plays the fighter's own secondary hold.
The user wants the holds taken from Star Fox Assault's pilots' animations, retargeted: Fox -> Fox, Link, Marth; Falco ->
Falco; Wolf -> Ganondorf, Samus, Falcon; Peppy -> Mario, Luigi; Slippy -> Pikachu, Jigglypuff, DK; Krystal -> Sheik.
- Done: the motion format (HANDOFF "Star Fox Assault import", Motions bullet; `tools/sfa-rip/mot.py`).
- Found: the pilot models (`nud_pack_24`-`28`, `62`-`66`; HANDOFF "Pilot models"). Not found: the joint tree and
  how mesh parts attach to joints.
- Next: (1) find the joint hierarchy (search the `m*.rel` modules / main.dol for parent tables of 25 / 29 entries, or
  fit parents so the base pose lands joints inside the model's parts); draw it as a stick figure to check parents,
  Euler order and unit; (2) name the packs and find
  the hold / aim / fire motions per weapon class; (3) retarget onto each Melee rig as pose clips (`makePoseClip`, as
  Falcon's hold) with arm IK keeping the hands on the gun; (4) make `renderPick` follow the hand bone with a per-gun
  offset. The Arwing work below waits until this is done.

## Resume here (2026-12-10, SFA import session): state and next steps

Nothing below is committed. Scratch to delete before any commit: `tools/sfa-rip/out/`, `work folder (temp files)/sfa-rip-out/`.

**Done this session, untested by the user unless noted:**
- **Corneria City** (`src/arena/corneria.js`, `models/arena/sfa-corneria-city.glb`):
  - Per-layer textures; reflection layers drawn as matcaps; `01000f08` layers additive (neon rings, glows).
  - `brighten`.
  - **UV-scroll animation (new, NOT checked in game):** material entry +0x10 / +0x14 = a count and an offset (from the NUDC start) to a 0x18-byte record `u32 kind, f32 u, f32 v, ...`. Kind 1 is a UV scroll in texture repeats per second (my reading; the signs use 0.95). nudc.py reads it as `layer['scroll']`, and sfa2glb.py writes it to `extras.scroll` (43 materials). corneria.js clones the texture for each (texture, speed) pair, and `CORNERIA.frame(t)` moves its offset.
  - To check:
    - That signs and chevrons scroll in the right direction and at a sane speed. If they're wrong, flip the sign or try per-frame units.
    - Other kinds (0, and n = 0x0a on env layers) are ignored.
    - Rotating or moving objects weren't found in nud_pack_01. `mot_pack_01_*.mot` are character motions, not stage.
- **SFA weapon pickups on Corneria:** see the HANDOFF "Weapon pickups (Corneria)" bullet. Tested in training: pickup, fire rates, ammo and homing lock all work.
- **Test Range** (`src/arena/testrange.js`, id `testrange`, offset (0,0,-1800), in the test-map row via map.js `TEST_MAPS`):
  - Every weapon and rune, both respawning after 1 s.
  - A garage with 2 of each vehicle. A bay refills 3 s after its vehicle is destroyed (`ARENA.vehRespawn`), and abandoned vehicles are never sent home (`ARENA.vehStay`; world.js).
  - Three ramps, steps up to an 8 m platform, and a wall-run lane.
  - Checked in game: everything spawns, and the cap and respawns work.
- **Camera modes, Test Range only** (`src/arena/freecam.js`, called from main.js after the arena camera): **N** cycles 1 orbit, 2 free-cam (WASD, Space and C to rise and fall, Shift for speed), 0 back to playing. H stays the hitboxes key. **Not tested.**
- **Pose viewer** (`index.html?viewer`): now opens on the Test Range, and the Weapon dropdown lists every pickup ("Pickup: ...", sets `FT.pick`). world.js `renderPick` also runs when `S.view` is set. My renders of the held gun looked empty (a Luigi Machine Gun debug box didn't draw either; unresolved). **The user is checking this themselves.**
- arena.js: `arenaReady` and `arenaWinSpot` now check `ARENA.id === 'mesa'` instead of `ARENA.world`.

**Still to do (original task):**
- **Arwings as flyable vehicles.** Parts are in `s_07_01.fpc@40` (textures @39) and nud_pack_30; shot data in `_aw_shot.bin` (same record format as `_vs_shot.bin`); Corneria's vehicle spots are `CORNERIA_VEHICLES`.
- Corneria: decode the cloud and overlay blend (`01000008` lone layers are hidden), add a map boundary and a preview image.
- SFA sounds (CHDp banks) are undecoded.

## Lobbies: 8-player cap, post-match vote, chat (2026-12-05): done
See HANDOFF "Lobby cap, post-match vote, text chat". Next: the user will add a Teams game mode (`GAMEMODES` in online.js with `teams: true`; random teams already go out in `NET.teams` each round). Check a real match ending into the vote, on two computers.

## Matchmaking queue (2026-12-05): first version done
"Find match" with no server of its own (see HANDOFF "Matchmaking queue"). Checked in two tabs through serve.py's relay. Still to do:
- Test it between two computers on the public PeerJS broker.
- Possible next step: a small matchmaking server (for example a Cloudflare Worker) for a live player count and region matching. The user chose the no-server version first.

## 1. Font: done

Melee's font (`css/fonts/melee.ttf`) works in Firefox and Edge. The heavy look was the user's old server returning 404 for the old `/fonts/` path, so the browser fell back to Arial Black. Rebuild it with `py mfont.py` from `tools/melee-rip`.

## 2. The user's request: menus and HUD from Melee's own assets

**Main menu: on hold (2026-12-05).** The user paused it; its leftovers are in the Backlog at the end. The HUD part below is still open.

The user wants the main menu and the in-game HUD to look like Melee's, built from its files rather than recreated by hand. They were asked to choose between:
- **(a)** ripping the real 3D menu and HUD models (HSD joints, textures, material and joint animations) and drawing them with three.js under the HTML buttons;
- **(b)** pulling out only the textures and colours and rebuilding the current CSS menus with them.

**Answered 2026-12-04: hybrid.** The main menu uses (a), its backdrop and button plates in 3D. The HUD uses (b), IfAll textures in the CSS HUD.
- ✅ **Main menu 3D layer (done 2026-12-04):** `src/menu3d.js` draws `models/menu/melee-menu.glb` (ripped with `py mstagebg.py MnMaAll.usd ../../models/menu/melee-menu.glb MenMainBack MenMainPanel MenMainConTop MenMainCursor`; mstagebg.py now takes a .usd/.dat with StaticModelDesc names and writes the ScMenMain camera into the scene's extras) on `#mmBg`, behind the HTML menu, with mnmain.c's frame ranges and hover logic. Every visible `.mm-modes > button` gets a MenMainCursor plate under it. With `body.mm3d` the CSS grids and the mode panel's frame are off. Checked in the browser on the mode list and map list.
  - Colours (2026-12-04, after the user's comparison with real Melee): mstagebg.py now exports each texture's own TEV stage (`extras.tev`: lerp(tev0, konst, texture), the gold plates and blue frames), its konst/tev0/tev1 colour tracks, and texture image swaps (`timg`: the plate's filled hover image, labels, animated backdrop textures). melee-bg.js draws them (a TEV shader through `onBeforeCompile`, image swaps in `apply`, fog with `s.fog`), and the menu uses Melee's fog (ScMenMain_fog: linear 60-250, #000019). Older stage rips carry none of these extras, so they draw as before.
  - Panel joints 43 (frame) and 77 (description bar) are removed: Melee builds them with shape animations (`MenMainPanel_Top_shapeanim_joint`, not ripped yet), and without those they were grey slabs. The HTML panel's blue frame stands in for them. To restore them: rip HSD shape anims, plus ScMenMain_scene_lights for the lit materials.
  - Also 2026-12-04: panel joint 60 (a dark box beside the fighter) is removed too. A plate stays lit on the last button the pointer touched (`lastHov`, as Melee's cursor stays put). **Platform and 2D are phased out**: the Other button and the lobby's mode row are gone (the code and the `#mmOther` markup stay; a saved Platform/2D choice falls back to Arena; rooms default to Arena). Fixed: leaving a room showed the training dummy on the menu (`leave()` in online.js).
  - Stage select (2026-12-04): the map step is an icon grid (`.mm-stages`, menu.js `showMaps`) of the map previews cropped square (`object-fit: cover`, not Melee's own stage icons). Melee's stages are in the top row and the test maps (Foundry, Red Mesa: `TEST_MAPS`) are in a row below.
  - Left: the plates' connector beam (cursor parts 5/6, the line to panel joint 41) and the label textures (hidden; the HTML text sits on the plate). Training / Create room / Back / Join are still CSS pills. Melee's description bar (bottom left of the panel) is empty, and our `#mmBar` is still the CSS box.
- ✅ **HUD from IfAll.usd textures (b), started 2026-12-04:** `tools/melee-rip/mhud.py` exports to `textures/hud/` the damage digits with `%` and stamina's `HP` mark (DmgNum), the timer digits and colon (ScInfTim), and the "Time!" / "Game!" calls (ScInfCnt models 0 and 5). `src/hud-glyphs.js` draws text as those glyphs: each `<i>` is masked to its texture, and the texture is multiplied over `--tint`. In the CSS, a url() inside a custom property resolves against the stylesheet, so the URLs are absolute.
  - The arena plate's health is Melee's stamina display: digits plus HP, tinted by ifStatus's stamina colour (white at 100 HP or more, fading to #500000 at 0, outlines black). The series emblem sits behind it in the player's colour.
  - The online timer uses Melee's timer digits. Its low-time red tint (30 s) is ours, not Melee's.
  - The online banner shows Melee's "Game!" and "Time!" images; other banners stay text.
  - Countdown (src/countdown.js): Melee's Ready scene (ScInfCnt model 3: "Ready" over a counter, a big seconds digit and two small ones, 2.99 to 0.00), then "Go!" (model 4). Melee runs the count in 85 frames; ours shows the real time left of the 3-second countdown. `in game text.png` is no longer used.
  - The plate's badge is the player colour at 55%, matching the emblem. The HP sits lower and further right to leave room for the emblem.
  - Not used yet: Sudden Death, the score pop-ups (+1/-1/SCORE, ScInfStc), the P1-P4/CP tags (ScInfPnm), the stock icons (Stc_scemdls; textures/stock-* already exist).

What's known:
- `MnMaAll.usd` is the main menu as HSD scenes: `MenMain*_Top_joint`, with `_animjoint`, `_matanim_joint` and `_shapeanim_joint` for each part (the backdrop `MenMainBack`, base panels `MenMainBase*`, buttons `MenMainCon*`, and so on).
- `IfAll.usd` is the HUD: `DmgNum` (damage digits), `ScInf*` (score and info), `Stc_*` (stocks), and `Eblm_matanim_joint` (the series emblems, already ripped by `memblem.py`).
- The decomp (`C:/Users/shaya/Documents/apollo/melee-wii`) has the menu code (`mnmain*.c`) that drives these scenes. It shows which joint and frame is which button state.
- The rip tools read HSD archives through `hsd.Archive` (in `C:/Users/shaya/Documents/little mac wip/tools`; see `memblem.py` for imports). `mrip_tex.decode_tex` decodes textures, and `mrip.py` / `mstage.py` export models to .glb.
- The menu is HTML: `index.html` `#overlay.mm`, `src/menu.js`, CSS under "Main menu" in `css/game.css`. `fitMenu()` scales it with CSS `zoom`.

## 2b. Stage redesigns (done 2026-12-04; ✅ Dreamland 64 marked complete for now by the user, 2026-12-05)
- Yoshi's Story: its backdrop mirrored front to back (part() `mirror: 'z'`, clipped at the middle) and drawn unlit.
- Dreamland, reworked after the user played it (the Green Greens dressing strayed too far): back in Dreamland's own
  textures (grass `StgKirbywgrassfloor1` tinted 0xbcd8b4; GrdOldpupupu Wwall3 island rims (a fitted grass-and-earth
  band, `lamRep`; Whispy's 1.5 m ring has its own fit, `T.ring`), Wwall2n undersides and the ring under each ledge (`T.ledge`, the slab's bottom: it had taken the rim's
  band, in stripes), Wwall2 fort walls, Wwood3 wood, Wwood2 cover boxes, Scaffold4). Plants (unlit `plant()` crosses,
  UVs turned over since glTF textures load with flipY off): Green Greens' grass tufts and bushes (GrdGreensGrassA/B,
  WGrassA/B: the one use of `moreTex: ['green-greens']`) with Dreamland's flowers (Building5) and flower bushes (Wgrass4:
  half a bush, mirrored across its trunk edge: `rep [2, 1]` + `mirror`), over every island. No Green Greens backdrop,
  rainbow or star/bomb blocks.
  - Dreamland's tree and fence, taken off the stage's grove (GObj 5) and used one by one (`dlTree` / `dlFence` part
    specs; the tree is j3-5, j7-11, j13-19, the fence j1's flat mesh). They are half-hulls seen from +z, so each is
    turned to face the middle: a tree at the back of each team base and on each flank island, fences on the lane and
    flank islands' outer edges and behind the bases.
  - The map's seeded random (`rng`, Park-Miller) replaced an LCG run on fractions that settled at ~0.22: every plant had
    taken the same texture and angle, and the cloud bed and sky islands had bunched up.
  - Sky (`kirbySky`, original): a shader dome round the camera (blue overhead, pale horizon, soft fbm clouds, a cloud sea
    below the horizon); 24 star-shaped islands in the platforms' Dreamland textures (grass top, Wwall3 band, Wwall2n
    underside), spread evenly (one per slice of the circle; distances from a golden-ratio sequence), 350-2150 m out, up
    to 250 m below the map and never far above it (above-map heights x0.25). Most 15-90 m across, every fourth huge
    (90-230 m). All hazed toward the sky's blue with distance (`haze`: colour and emissive, 0.25 at the nearest to 0.85;
    the scene fog would hide them whole). Dreamland's trees on many (part()'s `to`, facing the middle). Each bobs (3 m near to ~25 m far, 0.35-0.65 rad/s)
    and, without a lake, sways a little.
    Up to six have a lake (`water()`): Dreamland's pond, a blue surface under its Wpond2 ripples, with a river out to
    the star point facing the map and a waterfall from it on down past the clouds, out of sight (paling a little).
    Unlit, three shared materials plus a hazed surface per lake; the frame step scrolls two texture offsets. Dreamland's camFar is 3200.
    The cloud bed lies under the map.
  - King Dedede and Meta Knight (the mod's PlDe / PlMk; PlDd is Diddy Kong) fly round far off in their multi-jump (`flap`),
    bobbing (x0.7 / x0.8): `models/arena/melee-dedede.glb` / `melee-metaknight.glb`, ripped by
    `MC=De py tools/melee-rip/mrip_deco.py models/arena/melee-dedede.glb dedede` (MC=Mk ... metaknight): mrip's model plus
    clips jump / flap / fall in one file. mspec.json: `dedede.hide` (his second body set, puffed belly and low-poly parts,
    which the ftData lookup misses in these mod files), `metaknight.hide` [20] (a second cape) and `two_sided: true` (one
    eye was missing). Render-time only.
  - mrip.py now keeps each texture's repeat (TObj repeat / scale on the UVs) and wrap modes (a sampler per texture), as
    mstage.py does: Dedede's belly stripe tiles 16 times, mirrored, and smeared red when clamped. Fighters ripped before
    this keep their old files until re-ripped.
  - `previews/maps/dreamland.jpg` retaken for the new look (from the -x side, 42 m up; fighter hidden). The page can't
    write files, so the still was posted to a one-shot local receiver (port 8799) that saved it.
- Whispy blows a little less often (idle counter 1000-2200 frames, Melee's 800-1800) and now plays Dreamland 64's own
  blowing sound when he starts to blow (groldpupupu.c: 0x72BF0 / 0x72BF1 by direction, from pupupu.ssm; ripped to
  `sounds/arena/dreamland/470000.wav` / `470001.wav` by `tools/melee-rip/mstagesnd.py`; `wBlow0` / `wBlow1` in audio.js).
  It plays from whispyFrame (drawn, not simulated), so rollback re-runs don't repeat it.
- Whispy Woods (src/arena/whispy.js): Green Greens' 3D Whispy (models/arena/melee-whispy.glb) on the middle ring, run by
  grgreens.c's logic and GrGr.dat's parameters. Its state is simulation state: ticked in arenaTick, rolled from srnd,
  saved and hashed in rollback. The wind carries fighters along z on the busier side (0.24 Melee units a frame).
  The apple event plays his motion but drops no apples (the arena has no items). Not added yet: his sounds (0x68FB0-8)
  and the camera quake while he blows.
- tools/melee-rip/mstagebg.py now exports envelope skinning (JOINTS/WEIGHTS and a skin, as mrip.py does). Whispy's
  trunk needs it. melee-bg.js turns on `skinning` for skinned meshes (r128).
- menu.js hide() no longer puts back the menu's saved background over a map's sky.

## 2c. Stage tweaks (2026-12-05; ✅ Final Destination and Yoshi's Story marked complete for now by the user)
- **Battlefield retextured again (2026-12-05, after the user's review):** every texture now follows Melee's own mapping, measured from the rip's UVs and samplers (most are mirrored or clamped, not repeated): Yuka once across each top's depth (clamped) under the dark layer; Ground's rim with u and v both along the edge (gold and black dashes); Wall0/1/2 and Bit mirrored at Melee's density; Wall4/Wall5 one copy per slab (clamped), or mirrored every 4.5 m on big faces; Wall7, Core0 and Core1 once. 0.15 m per Melee unit. melee-maps.js: a material can map its own UVs in the mesh's local space (`userData.uvf`, used by `worldUV`) and set Melee's wrap (`userData.wrap`: 'mirror' or 'clamp').
- **Yoshi's Story widened (2026-12-05):** the board is 28 m deep (`YS_D` 14). The back and front hills (k 0.15) sit on its edges on shelves of the board (top -0.6, collidable, shallow so Randall passes under them along the long sides). Randall's track is 3.5 m out from the board.
- Battlefield: dressed in the layers of Melee's stage (g6_j12): the top is GrdBattleYuka under Melee's 75% dark grey layer (a dark tint plus emissive), gold Ground lip, Wall0 circuit band, Wall5 grime, orange strips, Wall4/Wall5 stone slabs on the flanks, Bit studs under the platforms, Wall1/Wall7 bands, Core0/Core1 core. Lit a little lower (sunI 0.85, hemiI 0.72). `band(tex, h, top, aspect)` in melee-maps.js fits a texture once to a face (loadTextures now takes `userData.off`).
- Final Destination: the centre step and the four cover walls are gone; the side ledges (packs) stay; the hill is at the middle.
- Yoshi's Story: Melee's felt top (PE / PK / PB), PC rim over PA sides, a quilted body (PGrdA) on a cardboard foot, FabGrsA bush hedges round the rim (`hedge`), red StandA platforms, Melee's back hill with paper trees, sign and elephant (g3_j3/j6/j7) as floating hills behind and in front, and the far tree islands (g3_j16/j18).
- Randall (`src/arena/randall.js`): an original 3D cloud (puffs plus `textures/randallface.png` multiplied over the front) on a loop **round** the board (the user asked for around, not through as in Melee): a rounded rectangle 3.5 m out, his top just under the board's at the ends and 6 m lower along the sides, 2000 frames a lap (Melee's 1200, slowed at the user's request), drawn 1.6x with a 3.8 m square platform. A moving soft platform (`plat.mv`, skipped by nav.js), sim state `R.f` ticked in arenaTick, saved and hashed in rollback, carries riders sideways. Yellow dotted line of the whole track. Not added: Melee's puff effect every 10-30 frames, the face's blink frames. Not played in a match or checked online.

## 3. Small leftovers from this session

- ✅ The pause-menu CPU picker (`src/arena/cpupick.js`) works (confirmed by the user, 2026-12-05).
- Dominations are only tested against a CPU in Training, not online. The feed line is shown through `seenDeaths`, so a rollback shows it once.

---

# Earlier list (still open from the session before)


Read `CLAUDE.md` and `HANDOFF.md` first; both still apply. The key rules:

- Keep usage low.
- Models stay separate `.glb` files in `models/`.
- three.js r128.
- Melee content stays accurate to Melee.
- Assets come from the user's files at `C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/`.
- The decomp is at `C:/Users/shaya/Documents/apollo/melee-wii`.
- Delete any `_test-debug.html` you make.
- Commit only when asked.

Tools and places:

- **Rip tools** are in `tools/melee-rip/`:
  - `mrip.py`: models and anims.
  - `mfd.py`: frame data.
  - `msnd.py` + `msnd_js.py`: sounds. Fighters that need the US voice set go in `US` in `msnd.py`.
  - `mitem.py`: items.
  - `mspec.json`: per-fighter rip settings.
- **Pose viewer:** `index.html?viewer`.
- **Fighter data:** `src/characters/<id>.js`, `<id>-attrs.js` and `<id>-frames.js`, registered in `index.js`.
- **Secondary weapons:** the table above `src/arena/arena.js:59`, plus the holds in `src/arena/holds.js`.
- **Gun pose workflow:** in HANDOFF under "Gun holds": `tools/gun-poses/` `recv.py` → `capture.js` → `blend_hold.py` → the user poses in Blender → `read_hold.py` → `gen_holds.py`.

Work in this order, and check each item in the viewer or a match before moving on. Marks: ✅ complete, 🟡 partly done (what's left is noted).

## 1. Samus

- ✅ **Double jump does nothing.** Done 2026-12-04: her movement had no `djumpH` (NaN velocity); now PlSs.dat's air-jump multiplier.
- 🟡 **Specials have no visual effects.** Partly done 2026-12-04: Melee's Charge Shot / Missile / Bomb models, the charge ball on her cannon, and the Screw Attack and muzzle-flash model effects (see HANDOFF "Samus"). **Left:** Melee's particle effects (charge sparks, missile trails and smoke, bomb blast) need a port of Melee's particle system; they are still the procedural ones.
- ✅ **Down special (bomb) doesn't load the morph ball model.** Done 2026-12-04: DObjs 19 / 39 ripped (mspec `show`), switched by her scripts' Change Model State frames (`SAMUS_PARTS`, `setPartState` in rig.js). Checked in the viewer.
- 🟡 **Tether grab doesn't work, and the grapple beam never comes out.** Grab and dash grab done 2026-12-04: a glowing beam on Link's hook system with Melee's numbers (30 links × 1 unit, out at 2.6 a frame); catches the dummy at 2.6 m and 4.2 m. **Left:** the air grapple (zair / ledge tether: the engine has no tether aerial), Melee's rope sway (itsamusgrapple.c is a 30-link physics chain; ours is straight), and the beam's look wasn't checked on screen.
- ✅ **The visor renders solid plastic gray.** Done 2026-12-04: its only texture is reflection-mapped; mrip now exports such parts as matcaps (`extras.matcap`) and rig.js draws them with a skinned `MeshMatcapMaterial`. Green in the viewer.
- ✅ **Pose for her secondary weapon.** Done 2026-12-05, at the user's request: her arena cannon pose is the first frame of her `nspecial_shoot` clip (Charge Shot's fire), played on the upper body (`aimPose` in arena.js). The Blender pose (`samus_gun_hold.blend`) is no longer needed.

## 2. Marth

- 🟡 **Revolver hold / fire.** Mostly done 2026-12-04 (left: the user's pose):
  - ✅ Held guns had no fire or reload motion at all. Now every hand-held gun (Marth, Falcon, DK) kicks up on each shot (`G.kick`, Marth's revolver 0.28 rad, easing back over 8 frames) and dips during the reload (`heldKick` in arena.js). Checked numerically: his hand rises 11 cm on the shot and dips 22 cm mid-reload.
  - 🟡 His hold is still the procedural two-hand IK (cramped at the chest). A fresh `.blend` on the current rig is ready: `work folder (temp files)/gun poses/marth_gun_hold.blend` (the unposed 12-03 one is kept as `marth_gun_hold_2026-12-03.blend`). **Waiting on the user's pose**, then `read_hold.py -- models/marth.glb joint_73 <out.json> <gun.glb>`, `gen_holds.py <dir> marth:joint_73`, and `posed: true` in `GUNS.marth.hold`.
  - ✅ **The main problem: his legs faced the wrong way in the idle** (Melee's side-on 2D Wait). Fixed 2026-12-04: `idle_front` (mspec `marth.idle_front: [90, 4]`, HipN's turn zeroed, as Jigglypuff's), which Arena plays for his idle. Checked in the viewer, front and side: legs and feet face ahead with the gun.

## 3. Fox

- ✅ **Secondary:** done 2026-12-04 (projectile kind 6, red and thick). Was: change it from hitscan back to a projectile. Make it a fast, bigger red laser (not the current thin blue one).
- ✅ **Sound:** done 2026-12-04 (`tsnd` click, then `snd` when the bolt leaves). Was: every shot plays a two-part sound. The "gun fire" click plays on the trigger, then the "laser fire" sound plays when the laser actually comes out.
- 🟡 **Gun model:** Melee's blaster is ripped (`models/fox-blaster.glb`, on joint_67 as Melee holds it). **Left: the user's pose** in `work folder (temp files)/gun poses/fox_gun_hold.blend`. Was: his gun isn't the Melee blaster right now. Rip his Melee blaster model, then do a Blender pose export of his gun hold.

## 4. Character select

- ✅ Done 2026-12-04: an icon grid from MnSlChr.usd, in Melee's order. Was: replace the list-style fighter selector on the menu (`index.html` `mm-*` markup, `src/menu.js`, `css/game.css`) with an icon grid like Melee's character select.
- The CSS icons come from `MnSlChr.dat` / `.usd` in the Melee files (stock icons already come from `IfAll.usd`; see HANDOFF).
- Only fighters in the game get slots.

## 5. New fighters: Falco, Sheik, Pikachu

- ✅ Done 2026-12-04: all three are in, with their models, costumes, anims, frame data, attrs, sounds, stock icons, announcer clips and specials (see HANDOFF). Approximations are listed there. Was: import them like the others (rip model, anims, frame data, attrs and sounds; add to `src/characters/`).
- **Falco** can borrow logic adapted for Fox (shine, laser, firebird/phantasm), but uses his own attributes and frame data. His laser works as in Melee: stronger and slower than Fox's.

## 6. Secondary weapons

✅ Done 2026-12-04: the procedural themed models and the GUNS entries in arena.js. Not checked on screen in a match. They should not be plain realistic guns: each one's design is themed on its fighter.

| Fighter | Secondary weapon |
|---|---|
| Falco | A deagle-style hand cannon |
| Sheik | A handheld SMG themed on her needles |
| Pikachu | A handheld SMG themed on his lightning |
| Jigglypuff | Change to a two-shot double-barrel shotgun |

## 7. Specials from the decomp (started 2026-12-04; see HANDOFF "Script events")
- [x] Script events imported for all fighters (`mevents.py`) and played by `events.js`.
- [x] The Reflector effect (EfFxData), the red laser for Fox and Falco, and Samus coming out of the morph ball.
- [x] Ported: Sheik's Vanish and Pikachu's Quick Attack. Quick Attack's stretch visual is still to do.
- [x] Jigglypuff's specials are already imported from the decomp (confirmed by the user, 2026-12-05).
- [ ] Port every other special still written by hand.
- [ ] Melee's particle system, to draw the scripts' `gfx` events; also colour animations, auras and sword trails.

---

# Backlog (on hold; pick up only when the user asks)

- **Main menu from Melee's assets** (paused 2026-12-05; see section 2): the plates' connector beam and label textures;
  Training / Create room / Back / Join still CSS pills; Melee's description bar (our `#mmBar` is still the CSS box);
  panel joints 43 / 77 (need HSD shape anims ripped, plus ScMenMain_scene_lights).
- **Stage extras** (the stages are complete for now): Whispy's Green Greens sounds (0x68FB0-8) and the camera quake
  while he blows; Final Destination's phase-9 particle generator (0x7531) and camera quake; Randall's puff effect
  (every 10-30 frames, grStory_801E366C) and his face's blink frames.

## Menu: Fighter Display Box (done)
- `#fbox` (index.html, css `.fbox`): the 3D preview's box, placed by `frameBox()` in menu.js between `#mmBar` and the
  Fighter panel. The camera's zoom and view offset fit the fighter into it. It shows HP (Melee digit glyphs), speed in m/s
  and the secondary's name (`fighterStats()` in arena.js).
- The Secondary button sets `S.wpnPreview`: the fighter idles holding the weapon, through the arena's `arenaHoldGun` and
  `arenaRenderWeapon` (fighter.js) and the aim lean (clips.js). Melee calls `hideWeapon()` and goes back to the victory pose.
  The button is disabled for fighters with no secondary. The box is hidden under 760 px.
- In the weapon preview the arena's upper-body aim overlay (`arenaSel`, `legPose` in clips.js) runs as well, so every fighter
  takes its aim pose, not only the IK-posed guns (Falcon, DK). The preview turns slowly (`spin` in menu.js, 0.008 rad a
  tick). Dragging in the box (`.fbox.spin` takes the pointer) turns it by hand; it resumes turning 90 ticks after release.

- **Marth (2026-12-05):** re-ripped `models/marth.glb` and the six costume files with mrip's TObj repeat/wrap fix, which removed the mouth texture smeared across his face. Fighters ripped before that fix may have the same smears until they are re-ripped. Holding the gun had also left his melee clips playing on twisted shoulders: joint_27 and joint_69 have no keys in any clip, so nothing reset them. `heldReset()` in `src/arena/arena.js` now adds the bones a hold turns to the clip player's reset list.

## On hold (2026-12-05): Mario / Ganondorf / Ness / Peach work

The user put the four new fighters on hold. Pick up only when asked.

### Specials for Ganondorf / Ness / Peach, and secondary weapons

The user asked: port all specials for Ganondorf, Ness and Peach (Melee-accurate, decomp at `melee-wii/src/melee/ft/kinds/` and `it/kinds/`), and give Mario, Ganondorf, Ness and Peach arena secondary weapons (**Mario: a weapon similar to Luigi's**; the other three are your pick, the user will revise them). Nothing committed.

**Done this round**
- Peach's fsmash props: fixed. Melee's model sets (FtPartsDesc) are now handled generally: `setPartGroups` in rig.js (defaults applied at model load, so menus too; script `model g s` events set `FT.evM<g>` in events.js; `revert` restores defaults). `PEACH_PARTS` in peach.js (set 3 = club / racket / pan, hidden; `lo` = low-poly copies the rip had exported and left visible: that was the real bug). fsmash picks club / pan / racket at random, never the same twice (`pick`, `FT.peS4`), as ftpeachattacks4.c. Checked: visible meshes match Melee's spawn state.
- Ganondorf's sword (model set 1) hidden the same way (`GANONDORF_PARTS`).
- The rip now drops every model set's low-poly copies (`vis.py lo_all`, used by mrip.py HIDE). Existing GLBs weren't re-ripped (the JS hides those meshes).
- **Ganondorf's four specials ported** (ganondorf.js, from ftCaptain's C: Melee runs his specials through Captain's code with PlGn.dat attrs, listed in `GN`): Warlock Punch air lunge (flag 0/1 phases), Gerudo Dragon (detect boxes, strike, edge stop before flag 2, air gravity 0.05 to 3.18, helpless lags 20 / 40), Dark Dive (root motion + drift, grab, catch, throw released frame 1, fall at 0.33), Wizard's Foot (x0.7 on hit, end versions, air landing). **Not tested in play yet**: check each in training (`node --check` passes).
- Engine: Melee "detect" hitboxes (element `empty`) now go to the move's `onDetect(T)` instead of dealing 0-damage hits (framedata.js / hitboxes.js; Falcon's Raptor Boost has them too, unaffected since his port has no onDetect). physics.js: `move.edgeStop()` stops a grounded move at the ledge.

**Next: Ness** (ness.js still has motion-only specials). Findings so far:
- PlNs.dat special attrs (ftNessAttributes, decomp ftNess/types.h): PK Flash loop 30 / 25, gravity delay 10, min charge 30, fall accel 0.017 to 0.6, landing lag 30. PK Fire air angle -0.6632 rad speed 2.5, ground -0.0628 rad speed 2.0, spawn x 3.2 y 1.1, landing lag 30. PK Thunder loops 30 / 24, gravity delay 30, fall 0.017; PKT2 momentum 3.6, 28, decel 0.072, knockdown angle 65, wallhug 60, 0.6, landing lag 24. PSI Magnet release lag 30, gravity after 4 frames, momentum 2.0, fall 0.0267, heal x2.0 (absorb box at 0xA0 6.5 / 0xA8 8.5). Yo-yo charge 60 frames, damage x350%, rehit 30. Bat reflect at 0xB8 (size 6.5).
- Articles (`MC=Ns py art.py <k>`): 0 PK Fire shot (life 20; on hit/clank spawns the pillar at y+3; 2% a80 bkb40 kbg50 fire), 1 pillar (life 100: 3% a90, then 2% a93 every 9 frames), 2 PK Flash (itFlashAttributes: life 120, charge to 100, scale 0.3 to 1.7, launch angle 3 deg at 1.2 up, stick steer 0.01 to max 2, gravity 0.02 to 2, explodes 20 frames after release or on touching floor / wall), 8 PK Flash explosion (damage 1 + 0.35 x charge, a70 bkb20 kbg70, size 2150/255 x scale), 3 PK Thunder ball (life 120, speed 2, spawn angle 90, stick threshold 0.5, turns up to 6 deg a frame toward the stick, 8% a110 bkb70 electric; hitting Ness starts PKT2 along the ball's direction), 4-7 its trail (1% each).
- Ness FD: sspecial's script `throw` at frame 20 spawns PK Fire; uspecial / uspecial_air are PKT2 (25% then 20% electric, intangible 1-10); usmash / dsmash have `usmash_charge_loop` / `dsmash_charge_loop` for the yo-yo hold.
- Item C to port: it/kinds/itnesspkfire.c, itnesspkfirepillar.c, itnesspkflash.c, itnesspkflashexplode.c, itnesspkthunderball.c, itnesspkthundertrail.c; fighter side ftnessspecial*.c. New projectile kinds go in projectiles.js like Mario's Fireball (kind 11: `IT_HIT`, tick / render dispatch at `b.h === 11`).

**Then Peach**: decomp ftPeach (float ftpeachfloat*.c, Toad specialn.c + itpeachtoad / toadspore, Bomber specials.c + itpeachexplode, Parasol specialhi.c + itpeachparasol, turnips speciallw.c + itpeachturnip). Her model set 2 ([50, 51]) is toggled by `ftPe_Init_8011B93C` (probably the parasol); set 4 is a hand pair. Dump her attrs with `MC=Pe py art.py <k>` and her ftData+4.

**Then secondary weapons** (GUNS in src/arena/arena.js; see how Luigi's and Jigglypuff's are set up) and a check of all four in training / arena. Update HANDOFF.md's 2026-12-05 section when done.

### 2026-12-05: Jigglypuff rebalance, four new fighters, Rapier plan

Done (details at the end of HANDOFF.md): Jigglypuff air control, Rollout cancel and jump, shotgun buff, the two new gun sounds; Mario, Ganondorf, Ness and Peach ripped and selectable (Mario's specials ported). Still to do:
- **Ganondorf, Ness, Peach:** port their specials from the decomp (`melee-wii/src/melee/ft/kinds/ftGanon`, `ftNess`, `ftPeach`); what's left per fighter is listed in HANDOFF.md.
- **Mario:** Fireball and Cape models, Tornado slope rotation.
- **Rapier:** `RAPIER-PLAN.md` waits for the user's go-ahead. Step 1 is a spike (load, snapshot cost, two-tab determinism).
- Untested: the new fighters online.

## Controls: full rebinding, master + per fighter (done)
- `src/core/binds.js`: every arena action (movement, jump, attack, smash, grab, block, dodge, the four specials, forward /
  up / down air, weapons, reload, vehicle, scoreboard, Training keys, mute) has two slots. The master scheme applies to all
  fighters, and a fighter's own binds and aimed-aerials setting take priority over it. Saved in localStorage `controls`.
  The old `airCtrl` (aerial binds) carries over into the master scheme.
- input.js `arenaKey` / `liveHeld` / `captureInput` read the bound fighter's scheme. In the air a key bound to an aerial
  does only that aerial (frames carry `airF`/`airU`/`airD`). With aimed aerials off, Smash in the air is forward air.
- `src/controls-menu.js`: Options > "Controls…" (main and pause menus) opens the screen: a scheme picker (All fighters, or
  one fighter), two slots a row, ↺ back to master / default, and clear-all.
- Not rebindable: mouse wheel (weapon switch), mouse look, and the 2D / old 3D modes' keys. The in-game key help
  (#keysArena) still lists the default keys.
- Mario, Ganondorf, Peach and Ness are hidden on the CSS (`hidden` on their index.html buttons) until they're finished.

## Kill switch for hosted copies (done)
- `src/killswitch.js` + `status.json` (site root). Off localhost, the page fetches status.json past the cache on load,
  every 60 s and when the tab comes back into view. A 404 (site taken down) or `"online": false` stops the game in that
  tab: loop ends (`S.killed`, main.js), online room / match left (`netKill`, online.js), sound muted, message overlay.
  A failed fetch (no connection) is retried, not treated as off. Local play never checks.
- To switch a live deploy off without taking it down: set `"online": false` (and an optional `"message"`) and push.
- Pages for the repo was disabled (2026-12-05).
