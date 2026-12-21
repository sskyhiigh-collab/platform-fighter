// Fighter sounds: which files each fighter's moves, voice and steps play
import { S } from '../state.js';
import { SOUNDS_COMMON, ac, sfx, sfxCue, sfxStop, sfxWhoosh } from '../core/audio.js';
import { FT } from './state.js';
import { CHARS } from './registry.js';

// Melee's 1P stage-clear jingle (audio/ff_1p01.hps, decoded to .wav): the Horde's results screen (horde-boss.js fakeRes)
export const STAGE_CLEAR = 'victory/melee-stage-clear';
// Every file any table names, so they can be loaded (and packed for the Artifact) up front
export const SOUND_FILES = () => {
  const out = new Set(Object.values(SOUNDS_COMMON).flat());
  for (const id of [144, 145, 158]) out.add('melee-common/' + id);   // the colour animations' sounds (colanim.js op 22; tools/melee-rip/mcolsnd.py)
  out.add(STAGE_CLEAR); for (const c of Object.values(CHARS)) { if (c.victory) out.add(c.victory); if (c.announce) out.add('narrator/' + c.announce); }   // fanfares, the narrator's names
  for (const t of Object.values(CHARS).map(c => c.sounds).filter(t => t && t.dir)) {
    const add = f => out.add(t.dir + '/' + f);
    for (const k of ['grunt', 'damage', 'damageFly', 'die', 'dodge', 'djump', 'jump', 'smash', 'ledge', 'tech', 'charge']) (t[k] || []).forEach(add);
    Object.values(t.moveVoice || {}).flat().forEach(add);
    for (const ev of Object.values(t.moves || {})) ev.forEach(e => Array.isArray(e[1]) ? e[1].forEach(add) : e[1] !== 'smash' && add(e[1]));
    for (const k of ['hold', 'onHit']) Object.values(t[k] || {}).forEach(add);
    for (const k of ['rapid', 'bolt']) if (t[k]) add(t[k]);
    (t.extra || []).forEach(add);   // sounds a move's code plays itself (charSfx)
  }
  return [...out];
};
export const CH_SND = () => CHARS[S.charId].sounds || {};
export function charSfx(file, vol = 0.55) { const t = CH_SND(); return file ? sfx([t.dir + '/' + file], vol) : null; }
// A voice line: 'grunt', 'damage', 'damageFly', 'die', 'dodge', 'djump' (the double jump), 'jump', 'smash', 'ledge', 'tech', or a list of files
// (moveVoice). Only one plays at a time per fighter (FT.voiceH): fighters' voices overlap each other.
export function voice(kind, vol = 0.6, cue = false) {   // cue: on the arena's cue bus, beside the kill sound, not dipped under it
  const t = CH_SND(), list = Array.isArray(kind) ? kind : t[kind] || (kind === 'damageFly' ? t.damage : null);
  if (!list) return;
  const h = cue ? sfxCue(list.map(f => t.dir + '/' + f), vol, 1) : sfx(list.map(f => t.dir + '/' + f), vol);
  if (h) { sfxStop(FT.voiceH); FT.voiceH = h; }
}
// For when fighters can be hit (multiplayer): a hard launch gets the "flying" cry
function fighterHurt(launch) { voice(launch > 0.25 ? 'damageFly' : 'damage'); }
export function swingSfx(hb) {
  const k = hb.snd || 'punch', d = hb.dmg;
  if (CH_SND().melee || (FT.move && FT.move.loop && CH_SND().rapid)) return;   // Melee scripts play their own swings; the rapid jab has its own sound
  const key = k === 'kick' ? (d < 9 ? 'kick swing light' : 'kick swing medium') : k === 'sword' ? 'sword swing ' + (d < 6 ? 'light' : d < 13 ? 'medium' : 'strong') : 'swing';
  if (!sfx(SOUNDS_COMMON[key], 0.35 + Math.min(0.3, d / 40), k === 'punch' ? 1.1 - Math.min(0.25, d / 60) : 1)) sfxWhoosh(d / 15);
}
// How likely an attack is to come with a grunt
function gruntChance(n, m) {
  if (m.loop || n === 'pummel') return 0;
  if (m.throw || /smash/.test(n)) return 1;
  if (m.special) return 0.8;
  if (m.grab) return 0.25;
  if (n.startsWith('jab')) return 0.2;
  return m.air ? 0.5 : 0.45;
}
let rapidT = -9;
export function moveSoundStart(n, m) {
  sfxStop(FT.cutSnd); FT.cutSnd = null; FT.sndKey = null;
  m.onHitSnd = (CH_SND().onHit || {})[n.replace(/Air$/, '')] || null;
  const t = CH_SND();
  if (t.melee) {   // Melee sounds: only what the move's script plays (fighterSounds), plus a grunt where the fighter has its
    // own grunt set (sounds.grunt: Ganondorf) and the script has no voice of its own; m.grunt: the move's own chance
    const ev = (t.moves || {})[n] || (t.moves || {})[n.replace(/Air$/, '')] || [];
    if (t.grunt && !ev.some(e => e[2] === 2 || e[2] === 6) && Math.random() < (m.grunt ?? gruntChance(n, m))) voice('grunt', 0.55);
    return;
  }
  if (m.loop) { const t = CH_SND(); if (t.rapid && ac && ac.currentTime - rapidT > 0.55) { rapidT = ac.currentTime; charSfx(t.rapid, 0.5); } return; }
  const mv = (CH_SND().moveVoice || {})[n] || (CH_SND().moveVoice || {})[n.replace(/Air$/, '')];   // a move's own line, every time
  if (mv) voice(mv, 0.6); else if (Math.random() < gruntChance(n, m)) voice('grunt', 0.55);
}
// A Melee script sound (melee-sounds.js): behavior 2 / 6 is the voice, 1 / 3 / 4 / 5 a channel whose last sound it stops, 0 free
function meleeSfx(files, beh) {
  if (files === 'smash') return voice('smash');
  if (beh === 2 || beh === 6) return voice(files);
  const t = CH_SND(), h = sfx(files.map(f => t.dir + '/' + f), 0.6);
  if (beh && h) { const slot = FT.sndSlot || (FT.sndSlot = {}); sfxStop(slot[beh]); slot[beh] = h; }   // per fighter, like the voice
}
// Runs every tick: frame-timed move sounds, smash charge, held-move loops, footsteps
export function fighterSounds() {
  const t = CH_SND(), m = FT.move, inMove = m && (FT.state === 'attack' || FT.state === 'aerial');
  if (FT.state !== FT.vState) {   // the dodge voice, on entering a dodge (not a wavedash's air dodge)
    const was = FT.vState; FT.vState = FT.state;
    if (t.dodge && (FT.state === 'roll' || FT.state === 'spotdodge' || FT.state === 'airdodge') && was !== 'jumpsquat') voice('dodge', 0.55);
  }
  if (!inMove) { if (FT.cutSnd) { sfxStop(FT.cutSnd); FT.cutSnd = null; } }
  else {
    const n = FT.moveName, base = n.replace(/Air$/, '');
    const hold = t.hold && t.hold[base];
    if (hold && FT.hold && FT.t % 16 === 0) charSfx(hold, 0.45);
    const key = n + ':' + FT.f;
    if (FT.sndKey !== key) {
      FT.sndKey = key;
      if (m.charge && FT.f === m.charge && FT.hold) sfx(SOUNDS_COMMON.smashStart, 0.4);
      if (m.swingSfx) for (const [f, files, rate, vol] of m.swingSfx) if (f === FT.f) sfx(files, vol, rate);   // a move's own swing sound (Ganondorf's sword)
      const evs = (t.moves || {})[n] || (t.moves || {})[base] || (m.sndAs && (t.moves || {})[m.sndAs]) || [];   // sndAs: a move playing another's script sounds
      for (const [f, file, cut] of evs) if (f === FT.f) {
        if (t.melee) { meleeSfx(file, cut); continue; }
        if (FT.cutSnd) { sfxStop(FT.cutSnd); FT.cutSnd = null; }
        const h = charSfx(file, 0.6);
        if (cut) FT.cutSnd = h;
      }
    }
  }
  if (FT.grounded && (FT.state === 'walk' || FT.state === 'run' || FT.state === 'dash')) {
    const step = Math.floor(FT.phase * (S.LOOK.pk || 1) / Math.PI);
    if (step !== FT.stepN) { FT.stepN = step; sfx(SOUNDS_COMMON[t.step || 'step medium'], FT.state === 'walk' ? 0.18 : 0.3); }
  }
}
