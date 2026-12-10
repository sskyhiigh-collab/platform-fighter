// Achievements, as data (achievements.js runs them). Each fighter has the two generic ones plus its own, and some have an
// achievement skin, picked only once all three are done.
// They count only in online Arena matches with another human player, and K.O.s and dominations only on human players.
//
// A fighter's own achievement is one of:
//   kill: how => true   a K.O. landed by `how` counts (goal: how many, over all matches; default 1)
//   match: M => true    checked after each of your K.O.s with this match's tally (perMatch: the goal must be met in one match)
//   end: M => true      checked when the match ends, with the same tally
// `how` is what landed the K.O. (fighter/takeHit.js queueHit): the attacker's move name ('nspecial', 'dspecialAir',
// 'sspecial3'... a '*' after it: a sweetspot, Marth's tipper), 'gun' (a secondary weapon's round), 'arrow' (Link's bow),
// 'reflect' (a shot sent back by a reflector), 'charge' / 'chargeFull' (Samus's Charge Shot), or a projectile kind.
// The tally M: { kills, gun (K.O.s with the secondary), other (every other K.O.), by: { how: count } }.
export const ACH_GENERIC = [
  { id: 'win', name: 'Top Scorer', text: 'Top score in 3 matches', goal: 3 },
  { id: 'dom', name: 'Dominator', text: 'Dominate a player', goal: 1 },
];

export const ACH_OWN = {
  falcon: { name: 'Show Me Your Moves', text: 'K.O. a player with a Falcon Punch', kill: h => /^nspecial/.test(h) },
  fox: { name: "Can't Let You Do That", text: 'K.O. a player with their own shot, sent back by your Reflector', kill: h => h === 'reflect' },
  falco: { name: 'Personal Space', text: "K.O. a player with the Reflector's hit", kill: h => /^dspecial/.test(h) },
  marth: { name: 'Tipper', text: 'K.O. a player with a tipper hit', kill: h => h.endsWith('*') },
  dk: { name: 'Leader of the Bunch', text: 'Get 5 or more K.O.s in a match with ONLY the Coconut Gun (no melee K.O.s)', end: M => M.gun >= 5 && M.other === 0 },
  luigi: { name: 'Misfire', text: 'K.O. a player with a misfired Green Missile', kill: h => h === 'sspecial3' },
  pluto: { name: "Hero's Bow", text: 'K.O. 3 players with arrows in one match', match: M => (M.by.arrow || 0) >= 3 },
  jigglypuff: { name: 'Lullaby', text: 'K.O. a player with Rest', kill: h => /^dspecial/.test(h) },
  samus: { name: 'Full Charge', text: 'K.O. a player with a fully charged Charge Shot', kill: h => h === 'chargeFull' },
  sheik: { name: 'Shadow Folk', text: "K.O. a player with Vanish's blast", kill: h => /^uspecial/.test(h) },
  pikachu: { name: 'Thunderstruck', text: 'K.O. a player with Thunder', kill: h => /^dspecial/.test(h) },
  mario: { name: 'Wahoo!', text: 'K.O. a player with Super Jump Punch', kill: h => /^uspecial/.test(h) },
  ganondorf: { name: 'Warlock', text: 'K.O. a player with Warlock Punch', kill: h => /^nspecial/.test(h) },
  ness: { name: 'PK Thunder', text: 'K.O. a player with PK Thunder 2 (placeholder)', kill: h => /^uspecial/.test(h) },
  peach: { name: 'Turnip', text: 'K.O. a player with a turnip (placeholder)', kill: h => /^dspecial/.test(h) },
};

// Achievement skins: unlocked by all of the fighter's achievements. To add one: rip its costume to
// models/<id>-<code>.glb (+ -lo.glb; tools/melee-rip/mrip.py with MCF=<the mod's .dat>, see HANDOFF "Achievements"), put
// its stock icon at textures/stock-<id>-<code>.png, and add a line here. (characters/index.js adds them to CHARS[id].skins.)
export const ACH_SKINS = {
  dk: { code: 'Funky', name: 'Funky Kong', color: 0x3a8fd8 },
  falcon: { code: 'Shirtless', name: 'Shirtless Falcon', color: 0xd8a070 },
  ganondorf: { code: 'Phantom', name: 'Phantom Ganon', color: 0x2c3a5a },
  luigi: { code: 'RapMonster', name: 'RapMonster', color: 0xf58fb5 },
};
