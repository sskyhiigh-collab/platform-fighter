// Audio: synthesized Web Audio effects plus the WAV sound system (load, play, stop)
import { S } from '../state.js';
import { SOUND_FILES } from '../fighter/sounds.js';
import { camera } from './renderer.js';
import { FT } from '../fighter/state.js';
import { ACTIVE, LOCAL } from '../fighter/context.js';
import { fxIsOn, fxNote } from './particles.js';
import { decodeHps, decodeBrstm } from './hps.js';

// ---------- Audio (synthesized with Web Audio) ----------
export let ac = null, master = null, noiseBuf = null;
// Volume: mainOut (master slider) <- master (the sound-effects bus every sound joins) and musicBus (menu / stage music,
// victory fanfares). Levels 0-1, saved in localStorage; the mute button silences mainOut.
let mainOut = null, musicBus = null, duck = null, cueBus = null;   // duck: between master and mainOut; cueBus: the hit, hurt and kill cues
export const VOL = { master: 1, music: 1, sfx: 1 };
try { Object.assign(VOL, JSON.parse(localStorage.getItem('volume') || '{}')); } catch (e) {}
function applyVol() {
  if (!ac) return; const t = ac.currentTime;
  mainOut.gain.setTargetAtTime(S.muted ? 0 : 0.7 * VOL.master, t, 0.02);
  master.gain.setTargetAtTime(VOL.sfx, t, 0.02); cueBus.gain.setTargetAtTime(VOL.sfx, t, 0.02); musicBus.gain.setTargetAtTime(VOL.music, t, 0.02);
}
// Sound options (Options, main menu and pause menu): the hit and kill sounds when you land a hit, and the hurt sound
export const SND_OPTS = { hit: true, kill: true, hurt: true, subs: true };   // (subs: Primid Horde voiceline subtitles)
try { Object.assign(SND_OPTS, JSON.parse(localStorage.getItem('sndOpts') || '{}')); } catch (e) {}
export function setSndOpt(k, on) { SND_OPTS[k] = !!on; try { localStorage.setItem('sndOpts', JSON.stringify(SND_OPTS)); } catch (e) {} }
export function setVolume(k, v) { VOL[k] = Math.max(0, Math.min(1, v)); applyVol(); try { localStorage.setItem('volume', JSON.stringify(VOL)); } catch (e) {} }
// Rollback re-simulation runs frames again: mute every sound while it does (each one checks ac first)
let acHeld = null;
export function resimMute(on) { if (on && ac) { acHeld = ac; ac = null; } else if (!on && acHeld) { ac = acHeld; acHeld = null; } }
// Held (the first visit's AI disclosure, src/disclosure.js): the context is made and the sounds load, but it stays
// suspended, so the menu music and the narrator's "Melee!" wait, queued, until Okay lets it go (holdAudio(false))
let held = false;
export function holdAudio(on) { held = on; if (ac) { if (on) ac.suspend(); else ac.resume(); } }
export function initAudio() {
  if (ac) { if (!held) ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ac = new AC();
  mainOut = ac.createGain(); mainOut.connect(ac.destination); duck = ac.createGain(); duck.connect(mainOut); master = ac.createGain(); master.connect(duck); cueBus = ac.createGain(); cueBus.connect(mainOut); musicBus = ac.createGain(); musicBus.connect(mainOut);
  mainOut.gain.value = S.muted ? 0 : 0.7 * VOL.master; master.gain.value = cueBus.gain.value = VOL.sfx; musicBus.gain.value = VOL.music;
  if (held) ac.suspend();
  setTimeout(loadSounds, 0);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
}
// ---------- 3D sound ----------
// Every sound comes from a place: the point given (sfxAt, soundAt), else the fighter being simulated when it plays.
// Loudness falls off with the distance from the local fighter (the camera without one); left / right comes from
// where the source sits across the camera's view.
const REF = 5, ROLL = 0.6, FADE0 = 80, FADE1 = 140;
let srcAt = null;
export function soundAt(p, fn) { const o = srcAt; srcAt = p; try { return fn(); } finally { srcAt = o; } }
export function spatial(p) {
  if (!p) return { gain: 1, pan: 0 };
  const e = LOCAL && LOCAL.ft ? LOCAL.ft.pos : camera.position;
  const d = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
  let gain = d <= REF ? 1 : REF / (REF + ROLL * (d - REF));
  if (d > FADE0) gain *= Math.max(0, 1 - (d - FADE0) / (FADE1 - FADE0));
  const m = camera.matrixWorld.elements, c = camera.position, vx = p.x - c.x, vy = p.y - c.y, vz = p.z - c.z;
  const pan = Math.max(-1, Math.min(1, (vx * m[0] + vy * m[1] + vz * m[2]) / Math.max(1.5, Math.hypot(vx, vy, vz)))) * 0.85;
  return { gain, pan };
}
// The node a new sound connects to: a gain and a stereo panner for its place, into master
export function out(pos) {
  const p = pos || srcAt || (FT && FT.pos);
  if (!ac || !p) return master;
  const s = spatial(p), g = ac.createGain(); g.gain.value = s.gain;
  if (ac.createStereoPanner) { const pn = ac.createStereoPanner(); pn.pan.value = s.pan; g.connect(pn).connect(master); }
  else g.connect(master);
  return g;
}
// Squeaky rubber toy: nasal sawtooth through a resonant band-pass, pitch wobbles up then down
export function sfxSqueak() {
  if (!ac) return;
  const t = ac.currentTime, k = 1 + (Math.random() - 0.5) * 0.18;
  const o = ac.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(760 * k, t);
  o.frequency.linearRampToValueAtTime(1550 * k, t + 0.05);
  o.frequency.linearRampToValueAtTime(1300 * k, t + 0.11);
  o.frequency.linearRampToValueAtTime(1720 * k, t + 0.17);
  o.frequency.exponentialRampToValueAtTime(950 * k, t + 0.27);
  const lfo = ac.createOscillator(), lg = ac.createGain();
  lfo.frequency.value = 32; lg.gain.value = 55;
  lfo.connect(lg).connect(o.frequency);
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2300; bp.Q.value = 2.5;
  const pk = ac.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1200; pk.Q.value = 4; pk.gain.value = 10;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.015);
  g.gain.linearRampToValueAtTime(0.4, t + 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(pk).connect(bp).connect(g).connect(out());
  o.start(t); lfo.start(t); o.stop(t + 0.32); lfo.stop(t + 0.32);
}
export function sfxLand(strength) {
  if (!ac) return;
  const s = Math.min(1, strength), t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
  g.gain.setValueAtTime(0.6 * s, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  o.connect(g).connect(out()); o.start(t); o.stop(t + 0.3);
  const n = ac.createBufferSource(); n.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600 + 1200 * s;
  const gn = ac.createGain(); gn.gain.setValueAtTime(0.5 * s, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
  n.connect(f).connect(gn).connect(out()); n.start(t, Math.random()); n.stop(t + 0.2);
}
export function sfxBump(strength) {
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.08);
  g.gain.setValueAtTime(0.3 * Math.min(1, strength), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g).connect(out()); o.start(t); o.stop(t + 0.12);
}
export function sfxRespawn() {
  if (!ac) return;
  const t = ac.currentTime;
  [523, 659, 784].forEach((fq, i) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = fq;
    g.gain.setValueAtTime(0.0001, t + i * 0.07); g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.07 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.2);
    o.connect(g).connect(out()); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.25);
  });
}
const muteBtn = document.getElementById('mute');
export function setMuted(m) {
  S.muted = m;
  applyVol();
  muteBtn.textContent = m ? 'Sound off' : 'Sound on';
  muteBtn.setAttribute('aria-pressed', String(m));
}
muteBtn.addEventListener('click', () => { initAudio(); setMuted(!S.muted); muteBtn.blur(); });

// ======================= Sounds =======================
// Files live in sounds/ as .wav. SOUNDS_COMMON is shared by every fighter; each fighter adds its own table (folder = sounds/<dir>/):
// grunt: attack voice clips (one is picked at random), damage / damageFly / die: voice when hit, launched hard, or KO'd,
// step: which footstep set to use, moves: { moveName: [[frame, file, cut?], ...] } (cut = stop it when the move ends),
// hold: a sound repeated while a move is held, rapid: plays as a rapid jab starts, onHit: { moveName: file } plays on a landed hit.
export const SOUNDS_COMMON = {
  swing: ['generic swing 1', 'generic swing 2'], 'kick swing light': ['kick swing light'], 'kick swing medium': ['kick swing medium'],
  'sword swing light': ['sword swing light'], 'sword swing medium': ['sword swing medium'], 'sword swing strong': ['sword swing strong'],
  'punch hit light': ['punch hit light'], 'punch hit medium': ['punch hit medium'], 'punch hit strong': ['punch hit strong'],
  'kick hit light': ['kick hit light'], 'kick hit medium': ['kick hit medium'], 'kick hit strong': ['kick hit strong'],
  'sword hit light': ['sword hit light'], 'sword hit medium': ['sword hit medium'], 'sword hit strong': ['sword hit strong'],
  shieldHit: ['hitting shield'], jump: ['jump 1', 'jump 2'], land: ['land'], 'step light': ['step light 1', 'step light 2'], 'step medium': ['step medium 1', 'step medium 2'],
  dashStart: ['dash start'], dashStop: ['dash stop'], smashStart: ['smash attack start'],
  // menus (menu.js, the in-game menu in net/online.js) and the menu music (sounds/music: an intro, then a loop)
  mClick: ['menu click'], mBack: ['menu back'], mPause: ['pause'], mMusicA: ['music/menu music (beginning)'], mMusicB: ['music/menu music (loop)'],
  // arena mode (sounds/arena)
  aShotgun: ['arena/shotgun_shoot'], aPumpBack: ['arena/shotgun_cock_back'], aPumpFwd: ['arena/shotgun_cock_forward'], aShotgunReload: ['arena/shotgun_reload'],
  aJigglyShot: ['arena/jigglypuff_gun_shoot'], aCoconut: ['arena/coconut_gun_fire'],
  aRevolver: ['arena/revolver_shoot'], aRevolverReload: ['arena/revolver_worldreload'], aRifle: ['arena/sniper_railgun_charged_shot_01'], aReload: ['arena/default_reload'],
  aLaserGun: ['arena/fox_laser_gun_shoot'], aLaserReload: ['arena/fox_reload'], aLaser: ['arena/fox_laser_shoot', 'arena/fox_laser_shoot2'], aReflector: ['arena/fox_reflector'],
  aExplosion: ['arena/explosion'], aFlame: ['arena/fireball_shoot'], aBowPull: ['arena/bow_shoot_pull'], aBowShoot: ['arena/bow_shoot'],
  aArrowFlesh: ['arena/arrow_impact_flesh', 'arena/arrow_impact_flesh2', 'arena/arrow_impact_flesh3'], aArrowWall: ['arena/arrow_impact_concrete', 'arena/arrow_impact_metal', 'arena/arrow_impact_metal2', 'arena/arrow_impact_wood'],
  aArrowNear: ['arena/arrow_nearmiss', 'arena/arrow_nearmiss2', 'arena/arrow_nearmiss3', 'arena/arrow_nearmiss4'],
  aWhiz: ['arena/bulletltor08', 'arena/bulletltor09', 'arena/bulletltor11', 'arena/bulletltor13', 'arena/bulletltor14'],
  aHitSnd: ['arena/hitsound.mp3'], aKillSnd: ['arena/snd_se_common_stage_fall'], aHurtSnd: ['arena/hurtsound'], aDominate: ['arena/incredible'], aDominated: ['arena/failure'], aRevenge: ['arena/congratulations'], aRevenged: ['arena/complete'],   // (keys that name their extension load as is)
  // Primid Horde: the user's round / match start stings, and Brawl's (sounds/primidhorde/brawl, from smashbros_sound.brsar:
  // narration_StageClear, item_box_break, item_assist_vanish, narration_Complete, common_Countdown, ADVstage_28_0_SHATTER_OPEN
  // (the Research Facility's own shutter), item_Item_Get, common_LifeUp, item_Doseisan_landing, narration_Failure, system_Beep,
  // system_InfoWindow_Open)
  hMatchStart: ['primidhorde/match_start.mp3'], hRoundStart: ['primidhorde/round_start.mp3'], hRoundClear: ['primidhorde/brawl/round_clear'],
  hCrateOpen: ['primidhorde/brawl/crate_open'], hCrateVanish: ['primidhorde/brawl/crate_vanish'], hVictory: ['primidhorde/brawl/victory'], hCountdown: ['primidhorde/brawl/countdown'],
  hDoor: ['primidhorde/brawl/door_open'], hGet: ['primidhorde/brawl/item_get'], hRevive: ['primidhorde/brawl/revive'], hSaturn: ['primidhorde/brawl/saturn'],
  hGameOver: ['primidhorde/brawl/game_over'], hSmash: ['primidhorde/brawl/smash_ball'], hAssist: ['primidhorde/brawl/assist_open'],
  hMetalBox: ['primidhorde/brawl/metal_box'], hDropLand: ['primidhorde/brawl/drop_land'],   // (item_Smashball, item_Assist_open, item_boxfuture_break, item_Futurebox_Landing)
  hDeny: ['primidhorde/brawl/deny'], hNotice: ['primidhorde/brawl/notice'],
  // Master Hand (the horde's final boss, horde-boss.js): snd_se_boss_Masterhand_00-44 (sounds/primidhorde/masterhand/NN),
  // played at the frames his own sound script gives (masterhand-data.js); the portal: the Research Facility's own warp
  // (ADVstage_28_2_WARP); the stage's structures sinking: ADVstage_22_0_GATE_FALL
  hWarp: ['primidhorde/brawl/warp'], hStructFall: ['primidhorde/brawl/structures_fall'], hHeart: ['primidhorde/brawl/heart'],   // (hHeart: common_LifeUp, the Heart Container)
  mh00: ['primidhorde/masterhand/00'], mh01: ['primidhorde/masterhand/01'], mh02: ['primidhorde/masterhand/02'], mh03: ['primidhorde/masterhand/melee-laugh'], mh04: ['primidhorde/masterhand/04'], mh05: ['primidhorde/masterhand/05'], mh06: ['primidhorde/masterhand/06'], mh07: ['primidhorde/masterhand/07'], mh08: ['primidhorde/masterhand/08'], mh09: ['primidhorde/masterhand/09'], mh10: ['primidhorde/masterhand/10'], mh11: ['primidhorde/masterhand/11'], mh12: ['primidhorde/masterhand/12'], mh13: ['primidhorde/masterhand/13'], mh14: ['primidhorde/masterhand/14'], mh15: ['primidhorde/masterhand/15'], mh16: ['primidhorde/masterhand/16'], mh17: ['primidhorde/masterhand/17'], mh18: ['primidhorde/masterhand/18'], mh19: ['primidhorde/masterhand/19'], mh20: ['primidhorde/masterhand/20'], mh21: ['primidhorde/masterhand/21'], mh22: ['primidhorde/masterhand/22'], mh23: ['primidhorde/masterhand/23'], mh24: ['primidhorde/masterhand/24'], mh25: ['primidhorde/masterhand/25'], mh26: ['primidhorde/masterhand/26'], mh27: ['primidhorde/masterhand/27'], mh28: ['primidhorde/masterhand/28'], mh29: ['primidhorde/masterhand/29'], mh30: ['primidhorde/masterhand/30'], mh31: ['primidhorde/masterhand/31'], mh32: ['primidhorde/masterhand/32'], mh33: ['primidhorde/masterhand/33'], mh34: ['primidhorde/masterhand/34'], mh35: ['primidhorde/masterhand/35'], mh36: ['primidhorde/masterhand/36'], mh37: ['primidhorde/masterhand/37'], mh38: ['primidhorde/masterhand/38'], mh39: ['primidhorde/masterhand/39'], mh40: ['primidhorde/masterhand/40'], mh41: ['primidhorde/masterhand/41'], mh42: ['primidhorde/masterhand/42'], mh43: ['primidhorde/masterhand/43'], mh44: ['primidhorde/masterhand/44'],
  aHealth: ['arena/powerup_pickup_health'], aKO: ['arena/powerup_pickup_king'], aPad: ['arena/rocket_ll_shoot'],
  // Dreamland 64's Whispy blowing (pupupu.ssm, sound ids 0x72BF0 / 0x72BF1: one per way he blows; tools/melee-rip/mstagesnd.py)
  wBlow0: ['arena/dreamland/470000'], wBlow1: ['arena/dreamland/470001'],
  // Primids (sounds/primid: Brawl's snd_se_enemy_Prim* and the Super Scope / Beam Sword items' sounds, from
  // smashbros_sound.brsar by tools/brawl-rip/brsar.py; C_ = a Primid, B_ = a Big Primid, M_ = a Metal Primid)
  pPunch: ['primid/PUNCH'], pKick: ['primid/KICK'], pHardPunch: ['primid/HARD_PUNCH'], pRush: ['primid/RUSH_A', 'primid/RUSH_B'],
  pRun: ['primid/C_RUN_A', 'primid/C_RUN_B'], pJump: ['primid/C_JUMP'], pLand: ['primid/C_LANDING'], pDown: ['primid/C_DOWN'], pBrake: ['primid/C_BRAKE'],
  pBRun: ['primid/B_RUN_A', 'primid/B_RUN_B'], pBJump: ['primid/B_JUMP'], pBLand: ['primid/B_LANDING'], pBDown: ['primid/B_DOWN'],
  pMWalk: ['primid/M_WALK'], pMDown: ['primid/M_DOWN'], pFire: ['primid/FIRE'], pPowerFire: ['primid/POWER_FIRE'],
  pBoomThrow: ['primid/BOOMERANG_THROW'], pBoomCatch: ['primid/BOOMERANG_CATCH'], pSwordS: ['primid/SWORD_SHORT'], pSwordL: ['primid/SWORD_LONG'],
  pBeamSword: ['primid/BeamSword_s', 'primid/BeamSword_m', 'primid/BeamSword_l'], pScope: ['primid/SuperScope_shot'], pScopeCharge: ['primid/SuperScope_charge'],
  pScopeBig: ['primid/SuperScope_Chargeshot_l'],
  // Red Mesa: HL2 citizens (sounds/citizen: vo/npc/male01) and effects (sounds/hl2)
  cTalk: ['citizen/abouttime01', 'citizen/answer01', 'citizen/answer05', 'citizen/answer11', 'citizen/answer25', 'citizen/answer30', 'citizen/answer37', 'citizen/doingsomething', 'citizen/excuseme01', 'citizen/finally', 'citizen/goodgod', 'citizen/hi01', 'citizen/hi02', 'citizen/likethat', 'citizen/nice', 'citizen/notthemanithought01', 'citizen/pardonme01', 'citizen/question01', 'citizen/question02', 'citizen/question03', 'citizen/question04', 'citizen/question05', 'citizen/question06', 'citizen/question07', 'citizen/question08', 'citizen/question09', 'citizen/question10', 'citizen/question11', 'citizen/question12', 'citizen/question13', 'citizen/question14', 'citizen/question15', 'citizen/question16', 'citizen/question17', 'citizen/question18', 'citizen/question19', 'citizen/question20', 'citizen/sorry01', 'citizen/whoops01'],
  cPanic: ['citizen/getdown02', 'citizen/gethellout', 'citizen/headsup01', 'citizen/help01', 'citizen/incoming02', 'citizen/lookoutfm01', 'citizen/ohno', 'citizen/runforyourlife01', 'citizen/runforyourlife02', 'citizen/runforyourlife03', 'citizen/startle01', 'citizen/startle02', 'citizen/takecover02', 'citizen/uhoh', 'citizen/watchout'],
  cPain: ['citizen/ow01', 'citizen/ow02', 'citizen/pain01', 'citizen/pain03', 'citizen/pain05', 'citizen/pain07', 'citizen/pain09'],
  // the narrator (sounds/narrator) and the victory fanfares (sounds/victory, .ogg: keys that name their extension)
  nMelee: ['narrator/melee'], nChoose: ['narrator/choose your character'], nReady: ['narrator/ready'], nGo: ['narrator/go'],
  nWinner: ['narrator/this games winner is'], nGame: ['narrator/game'],   // (nGame: Primid Horde's fake-out GAME!, horde-boss.js; narrate only plays what's loaded here)
  nSplat: ['narrator/wallsplat kill'],
  hExplode: ['hl2/explode3', 'hl2/explode4'], hGauss: ['hl2/gauss_fire'], hGaussCharge: ['hl2/gauss_charge'], hChaingun: ['hl2/chaingun'], hChaingunEnd: ['hl2/chaingun_end'],
  hVehHit: ['hl2/veh_impact'], hVehHitHard: ['hl2/veh_impact_heavy'], hGib: ['hl2/gib_break'], hGibSplat: ['hl2/gib1', 'hl2/gib2', 'hl2/gib3'], hHam: ['hl2/ham_hit'], hRocketFly: ['hl2/rocket_fly'],
};
// A sound from a point in the world (pos)
const ALT = { aLaser: 0 };   // sets played in turn rather than at random (Fox's laser: shoot, shoot2, shoot, ...)
export function sfxAt(key, pos, vol = 0.6, rate = 1) {
  const L = SOUNDS_COMMON[key];
  if (key in ALT && L) return sfx([L[ALT[key]++ % L.length]], vol, rate, pos);
  return sfx(L, vol, rate, pos);
}
const SND = {};   // file -> decoded AudioBuffer
let sndLoading = false;
function loadSounds() {
  if (sndLoading || !ac) return; sndLoading = true;
  for (const f of SOUND_FILES()) {
    const packed = window.PACKED_SOUNDS && window.PACKED_SOUNDS[f];
    const get = packed ? Promise.resolve(Uint8Array.from(atob(packed), c => c.charCodeAt(0)).buffer)
      : fetch('sounds/' + f.split('/').map(encodeURIComponent).join('/') + (/\.(ogg|mp3)$/.test(f) ? '' : '.wav')).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status));
    get.then(b => ac.decodeAudioData(b)).then(buf => { SND[f] = buf; const w = waiting.get(f); if (w) { waiting.delete(f); w(); } }).catch(() => {});   // missing files fall back to the built-in synth sounds
  }
}
// Play one file picked at random from a list, pitched up or down a little for variety (vary false: exactly at `rate`,
// for menu sounds). Returns a handle (for stopping), or null when nothing could play.
// The arena's hit, hurt and kill cues: their own bus (the sound-effects slider still sets it), and every other sound
// effect dips by `dip` for a moment, so gunfire and impacts don't bury them
export function sfxCue(files, vol = 1, dip = 0.5) {   // (dip 1: no dip)
  if (!ac || !files || !files.length) return null;
  const buf = SND[files[Math.floor(Math.random() * files.length)]]; if (!buf) return null;
  const src = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime;
  src.buffer = buf; g.gain.value = vol; src.connect(g).connect(cueBus); src.start();
  if (dip < 1) duck.gain.cancelScheduledValues(t), duck.gain.setTargetAtTime(dip, t, 0.008), duck.gain.setTargetAtTime(1, t + Math.min(0.15, buf.duration), 0.08);
  return { src, g };
}
export function sfx(files, vol = 0.5, rate = 1, pos = null, vary = true) {
  if (fxIsOn() && files && files.length) fxNote(ACTIVE.slot + ':' + FT.t + ':' + files[0], { ty: 's', s: ACTIVE.slot, f: files, v: vol, r: rate, p: pos ? [pos.x, pos.y, pos.z].map(x => Math.round(x * 100) / 100) : null });   // (online Arena: particles.js fxNote)
  if (!ac || !files || !files.length) return null;
  const buf = SND[files[Math.floor(Math.random() * files.length)]];
  if (!buf) return null;
  const src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = buf; src.playbackRate.value = rate; g.gain.value = vol;   // (no random pitch: every play at the pitch asked for; `vary` is kept for its callers but does nothing)
  src.connect(g).connect(out(pos)); src.start();
  return { src, g };
}
// Narrator lines and victory fanfares: unpitched, not placed in the world. A file that hasn't loaded yet plays as soon as it
// does (`wait`, ms: give up after that long). Returns a handle once it plays.
const waiting = new Map();
export function say2D(f, vol = 0.8, wait = 2500, then = null, bus = null) {
  if (!ac || !f) return null;
  const buf = SND[f];
  if (!buf) { const t = performance.now(); waiting.set(f, () => { if (performance.now() - t <= wait) say2D(f, vol, 0, then, bus); }); return null; }
  const src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = buf; g.gain.value = vol; src.connect(g).connect(bus || master); src.start();
  if (then) src.onended = then;
  return { src, g };
}
// The narrator: a name from sounds/narrator ('ready', 'go', 'fox'...), then optionally another line right after it
export function narrate(name, then = null, wait = 2500) { return say2D('narrator/' + name, 0.85, wait, then ? () => (typeof then === 'function' ? then() : narrate(then)) : null); }
// A fighter's victory fanfare (its CHARS entry's `victory` file); the menu music dips under it. A new one stops the last.
let fan = null;
export function fanfare(file) {
  if (fan) sfxStop(fan);
  fan = say2D(file, 0.7, 2500, null, musicBus);
  if (mus && ac) { mus.g.gain.setTargetAtTime(0.08, ac.currentTime, 0.1); }
  const h = fan;
  if (h) h.src.onended = () => { if (fan === h) { fan = null; if (mus && ac) mus.g.gain.setTargetAtTime(0.45, ac.currentTime, 0.4); } };
  return h;
}
// The menu music: the intro once, then the loop, scheduled back to back so the join is seamless. Waits (call it again
// each frame) until both files have loaded; off fades it out.
let mus = null;
export function menuMusic(on) {
  if (!on) { if (mus && ac) { const t = ac.currentTime; mus.g.gain.setTargetAtTime(0, t, 0.12); for (const s of mus.s) try { s.stop(t + 0.8); } catch (e) {} } mus = null; return; }
  if (mus || !ac) return;
  const a = SND[SOUNDS_COMMON.mMusicA[0]], b = SND[SOUNDS_COMMON.mMusicB[0]];
  if (!a || !b) return;
  const g = ac.createGain(); g.gain.value = 0.45; g.connect(musicBus);
  const t = ac.currentTime + 0.05, s1 = ac.createBufferSource(), s2 = ac.createBufferSource();
  s1.buffer = a; s1.connect(g); s1.start(t);
  s2.buffer = b; s2.loop = true; s2.connect(g); s2.start(t + a.duration);
  mus = { g, s: [s1, s2] };
}
// Stage music: Melee's own .hps (sounds/music/stages/<name>.hps) or Brawl's .brstm (<name>.brstm, the name with it), decoded once (core/hps.js) and looped from the song's
// loop point (its intro plays once). name null stops it. A later call replaces an earlier one still loading.
const HPS = {}; let bgm = null, bgmWant = null;
export function stageMusic(name) {
  bgmWant = name;
  if (bgm && ac) { const t = ac.currentTime; bgm.g.gain.setTargetAtTime(0, t, 0.15); try { bgm.s.stop(t + 1); } catch (e) {} }
  bgm = null;
  if (!name || !ac) return;
  const go = song => {
    if (bgmWant !== name || !ac) return;
    const g = ac.createGain(); g.gain.value = 0.45; g.connect(musicBus);
    const s = ac.createBufferSource(); s.buffer = song.buffer; s.connect(g);
    if (song.loopStart != null) { s.loop = true; s.loopStart = song.loopStart; s.loopEnd = song.buffer.duration; }
    s.start(ac.currentTime + 0.05); bgm = { g, s };
  };
  if (HPS[name]) return go(HPS[name]);
  const br = name.endsWith('.brstm');   // (Brawl's music: its .brstm, named with the extension)
  fetch('sounds/music/stages/' + name + (br ? '' : '.hps')).then(r => r.arrayBuffer()).then(b => { HPS[name] = (br ? decodeBrstm : decodeHps)(b, ac); go(HPS[name]); })
    .catch(e => console.info('stage music ' + name + ' not loaded', e));
}
export function sfxStop(h) { if (!h) return; try { h.g.gain.setTargetAtTime(0, ac.currentTime, 0.03); h.src.stop(ac.currentTime + 0.15); } catch (e) {} }

// --- Fighter sounds ---
let whiteBuf = null;
function white() {
  if (!whiteBuf) { whiteBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = whiteBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  return whiteBuf;
}
function noiseHit(t, type, f0, f1, q, gain, len) {
  const n = ac.createBufferSource(); n.buffer = white();
  const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  n.connect(f).connect(g).connect(out()); n.start(t, Math.random() * 0.5); n.stop(t + len + 0.02);
}
export function sfxWhoosh(s) { if (!ac) return; noiseHit(ac.currentTime, 'bandpass', 600 + 500 * s, 2600 + 1200 * s, 1.4, 0.18 + 0.2 * s, 0.16); }
export function sfxScuff() { if (!ac) return; noiseHit(ac.currentTime, 'lowpass', 1800, 500, 0.7, 0.12, 0.07); }
export function sfxHit(s) {
  if (!ac) return;
  const t = ac.currentTime;
  noiseHit(t, 'highpass', 2500, 900, 0.8, 0.35 + 0.3 * s, 0.08 + 0.08 * s);
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(190 - 60 * s, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.2);
  g.gain.setValueAtTime(0.55 + 0.35 * s, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25 + 0.1 * s);
  o.connect(g).connect(out()); o.start(t); o.stop(t + 0.4);
}
export function sfxCharge() {
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + 0.8);
  f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.8);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
  o.connect(f).connect(g).connect(out()); o.start(t); o.stop(t + 0.9);
}
export function sfxZap() {
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.25);
  g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(out()); o.start(t); o.stop(t + 0.32);
  noiseHit(t, 'highpass', 4000, 1500, 0.7, 0.3, 0.2);
}
export function sfxHop(k) {
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(320 * k, t); o.frequency.exponentialRampToValueAtTime(700 * k, t + 0.07);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(out()); o.start(t); o.stop(t + 0.14);
}
