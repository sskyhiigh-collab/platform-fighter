// The fighter display's flavour text under the Melee and Secondary buttons (main menu, menu.js). Edit freely.
// Each line goes in double quotes, so apostrophes are fine ("Falcon's"). A double quote inside a line needs a backslash: \".
// Fighter ids: falcon, fox, falco, marth, dk, luigi, pluto (Link), jigglypuff, samus, sheik, pikachu, mario, ganondorf,
// ness, peach. A fighter left out, or a blank line, shows nothing.
// A link: [the text](https://the-address). It opens in a new tab. A line break: \n (\n\n leaves a blank line).
export const WEAPON_TEXT = {
  falcon: { melee: "There are two kinds of fighters in this race: him and the losers.", secondary: "Now you're playing with power. Super power." },
  fox: { melee: "Don't call him Star Fox, Star Fox is his team name.", secondary: "It's always the same with him, shoot first, ask questions later." },
  falco: { melee: "Personally, he prefers the air.", secondary: "That's not safe, my guy.\n\n[ALT-FIRE] Set laser to stun." },
  marth: { melee: "The Hero King.", secondary: "Let's dance!" },
  dk: { melee: "The first member of the DK crew.", secondary: "Fires in spurts." },
  luigi: { melee: "The Eternal Understudy.", secondary: "\"Thunder!\"" },
  pluto: { melee: "The Hero of Time.", secondary: "He'd be better off doing some crossbow training, if you ask me." },
  jigglypuff: { melee: "Carried... by the wind.", secondary: "Who the hell gave it this thing?" },
  samus: { melee: "The Entrusted One.", secondary: "Nice shot Hugo." },
  sheik: { melee: "The river of quicksilver.", secondary: "Her throwing arm's a little sore." },
  pikachu: { melee: "The Pikachu chant is humongous here!", secondary: "Super effective." },
  mario: { melee: "Mr. Nintendo himself.", secondary: "We have Fire Flowers!" },
  ganondorf: { melee: "Great King of Evil.", secondary: "[\"GIVE US THE SWORD!\"](https://youtu.be/trFVfYDNBPw?t=1841)" },
  ness: { melee: "", secondary: "" },
  peach: { melee: "", secondary: "" },
};

// Achievement skins with their own text (achievements-data.js ACH_SKINS), by "<fighter id>:<skin code>". Either line
// can be left out to keep the fighter's own. Skin codes: dk:Funky, falcon:Shirtless, ganondorf:Phantom, luigi:RapMonster.
export const SKIN_WEAPON_TEXT = {
  "dk:Funky": { melee: "Remember, Funky's the Monkey." },
  "luigi:RapMonster": { melee: "Has no losing matchups.", secondary: "Trash ass bitch." },
};
