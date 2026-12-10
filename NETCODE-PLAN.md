# Netcode: findings and long-term plan (2026-12-05)

## How it works today
- Every machine simulates every fighter and the whole world from shared input frames: rollback (`src/net/session.js`, `rollback.js`), 2 frames of input delay, at most 8 frames of rollback, host state syncs every 60 frames.
- **Transport:** a page loaded from `serve.py` *always* plays through its WebSocket relay (`relay.js`, `RELAY = true`), so a match on `run server.bat` is friend's browser -> TCP -> your `serve.py` -> your browser. The PeerJS/WebRTC path is only used when the page isn't served by `serve.py`.

## Why Toronto <-> Chicago (~25-30 ms ping) still felt bad
1. **Nagle's algorithm on the relay (fixed in the quick patch).** `serve.py` never set `TCP_NODELAY`. Each input message is small, so the OS held each one until the previous one was ACKed, and the browser delays its ACKs: tens of ms (up to ~200 ms) added to random packets. Rollback reads that as late inputs: deep rollbacks (visible teleporting) and stalls at the 8-frame cap (hitching).
2. **TCP itself.** Inputs are sent as "unreliable", but over the relay everything is TCP: one lost packet holds up every packet after it until it's resent (head-of-line blocking). On a normal connection that's an occasional hitch of one round trip plus a timeout.
3. **Rollback cost in Arena.** A rollback re-simulates every fighter *and* the arena world (vehicles, citizens, props, rockets on Red Mesa) up to 8 times in one frame. If that pushes a frame past 16 ms on either PC, that machine falls behind, the other waits for it (frame advantage), and both feel it.
4. **Rollback suits fighting games, not shooters.** It needs the whole game to be deterministic and re-runnable, and any misprediction moves *other* players on your screen (and undoes things you saw happen). In an FPS a mispredicted remote player snaps around, and that's the lag people notice.

## Quick patch (done)
- `serve.py`: `disable_nagle_algorithm = True` on the handler (TCP_NODELAY on every connection, relay included).
- `serve.py`: WebSocket unmasking in one big-int XOR instead of a per-byte Python loop (less time per message on the relay thread).
- Restart the server (`run server.bat`) for it to take effect. Only the host's server matters; the friend just reloads the page.

## Long-term: host-authoritative netcode for Arena
Platform and 2D modes keep rollback (it is the right tool there). Arena moves to the model shooters use (Source / Overwatch / Valorant style):

| Piece | What it does |
|---|---|
| **Authority** | The host's browser runs the only real simulation of Arena: hits, damage, K.O.s, world. No determinism needed, so no desyncs and no world rollback. |
| **Client inputs** | Each client sends its input each tick, tagged with the tick, with the last few repeated (redundancy instead of TCP resends). |
| **Snapshots** | The host sends state 30 times a second: fighters (position, velocity, facing, aim, state/clip + frame, health), projectiles, world entities. Quantized, binary (`ArrayBuffer`), delta against the last snapshot the client acknowledged. |
| **Own fighter: prediction** | You simulate your own fighter immediately from your inputs (no input delay). When a snapshot arrives, put your fighter at the host's state for that tick and replay your un-acknowledged inputs. This is a one-fighter rollback, so the existing per-fighter save/load can be reused. Small errors are smoothed over a few frames instead of snapping. |
| **Other fighters: interpolation** | Rendered ~2 snapshots (~66-100 ms) in the past, blended between snapshots. They move smoothly and never snap on a misprediction. |
| **Hitscan: lag compensation** | The host keeps ~250 ms of fighter capsule history. When your shot arrives, it rewinds the targets to the moment you saw on your screen and runs the raycast there, so if it was on your crosshair, it hits. Capped (e.g. 200 ms) so high-ping players can't shoot people round corners. |
| **Melee / abilities** | Played on your screen at once (animation, sound). The host decides the hit, with the same rewind applied to melee hitboxes against capsules (a smaller cap). |
| **Projectiles** | Your projectile appears instantly as a prediction; the host's real one replaces it by id. |
| **World (Red Mesa)** | Host-only simulation; clients interpolate vehicles, citizens and props from snapshots. Removes the heaviest part of today's rollbacks. |

### Transport
- Prefer a **direct WebRTC DataChannel** with `ordered: false, maxRetransmits: 0` (UDP-like, no head-of-line blocking) for inputs and snapshots, even when the page comes from `serve.py`; use the relay only if WebRTC fails. Signalling can go through `serve.py`'s relay, so PeerJS's public servers aren't needed.
- Reliable channel only for lobby, chat, match start/end.

### Order of work
1. **Measure first:** a net overlay (ping, rollbacks per second, deepest rollback, stalls, ms per sim frame, packets lost). Tells us after the quick patch whether TCP or CPU is the bigger problem. Small. **Done 2026-12-05:** `src/net/netstats.js` (F9), hooked in online.js (`ping`/`pong` messages, `nsSim` around `rbTick`, `nsFrame` in `onlineFrame`). Packet loss isn't shown: over the TCP relay nothing is lost, it arrives late instead.
2. **Direct WebRTC from serve.py pages**, relay as fallback. Medium. Helps every mode, rollback included. **Done 2026-12-05:** relay.js `RelayPeer` signals a WebRTC data channel (unordered, `maxRetransmits: 0`, STUN only) through the relay once the 'u' connection opens and moves 'u' (inputs, pings) onto it; 'r' stays on the relay so lobby/start/sync messages keep their order. No direct path -> 'u' stays on the relay. The readout shows `direct` / `relay` per player (`NET.link`). Checked in one page with two RelayPeers: the channel opens within ~0.3 s, data flows both ways.
3. + 4. **Done 2026-12-05, together: `src/net/authority.js`.** Online Arena no longer uses rollback (Platform and 2D still do). The host runs the only real match: each tick it takes each player's next input from a queue (held if none has arrived; it never waits), and every 2 ticks (30/s) sends a snapshot over the unreliable channel: the whole state (`encodeState(saveState())`, numbers to 4 decimals, idle shots as 0: ~2 KB per fighter), the last input it used from each player (`ak`, by that player's own input count), those inputs, and each fighter's character (a K switch applies itself from that). Clients play their own input at once (no input delay), send each with the last 7 repeated, and predict the others from their last input. A snapshot is loaded and the client's un-acknowledged inputs re-played silently (`reconcile`); whatever moved is eased back over a few frames (`C.sOff`, fighter.js `renderOne`). No desyncs, no stalls, no hash checks. Interpolating the other fighters (drawing them in the past) wasn't done: sounds, hit sparks and K.O.s happen inside the simulation, so every fighter has to be simulated on the same timeline; the others are predicted and smoothed instead. Tested in two tabs, also with 80 ms of added round trip: own fighter matches the host exactly except after an input that arrived late (eased), hits land on the host's say, mid-match bots and K switches carry over, end of match and the lobby work. Readout (F9) shows snapshot size, input queue and held inputs on the host; snapshot rate, replay depth and how far a snapshot moved anything on a client.
   - **Effects (2026-12-05, after the first match):** another player's shot happens on the host before a client can predict it, so the client never ran that frame: no tracers, no gunshot sound, no hurt flash. Now every sound (`audio.js sfx`), tracer (`arena.js tracer`) and hit cue (`arenaDamage`) made during a tick is noted by key (who, their tick, what: `particles.js fxNote`); the host sends the last two snapshots' worth with each snapshot (`fx`), and a client plays the ones it didn't make itself (`authority.js playFx`; its own fighter's are skipped, hits on or by it play their cue). Events that fall inside a re-play play once too (`fxEvent`: gun fire, reloads, melee swings, hits).
   - **Input queue:** the host used to skip any input past 3 waiting at once, so with uneven arrival it threw away frames of a player's movement several times a second (felt as being pulled back / "sticky"). Now it skips one only after the queue stayed 3+ deep for a whole second, and a player's first input starts them at their newest. The readout shows `late` (an input wasn't there in time: the host played the last one held) and `dropped`.
4. Left from 4: snapshots are full, not deltas. Snapshots are full, not deltas: fine for 2-4 players, heavy for 8 on Red Mesa (delta against the last acknowledged one is the next size cut).
5. **Lag compensation** for hitscan, then melee. Medium.
6. **World entities** on snapshots (Red Mesa). Medium.

Each step can be played between steps. Risks: the host has zero ping (a small advantage, standard for listen servers); a moving fighter's own animations must be predictable from inputs alone; arena hooks currently assume every machine runs `simTick` for everyone, so the split between "host sim" and "client predict" has to go through `arena.js`, `fighter.js`, `projectiles.js` and `world.js`.
