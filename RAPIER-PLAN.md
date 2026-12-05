# Physics: moving to Rapier (plan, 2026-12-05)

Nothing is rewritten yet. This is the proposal, for the user to approve before the big change.

## What's wrong now

- **One collision world, made of triangles.** `src/world/collision.js` keeps every map mesh as triangles in a grid. `groundAt(x, z, top, bottom)` asks "what's the highest floor triangle in this column?" (a triangle counts as floor when its normal's y is over 0.55, about 57°). Walls are found by `sphereVsWorld`, which pushes spheres out of triangles.
- **Vehicles** (`vehicleTick` in `src/arena/world.js`) are a hand-made car: the chassis's up vector is blended toward the floor normal under it, and the wheels are a few `groundAt` probes. Where two triangles meet at a crease, or where a small lip sits on a "flat" area, the probe and the body spheres disagree about what's floor and what's wall, so the car snags. Nothing models wheels rolling over an edge.
- **Rollout** sets its vertical speed to 0 and moves sideways (`nspecialRoll.tick` in `jigglypuff.js`). On a slope, the next position is inside the ground. The fighter's floor snap only reaches so far up, so she ends up under the slope's surface.

## What Rapier would do

[Rapier](https://rapier.rs) is a Rust physics engine compiled to WebAssembly, with JavaScript bindings.

| Part | Rapier's job | Stays custom |
|---|---|---|
| **Map colliders** | One static `trimesh` collider per map mesh (built from the same meshes `addMeshCollider` gets now), plus cuboids for boxes. | Soft platforms (`PLATS`): pass-through from below is fighter logic, not physics. |
| **Vehicles** | A dynamic rigid body per vehicle, driven by Rapier's `DynamicRayCastVehicleController` (raycast wheels with suspension, friction and steering). The stick/throttle code stays; it feeds the controller instead of setting velocity. | Seats, damage, guns, run-over hits, camera. |
| **Physics props** (drums, crates) | Dynamic bodies. The current `propsTick` / `kickProp` become impulses. | Explosions apply impulses through the same functions. |
| **Rollout and anything rolling** | Two options. (a) A kinematic character controller (`KinematicCharacterController`, with `enableSnapToGround` and a max slope angle) moves her along the floor, so she climbs slopes and follows them down. (b) Make her a dynamic ball during the roll only. (a) keeps Melee's own numbers in charge, so I'd pick (a). | Rollout's speeds, charge and turn all stay ported from `ftpurinspecialn.c`. |
| **Fighters** | Only collision queries: the same kinematic controller for "move by this much, slide along walls, snap to floor", and ray / shape casts in place of `groundAt` and `sphereVsWorld`. | All movement numbers: frame-counted states, gravity, fall speeds, drift, knockback, hitstun. Fighters never become rigid bodies, so they don't turn floaty. |
| **Hitboxes, hurtboxes, bullets** | Optional later: ray casts for hitscan guns against the map (`castRay`) instead of three.js raycasts. | Hitbox vs hurtbox stays the Melee bone-sphere code. |

## Loading it with no build step

Use `@dimforge/rapier3d-deterministic-compat`. The `-compat` builds embed the `.wasm` file in the JavaScript as base64, so they load as one ES module. Add it to the import map in `index.html` (jsDelivr, pinned version):

```html
"@dimforge/rapier3d-deterministic-compat": "https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-deterministic-compat@<pinned version>/rapier.es.js"
```

`await RAPIER.init()` runs once at boot, before the first map builds. The alternative is to vendor the file under `src/vendor/`, which works offline. three.js stays r128: Rapier doesn't depend on three.

## Rollback: the key risk

Rollback re-runs up to ~8 frames each time a remote input arrives. Every client has to reach exactly the same physics state from the same inputs.

- **Determinism.** Rapier's docs say the `-deterministic` builds are cross-platform deterministic in WASM. The plain builds are only deterministic on the same machine, so the plain package must not be used. Their condition is that the inputs into Rapier must also be deterministic. Our side already uses `srnd` and avoids `Math.random` in the simulation. We must also keep `Math.sin` / `Math.cos` results out of anything fed to Rapier (vehicle steering angles, impulse directions), because those can differ between browsers. That means small deterministic sin/cos tables or polynomials in the vehicle code.
- **Save and restore.** `world.takeSnapshot()` returns the whole world as bytes, and `RAPIER.World.restoreSnapshot(bytes)` rebuilds it. `rollback.js` already saves the game state each frame. The plan is to add the snapshot to that saved state.
  - **Cost** is the question. A Red Mesa world (a few vehicles, ~30 props, static trimeshes) has to be measured. If a snapshot every frame is too slow, the static colliders go in a second world that's never snapshotted, so only the dynamic world (vehicles and props) is saved. That world is small.
  - The snapshot doesn't keep handles between our objects and Rapier's bodies, so each vehicle and prop stores its body handle, and handles are stable across restore.
- **Hashing.** `hashWorld` adds a cheap hash of the dynamic bodies' positions and velocities. Rapier's docs also suggest an MD5 of the snapshot bytes for cross-machine checks; that's useful in a debug build.
- **Fixed step.** `world.timestep = 1/60` and one `world.step()` per simulation tick, inside `fighterTick`'s frame order (after every fighter has moved, before hit checks), never per render frame.

## Steps

1. **Spike, about one session.** Load Rapier through the import map. Build Red Mesa's trimeshes. Measure snapshot and restore cost, and check that two tabs hash the same after 2,000 steps with the same inputs. **Stop here if determinism or cost fails.**
2. **Collision queries.** `groundAt` / `sphereVsWorld` become wrappers over Rapier ray and shape casts. Fighters move through a kinematic character controller with floor snapping. Behaviour should stay the same (`determinismTest()`, the two-tab online test).
3. **Rollout on slopes**, using the controller from step 2.
4. **Vehicles** on `DynamicRayCastVehicleController`, then props as dynamic bodies.
5. **Remove** the old grid and `vehicleTick`'s floor-normal blending.

## A smaller fix that doesn't need Rapier

Rollout's slope clipping alone can be fixed in a few lines: during the roll, re-snap to `groundAt` within a step height ahead of her, and set her height to the floor's instead of zeroing vertical speed. The vehicle snags need real wheel physics, so for those Rapier is the better fix.

Sources: [Rapier JS determinism guide](https://rapier.rs/docs/user_guides/javascript/determinism), [@dimforge/rapier3d on npm](https://npmjs.com/package/@dimforge/rapier3d) (package flavours, `-compat`, 0.17.3's note that the plain packages no longer enable enhanced determinism).
