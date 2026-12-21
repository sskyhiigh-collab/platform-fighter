// The main menu's info box text: what each mode and map says when it's picked. Edit freely.
// Text with an apostrophe (Where's, I'm) goes in double quotes, as "Yoshi's Story" does; single quotes end at the apostrophe.
// (Names here are the ones shown in the map list and on the map preview; ids must stay as they are.)
// Arena's line is drawn at random from this list each time the game opens (like the bot names). Capitalization is intentional.
export const ARENA_FLAVOR = [
  "Where's the Melee?",
  'We take those.',
  "Talk to 'em, n0ne!",
  'You just got bonded.',
  "Don't get hit.",
  "The only Switch I'm down with is the Wolf player.",
  'Shoutout to Fizzi!',
  'Shoutout to Toronto Melee!',
  'Bike to your local!',
  'Play Rivals of Aether!',
  'Play Slippi!',
  'Play Combo Devils!',
  'Jigg-a-ly-pufffff, whooped yo Peaaaach, cuz it suuuucks...',
  'Yayuhhzz!',
  'Whoever said that set in Florida was the best match ever, you were sadly mistaken.',
  'Poor Zhu!',
  "We livin'!",
  'He really did though.',
  'My B.',
  "I'm not even trying!",
  "We're all a little bit hard.",
  'lol m2k',
  'Show me some beautiful Melee.',
  'Wait and see what happens at the Salty Suite.',
  'ggs we both played bad',
  'HE FORFEITS!',
  'Are you out of your mind? This is EVO!',
  'He quit law school for this!',
  "Oh my god, n0ne! He's just a boy!",
  'Welcome back, Hax, welcome back! New York City is on the map!',
  'Shine forever <3.',
  'Hax money.',
  "Homie, press Start!",
  "\"It's just odd, I don't like—I don't like how it looks, I don't like how it looks, dude. Just stop. Just come on, I don't like it, it makes me feel weird.\"\n\n-Hungrybox",
  'THAT WAS EMPHATIC. THAT WAS AMAZING.',
  'What in Sam Hell is a puma?',
  'Bow chicka bow wow!',
  'Life is this crazy, mystical thing, and sometimes you go out like a buster.',
  '"But you know what Mang0 did do this year? He supported Smash Bros. Which is not the flashiest game, or the biggest game, we don’t have the most money by far, but he did much more than a certain company [...] did. Smash is a beautiful game, it deserves to shine [...] I hope this game lives on another 20 years."\n\n-Hungrybox',
  "\"If I drop this combo I'll kill myself.\"",
  'textures/zain-ssbm.gif',
  'Who is you?',
];
// Lines that always come right after another one: [the first line's text contains, the follow-up's text contains].
// The follow-up is never drawn on its own; it shows the next time after the first line.
const FLAVOR_PAIRS = [['Mang0 did do this year', "It's just odd"]];
const at = t => ARENA_FLAVOR.findIndex(s => s.includes(t));
const FOLLOW = new Map(FLAVOR_PAIRS.map(([a, b]) => [at(a), at(b)]).filter(([a, b]) => a >= 0 && b >= 0));
const FOLLOWERS = new Set(FOLLOW.values());
// Lines that show a picture under their text in the info box: [the line's text contains, the picture]
const FLAVOR_IMAGES = [["It's just odd", 'textures/hungrybox-hbox.gif']];
// A line that is only a picture's path ('textures/zain-ssbm.gif') shows that picture alone, with no text
export const imageOnly = text => /^textures\/[^\s]+\.(gif|png|jpe?g|webp)$/i.test(String(text));
export const flavorImage = text => imageOnly(text) ? text : (FLAVOR_IMAGES.find(([t]) => String(text).includes(t)) || [])[1] || null;
let flavorBag = [], lastFlavor = -1;
export function arenaFlavor() {   // a fresh line each call (each return to the main menu): every line shows once before any repeats, then the bag refills
  if (FOLLOW.has(lastFlavor)) return ARENA_FLAVOR[lastFlavor = FOLLOW.get(lastFlavor)];
  if (!flavorBag.length) flavorBag = ARENA_FLAVOR.map((_, i) => i).filter(i => !FOLLOWERS.has(i));
  let k = Math.floor(Math.random() * flavorBag.length);
  if (flavorBag[k] === lastFlavor && flavorBag.length > 1) k = (k + 1) % flavorBag.length;   // (a refill never starts with the line just shown)
  const i = flavorBag.splice(k, 1)[0];
  return ARENA_FLAVOR[lastFlavor = i];
}
export const MODE_TEXT = {
  get arena() { return arenaFlavor(); },
  platform: 'Melee-style fighting on a floating stage. Training: the dummy. Online: 3 stocks.',
  '2d': 'The same fighters side-on. Online: 3 stocks.',
  get horde() { return arenaFlavor(); },   // (the main screen shows only the random splash text, as Arena)
};
export const MAP_TEXT = {
  horde: {
    research: { name: 'The Research Facility', text: 'The Subspace Army\'s Research Facility: a containment lobby, a two-storey main lab, the Cargo Bay and the Reactor, in a loop, and the Exit: open every other door to buy it before the final round. 1-4 players.' },
    fortress: { name: 'Primid Test Map 1', text: 'The first Primid Horde test map: Battlefield\'s ruins ringed by Final Destination\'s hall, Yoshi\'s Story\'s workshop and Pokémon Stadium\'s concourse. 1-4 players.' },
  },
  arena: {
    foundry: { name: 'Foundry', text: 'Test map. Get a feel for the movement.' },
    testrange: { name: 'Test Range', text: 'Flat test map: every weapon and power-up, a garage with two of each vehicle, ramps, platforms and a wall-run lane.' },
    mesa: { name: 'Red Mesa', text: 'Big test map for vehicles, NPCs and Power-Ups.' },
    battlefield: { name: 'Battlefield', text: 'The classic. 2-8 players.' },
    fd: { name: 'Final Destination', text: 'No items. 2-4 players.' },
    yoshi: { name: "Yoshi's Story", text: 'Say hi to Randall. 2 players.' },
    dreamland: { name: 'Dreamland 64', text: 'A long walk. 8-16 players, teams.' },
    stadium: { name: 'Pokémon Stadium', text: "Look ma, I'm on TV! 8-16 players, teams." },
    corneria: { name: 'Corneria City', text: "Star Fox Assault's city, straight off the disc. 2-16 players." },
  },
  platform: { stage: { name: 'Floating Stage', text: 'An octagon over the void with three soft platforms and one up high.' } },
  '2d': { battlefield: { name: 'Battlefield', text: 'A main stage with three platforms, side-on.' } },
};
// The other menu pages
export const PAGE_TEXT = {
  other: 'The original modes: Melee-style stages, in 3D or side-on.',
  options: 'Tweak it.',
};
