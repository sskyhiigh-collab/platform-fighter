# Red Ball Roll (platform fighter)

Before starting work, read `HANDOFF.md`. It covers the project's history, the engine's concepts, the testing workflow and how the user works.

Key rules:
- **Keep usage low.** Edit precisely and verify with one targeted check. Skip browser checks when the user says so.
- **Models.** Models stay as separate `.glb` files in `models/`; never embed them.
- **Accuracy.** Content imported from other games must maintain accuracy to their original functions from their respective games. Assets are taken from the user's own copies.
- **three.js version.** The game uses three.js **r128**. The clone in `../three.js` is a newer version and is for reference only.
- **Debug copies.** Delete any `_test-debug.html` you create.
- **Layout.** The game is ES modules: `index.html` plus `css/` and `src/`, served through the local server (see `README.md`).
- **The shared Artifact.** After changes, rebuild with `python build-artifact.py` and publish `artifact-build/index.html` to https://claude.ai/artifact/8PyNhdRW9ftSZroq6J9APp, passing the printed files through `files`. The old link, https://claude.ai/artifact/SBjYfEiU2jQr88dnfwTLGq, is the pre-split build; leave it alone.
