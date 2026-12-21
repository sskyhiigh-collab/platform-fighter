// Capture the current gun holds from the pose viewer (index.html?viewer), for blend_hold.py.
// Run `py tools/gun-poses/recv.py` first (it saves POSTs into tools/gun-poses/cap/), then paste this into the page's
// console. For each fighter: weapon out, every joint's local TRS, and the gun (a glTF model-space matrix; a file gun
// gives its own scene node's matrix, a procedural one is exported as a small .glb).
const { GUNS } = await import('/src/arena/arena.js'), { S } = await import('/src/state.js'), B = await import('/src/fighter/body.js'), T3 = await import('three');
const { GLTFExporter } = await import('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/jsm/exporters/GLTFExporter.js');
const sleep = ms => new Promise(r => setTimeout(r, ms)), r6 = a => a.map(x => +x.toFixed(6));
for (const id of window.CAP_IDS || ['falcon', 'marth', 'dk']) {   // (set window.CAP_IDS = ['fox'] first for just some)
  const f = document.getElementById('vF'); f.value = id; f.dispatchEvent(new Event('change')); await sleep(3500);
  const w = document.getElementById('vW'); w.value = '1'; w.dispatchEvent(new Event('change')); await sleep(800);
  const m = S.GLB.model; m.updateMatrixWorld(true);
  const bones = {}, walk = o => {   // the fighter's own joints only, down joint children from his joint_00: props on his joints (a held item's or the cape's own joint_NN, under their own groups) are skipped
    if (!/^joint_/.test(o.name)) return;
    bones[o.name] = { q: r6(o.quaternion.toArray()), p: r6(o.position.toArray()), s: r6(o.scale.toArray()) };
    o.children.forEach(walk);
  }; walk(m.getObjectByName('joint_00'));
  const gun = GUNS[id].bone ? S.GLB.heldGun : B.fRoot.userData.guns[id]; gun.updateMatrixWorld(true);   // (bone: a Melee article on a hand joint)
  const inv = new T3.Matrix4().copy(m.matrixWorld).invert(), out = { bones };
  const file = GUNS[id].model;   // a .glb gun: its scene as loaded (procedural guns' meshes carry userData.glb too, so ask GUNS)
  if (file) { out.gunFile = file; out.gunM = r6(inv.clone().multiply(gun.children[0].matrixWorld).toArray()); }
  else {
    out.gunM = r6(inv.clone().multiply(gun.matrixWorld).toArray());
    const c = new T3.Group(); for (const k of gun.children) c.add(k.clone());
    const ab = await new Promise(res => new GLTFExporter().parse(c, res, { binary: true }));
    let s = ''; const u = new Uint8Array(ab); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); out.gunGlb = btoa(s);
  }
  await fetch('http://127.0.0.1:8799/' + id + '-hold.json', { method: 'POST', body: JSON.stringify(out) });
}
