// The main menu's info box text: what each mode and map says when it's picked. Edit freely.
// Text with an apostrophe (Where's, I'm) goes in double quotes, as "Yoshi's Story" does; single quotes end at the apostrophe.
// (Names here are the ones shown in the map list and on the map preview; ids must stay as they are.)
export const MODE_TEXT = {
  arena: "Where's the Melee?",
  platform: 'Melee-style fighting on a floating stage. Training: the dummy. Online: 3 stocks.',
  '2d': 'The same fighters side-on. Online: 3 stocks.',
};
export const MAP_TEXT = {
  arena: {
    foundry: { name: 'Foundry', text: 'Test map. Get a feel for the movement.' },
    mesa: { name: 'Red Mesa', text: 'Big test map for vehicles, NPCs and Power-Ups.' },
    battlefield: { name: 'Battlefield', text: 'The classic. 2-8 players.' },
    fd: { name: 'Final Destination', text: 'No items, no mercy. 2-4 players.' },
    yoshi: { name: "Yoshi's Story", text: 'Say hi to Randall. 2 players.' },
    dreamland: { name: 'Dreamland 64', text: 'A long walk. 8-16 players, teams.' },
    stadium: { name: 'Pokémon Stadium', text: "Look ma, I'm on TV! 8-16 players, teams." },
  },
  platform: { stage: { name: 'Floating Stage', text: 'An octagon over the void with three soft platforms and one up high.' } },
  '2d': { battlefield: { name: 'Battlefield', text: 'A main stage with three platforms, side-on.' } },
};
// The other menu pages
export const PAGE_TEXT = {
  other: 'The original modes: Melee-style stages, in 3D or side-on.',
  options: 'Tweak it.',
};
