# Next session: Melee's own menus and HUD, and a Firefox font check

Read `CLAUDE.md` and `HANDOFF.md` first. Everything done in the 2026-12-04 arena rounds (A to D and after) is listed at the end of HANDOFF.md. Nothing from these rounds is committed: commit only when the user asks.

## 1. Font: done

Melee's font (`css/fonts/melee.ttf`) works in Firefox and Edge. The heavy look was the user's old server returning 404 for the old `/fonts/` path, so the browser fell back to Arial Black. Rebuild it with `py mfont.py` from `tools/melee-rip`.

## 2. The user's request: menus and HUD from Melee's own assets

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

## 2b. Stage redesigns (done 2026-12-04)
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

## 3. Small leftovers from this session

- The pause-menu CPU picker (`src/arena/cpupick.js`) is untested online (it hides itself there).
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
- 🟡 **Pose export for her secondary weapon.** The .blend is built (2026-12-04): `work folder (temp files)/gun poses/samus_gun_hold.blend`. The `gun` empty sits on her right hand (joint_49) with a small green marker, since the arm cannon has no gun model. **Waiting on the user's pose**, then: `read_hold.py -- models/samus.glb joint_49 <out.json>` and `gen_holds.py <dir> samus:joint_49`.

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
- [ ] Port Jigglypuff's Rollout (ftpurinspecialn.c), then every other special still written by hand.
- [ ] Melee's particle system, to draw the scripts' `gfx` events; also colour animations, auras and sword trails.
