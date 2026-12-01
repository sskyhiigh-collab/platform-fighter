// Online state the engine reads: NET (am I online, my slot, the match phase, the lobby).
// online.js fills in send() once a room is open; offline it does nothing.
export const NET = {
  on: false, host: false, me: 0, code: '', phase: 'off',   // phase: off | lobby | countdown | match | end
  players: [null, null, null, null],                       // lobby slots: { char, ready, sk }
  winner: -1,                                              // my damage, stocks etc. are on my fighter (FT.pct, FT.stocks, FT.dead)
  send: () => {},   // online.js: send a message to the room
};
