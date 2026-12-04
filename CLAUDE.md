# Red Ball Roll (platform fighter)

Before starting work, read `HANDOFF.md`. It covers the project's history, the engine's concepts, the testing workflow and how the user works.

Key rules:
- **Keep usage low.** Edit precisely and verify with one targeted check. Skip browser checks when the user says so.
- **Models.** Models stay as separate `.glb` files in `models/`; never embed them.
- **Accuracy.** Content imported from other games must maintain accuracy to their original functions from their respective games. Assets are taken from the user's own copies.
- **three.js version.** The game uses three.js **r128**. The clone in `../three.js` is a newer version and is for reference only.
- **Debug copies.** Delete any `_test-debug.html` you create.
- **Layout.** The game is ES modules: `index.html` plus `css/` and `src/`, served through the local server (see `README.md`).
- **Runs locally.** The user plays the game on their own computer through the local server (`run server.bat` / `py serve.py`). The shared Artifact is retired: don't rebuild or publish it unless they ask.
