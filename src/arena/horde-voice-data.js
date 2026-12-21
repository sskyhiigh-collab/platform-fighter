// Primid Horde voicelines: the data (lines, events, exchanges). Plain data with no imports, so the game (horde-voice.js)
// and the sound test page (tools/voice-test.html) share it.
export const NAMES = { falcon: 'Captain Falcon', fox: 'Fox', falco: 'Falco', samus: 'Samus', mario: 'Mario', luigi: 'Luigi', dk: 'Donkey Kong' };
export const WEIGHT = { samus: 0.5 };
// fighter -> slug -> [file extension, subtitle]
const W = '.wav', M = '.mp3';
export const LINES = {
  fox: { 'lets-go-team': [W, "Let's go, team!"], 'lets-go': [W, "Let's go!"], 'guard-up': [W, 'Keep your guard up, everyone!'], 'nobody-get-careless': [W, 'Nobody get careless!'],
    'what-are-these-things': [W, 'Whoa, what are these things?'], 'keep-moving': [W, 'Keep moving!'], 'reinforcements': [W, 'What? Reinforcements?'],
    'war-of-attrition': [W, "Even if we pound 'em, this is going to become a war of attrition."], 'somethings-wrong': [W, "Something's wrong here."],
    'its-a-trap': [W, "It's a trap!"], 'bad-feeling': [W, 'Uh, I got a bad feeling about this.'], 'ordinary-methods': [W, "It looks like ordinary methods won't cut it."],
    'the-leader-huh': [W, 'So, the leader, huh?'], 'heck-of-a-foe': [W, "We're up against one heck of a foe."], 'strange-creature': [W, 'Hmm, but what a strange creature.'],
    'wait-whats-that': [W, "Wait, what's that?"], 'made-it-inside': [W, "This is Fox. I've made it inside."], 'must-be-it': [W, 'Okay, that must be it.'],
    'mission-of-mercy': [W, 'Whew! Our mission of mercy was almost the end of us.'], 'no-end-to-these-things': [W, "Phew! There's no end to these things!"],
    'too-quiet': [W, "It's too quiet."], 'final-battle': [W, 'This is it! The final battle!'], 'dang': [W, 'Dang!'], 'argh': [W, 'Argh!'],
    'hands-full': [W, 'Well, I got my hands full, but what else is new?'], 'really-well-okay': [W, 'Really? Well, okay.'], 'yeah-um': [W, 'Yeah, um...'], 'uh-huh': [W, 'Uh-huh.'],
    // (not in EVENTS: exchanges and the sound test only)
    'keep-moving-atmosphere': [W, 'Keep moving! Follow him into the atmosphere!'], 'highest-area': [W, 'So this is the highest area in the hideout.'],
    'someone-i-know': [W, "Nothing. That sounds like someone I know, that's all."], 'understood': [W, 'Understood.'],
    'targeting-sterling': [W, "Great! Good to see the transmission system's targeting is as sterling as ever."],
    'this-is-it-team': [W, 'This is it, team!'], 'really-okay': [W, 'Really? Okay.'] },   // (mixes for the group exchanges)
  falco: { 'bring-it-on': [W, 'Bring it on!'], 'here-comes-trouble': [W, 'Whoa, here comes trouble!'], 'incoming': [W, 'Incoming! Evasive maneuvers, everyone!'],
    'other-side-too': [W, "Hey, they're on the other side too!"], 'aint-nice': [W, "I don't know who that is, but he obviously ain't nice."],
    'you-dirtbag': [W, "You dirtbag! You're not getting away this time!"], 'giant-and-ugly': [W, 'That thing is giant and ugly.'],
    'what-in-the-world': [W, 'What in the world is that giant thing? It looks nasty!'], 'bring-it-on-big-guy': [W, 'Bring it on, big guy!'],
    'wasnt-there-a-minute-ago': [W, "What? That wasn't there a minute ago!"], 'get-outta-my-way': [W, 'Get outta my way!'], 'i-need-your-help': [W, 'I need your help right now!'],
    'fox-i-need-your-help': [W, 'Fox, I need your help right now!'], 'ahh-dang': [W, 'Ahh! Dang!'], 'i-owe-you-one': [W, 'Great, I guess I owe you one.'],
    'makes-us-even': [W, 'That makes us even!'], 'you-okay': [W, 'You okay?'], 'you-okay-fox': [W, 'You okay, Fox?'], 'solid-work': [W, 'That was solid work!'],
    'lose-your-guts': [W, 'Come on! Did you lose your guts or what?'], 'paws-off-my-spoils': [W, 'Keep your paws off my spoils!'], 'paws-off-my-spoils-fox': [W, 'Keep your paws off my spoils, Fox!'],
    'what': [W, 'What?'],
    'hey-fox': [W, 'Hey, Fox!'], 'come-on-fox': [W, 'Come on, Fox!'], 'hey-paws-off-my-spoils': [W, 'Hey! Keep your paws off my spoils!'] },   // (mixes for the group exchanges)   // ('what': unused, kept for the sound test)
  falcon: { 'take-on-anybody': [M, "I'll take on anybody, anytime."], 'win-by-being-bold': [M, "You don't win by being lucky, you win by being bold."],
    'born-to-be-a-racer': [M, 'I was born to be an F-Zero racer.'], 'come-on-then': [M, 'Heh, come on then!'], 'show-me-your-moves-1': [M, 'Show me your moves!'],
    'show-me-your-moves-2': [M, 'Show me your moves!'], 'show-me-your-moves-3': [M, 'Show me your moves!'], 'show-me-your-moves-4': [M, 'Show me your moves!'],
    'rivals-to-be-defeated': [W, 'There are still rivals to be defeated.'], 'battle-is-just-beginning': [W, 'The battle is just beginning.'],
    'genius-of-the-falcon': [M, 'Now you all know the genius of the Falcon.'], 'blue-falcon-fastest': [M, 'The Blue Falcon is the fastest machine on the circuit.'],
    'yeah': [M, 'Yeah!'], 'without-my-fans': [M, "Thank you. I couldn't have done it without my fans."], 'get-you-yet-black-shadow': [M, "I'll get you yet, Black Shadow!"],
    'thank-you': [W, 'Thank you.'], 'couldnt-without-you': [W, "I couldn't have done it without you."], 'winning-next-time': [M, 'Winning this race next time, of course.'],
    'neo-blue-falcon': [M, "I'm planning to spend it on construction of the Neo Blue Falcon."], 'good-racer': [W, "You'd make a good racer."],
    'bounty-hunter': [W, "I'm a bounty hunter."], 'battle-is-just-beginning-full': [M, 'Of course not. There are still rivals to be defeated. The battle is just beginning.'],
    // (not in EVENTS: exchanges and the sound test only)
    'falcon-punch-1': [M, 'Falcon Punch!'], 'falcon-punch-2': [M, 'Falcon Punch!'], 'falcon-kick-1': [M, 'Falcon Kick!'], 'falcon-kick-2': [M, 'Falcon Kick!'],
    'of-course': [W, 'Of course.'], 'of-course-not': [W, 'Of course not.'], 'of-course-hows-this': [M, "Of course. How's this?"],
    'prize-money-bounty-hunter': [M, "The prize money? I'm a bounty hunter."], 'beat-me-in-a-race': [M, "If you can beat me in a race, I'll show you."],
    'quite-sharp': [M, "Mmm, you're quite sharp, aren't you? You'd make a good racer."], 'unknown': [M, '(unclear: "Heart"?)'],
    'heh-of-course-hows-this': [W, "Heh, of course. How's this?"] },   // (a mix for a group exchange)
  samus: { 'try-me': [W, 'Try me.'], 'youre-mine': [W, "You're mine."], 'be-still': [W, 'Be still.'], 'is-that-all': [W, 'Is that all?'], 'pain-1': [W, 'Ugh!'], 'pain-2': [W, 'Ugh!'] },
  mario: { 'lets-a-go': [W, "Let's-a go!"], 'woohoo': [W, 'Woohoo!'], 'oh-yeah': [W, 'Oh yeah!'], 'yeah': [W, 'Yeah!'], 'wha': [W, 'Wha-!'], 'oh': [W, 'Oh!'] },
  luigi: { 'lets-a-go': [W, "Let's-a go!"], 'its-a-me': [W, "It's-a me, Luigi!"], 'wahoo': [W, 'Wahoo!'], 'oh-yahoo': [W, 'Oh, yahoo!'], 'oh-yeah': [W, 'Oh yeah!'],
    'yeah': [W, 'Yeah!'], 'wha': [W, 'Wha?'], 'huh': [W, 'Huh?'], 'help-me': [W, 'Help me!'], 'sorry': [W, 'Sorry!'], 'thanks': [W, 'Thanks.'], 'oh': [W, 'Oh.'],
    'mario': [W, 'Mario!'], 'hey': [W, 'Hey!'] },
  dk: { 'yeah': [W, 'Yeah!'], 'hey': [W, 'Hey!'], 'cool': [W, 'Cool!'], 'okay': [W, 'OK!'], 'ahem': [W, 'Ahem.'], 'bleh': [W, 'Bleh!'], 'me': [W, 'Me!'] },
};
// fighter -> event -> slugs. A slug written 'slug@fox' only plays when the event's subject (ctx.about) is that fighter;
// 'slug!fox' only when it isn't; 'slug+fox' only when a player has that fighter.
export const EVENTS = {
  fox: { start: ['lets-go-team', 'lets-go', 'guard-up', 'nobody-get-careless', 'what-are-these-things'], round: ['keep-moving', 'reinforcements', 'war-of-attrition', 'lets-go'],
    metal: ['somethings-wrong', 'its-a-trap', 'bad-feeling', 'ordinary-methods'], big: ['the-leader-huh', 'heck-of-a-foe', 'strange-creature', 'wait-whats-that'],
    door: ['made-it-inside', 'must-be-it'], won: ['mission-of-mercy', 'no-end-to-these-things'], quiet: ['too-quiet', 'bad-feeling'], final: ['final-battle'],
    down: ['dang', 'argh'], swarmed: ['hands-full'], over: ['dang'] },
  falco: { start: ['bring-it-on'], round: ['here-comes-trouble', 'incoming', 'other-side-too', 'bring-it-on'], metal: ['aint-nice', 'you-dirtbag'],
    big: ['giant-and-ugly', 'what-in-the-world', 'bring-it-on-big-guy'], door: ['wasnt-there-a-minute-ago'], swarmed: ['get-outta-my-way', 'i-need-your-help!fox', 'fox-i-need-your-help+fox'],
    down: ['ahh-dang'], revived: ['i-owe-you-one'], allyDown: ['you-okay!fox', 'you-okay-fox@fox'], streak: ['solid-work'], won: ['solid-work'], bad: ['lose-your-guts'],
    crate: ['paws-off-my-spoils!fox', 'paws-off-my-spoils-fox@fox'], over: ['ahh-dang'] },
  falcon: { start: ['take-on-anybody', 'win-by-being-bold', 'born-to-be-a-racer', 'come-on-then'],
    round: ['show-me-your-moves-1', 'show-me-your-moves-2', 'show-me-your-moves-3', 'show-me-your-moves-4', 'rivals-to-be-defeated', 'battle-is-just-beginning'],
    metal: ['come-on-then'], big: ['come-on-then'], streak: ['genius-of-the-falcon', 'blue-falcon-fastest'], won: ['yeah', 'without-my-fans'],
    down: ['get-you-yet-black-shadow'], revived: ['thank-you', 'couldnt-without-you'], door: ['neo-blue-falcon@falcon'], over: ['winning-next-time'] },
  samus: { start: ['try-me'], round: ['try-me'], metal: ['try-me'], big: ['youre-mine'], streak: ['be-still'], won: ['is-that-all'], down: ['pain-1', 'pain-2'] },
  mario: { start: ['lets-a-go'], won: ['woohoo', 'oh-yeah'], big: ['wha'], metal: ['wha'], door: ['oh'], revived: ['yeah'] },
  luigi: { start: ['lets-a-go', 'its-a-me'], won: ['wahoo', 'oh-yahoo', 'oh-yeah', 'yeah'], big: ['wha', 'huh'], metal: ['wha', 'huh'], down: ['help-me', 'sorry'],
    swarmed: ['help-me'], revived: ['thanks', 'oh'], allyDown: ['mario@mario'], door: ['hey'] },
  dk: { start: ['yeah', 'hey'], won: ['yeah', 'cool', 'me'], door: ['cool'], big: ['hey'], metal: ['hey'], revived: ['okay'], quiet: ['ahem'], down: ['bleh'], streak: ['cool'] },
};
// The chance an event gets a line at all (the rest: 1)
export const CHANCE = { round: 0.5, door: 0.6, swarmed: 0.5, streak: 0.7, won: 0.6, bad: 0.8, down: 0.8, revived: 0.8, allyDown: 0.5, crate: 0.5, quiet: 0.4 };
// Events where the subject speaks (ctx.slot); allyDown / crate: anyone but the subject; the rest: anyone
export const SELF = new Set(['down', 'revived', 'swarmed', 'streak']), OTHERS = new Set(['allyDown', 'crate']);
// Exchanges. with: a group's cast (else a / b: the two fighters). on: the event ('open': the match start or an ordinary round start, spaced out: horde-voice.js OPEN_*); a / b: the two fighters; about: the subject's fighter (ctx.about); by: ctx.by's fighter;
// after: another exchange that must have played. lines: [fighter, slug].
// An exchange's cast: `with` (a group of 3-4) or the pair a / b. Groups come first: when every one of them is present a
// group exchange takes the moment before any pair exchange does (BY_SIZE: the exchanges, biggest cast first)
export const castOf = X => X.with || [X.a, X.b];
export const BY_SIZE = () => EXCHANGES.slice().sort((p, q) => castOf(q).length - castOf(p).length);
// The chance an eligible exchange stands in for an event's single line (openers: the spacing below instead)
export const EX_CHANCE = 0.6;
// Openers: none within OPEN_GAP rounds of the last one (or of the match start), then OPEN_P, + OPEN_STEP each round after;
// the match start's chance is OPEN_FIRST
export const OPEN_GAP = 4, OPEN_P = 0.3, OPEN_STEP = 0.2, OPEN_FIRST = 0.5;
export const EXCHANGES = [
  { id: 'ff-big', on: 'big', a: 'fox', b: 'falco', lines: [['falco', 'what-in-the-world'], ['fox', 'heck-of-a-foe'], ['falco', 'bring-it-on-big-guy']] },
  { id: 'ff-owe', on: 'revived', a: 'fox', b: 'falco', about: 'falco', by: 'fox', lines: [['falco', 'i-owe-you-one'], ['fox', 'uh-huh']] },
  { id: 'ff-even', on: 'revived', a: 'fox', b: 'falco', about: 'fox', by: 'falco', after: 'ff-owe', lines: [['falco', 'you-okay-fox'], ['fox', 'yeah-um'], ['falco', 'makes-us-even']] },
  { id: 'ff-help', on: 'swarmed', a: 'fox', b: 'falco', about: 'falco', lines: [['falco', 'fox-i-need-your-help'], ['fox', 'hands-full']] },
  { id: 'ff-spoils', on: 'crate', a: 'fox', b: 'falco', about: 'fox', lines: [['falco', 'paws-off-my-spoils-fox'], ['fox', 'really-well-okay']] },
  { id: 'fc-start', on: 'open', a: 'fox', b: 'falcon', lines: [['falcon', 'take-on-anybody'], ['fox', 'nobody-get-careless'], ['falcon', 'win-by-being-bold']] },
  { id: 'fc-genius', on: 'streak', a: 'fox', b: 'falcon', about: 'falcon', lines: [['falcon', 'genius-of-the-falcon'], ['fox', 'uh-huh']] },
  { id: 'oc-racer', on: 'streak', a: 'falco', b: 'falcon', about: 'falco', lines: [['falcon', 'good-racer'], ['falco', 'bring-it-on'], ['falcon', 'winning-next-time']] },
  { id: 'oc-guts', on: 'down', a: 'falco', b: 'falcon', about: 'falcon', lines: [['falco', 'lose-your-guts'], ['falcon', 'come-on-then']] },
  { id: 'fs-metal', on: 'metal', a: 'fox', b: 'samus', lines: [['fox', 'ordinary-methods'], ['samus', 'try-me']] },
  { id: 'os-trouble', on: 'open', a: 'falco', b: 'samus', lines: [['falco', 'here-comes-trouble'], ['samus', 'is-that-all']] },
  { id: 'cs-bounty', on: 'won', a: 'falcon', b: 'samus', lines: [['falcon', 'bounty-hunter'], ['samus', 'is-that-all'], ['falcon', 'battle-is-just-beginning-full']] },
  { id: 'cs-moves', on: 'open', a: 'falcon', b: 'samus', lines: [['falcon', 'show-me-your-moves-2'], ['samus', 'try-me']] },
  // (2026-12-11, second batch)
  { id: 'fc-racer', on: 'open', a: 'fox', b: 'falcon', lines: [['falcon', 'born-to-be-a-racer'], ['fox', 'yeah-um'], ['fox', 'someone-i-know']] },   // (Fox thinking of his father, James McCloud)
  { id: 'fc-not-it', on: 'won', a: 'fox', b: 'falcon', lines: [['fox', 'must-be-it'], ['falcon', 'battle-is-just-beginning-full']] },
  { id: 'fc-leader', on: 'big', a: 'fox', b: 'falcon', lines: [['fox', 'the-leader-huh'], ['falcon', 'come-on-then']] },
  { id: 'fc-without', on: 'revived', a: 'fox', b: 'falcon', about: 'falcon', by: 'fox', lines: [['falcon', 'couldnt-without-you'], ['fox', 'uh-huh']] },
  { id: 'fs-whats-that', on: 'big', a: 'fox', b: 'samus', lines: [['fox', 'wait-whats-that'], ['samus', 'youre-mine']] },
  { id: 'fs-guard', on: 'open', a: 'fox', b: 'samus', lines: [['fox', 'guard-up'], ['samus', 'try-me']] },
  { id: 'oc-spoils', on: 'crate', a: 'falco', b: 'falcon', about: 'falcon', lines: [['falco', 'paws-off-my-spoils'], ['falcon', 'of-course-hows-this']] },
  { id: 'oc-owe', on: 'revived', a: 'falco', b: 'falcon', about: 'falco', by: 'falcon', lines: [['falco', 'i-owe-you-one'], ['falcon', 'of-course']] },
  { id: 'oc-moves', on: 'open', a: 'falco', b: 'falcon', lines: [['falcon', 'show-me-your-moves-1'], ['falco', 'bring-it-on'], ['falcon', 'come-on-then']] },
  { id: 'os-ugly', on: 'big', a: 'falco', b: 'samus', lines: [['falco', 'giant-and-ugly'], ['samus', 'youre-mine']] },
  { id: 'os-still', on: 'streak', a: 'falco', b: 'samus', about: 'samus', lines: [['samus', 'be-still'], ['falco', 'solid-work']] },
  { id: 'os-metal', on: 'metal', a: 'falco', b: 'samus', lines: [['falco', 'aint-nice'], ['samus', 'try-me']] },
  { id: 'cs-sharp', on: 'streak', a: 'falcon', b: 'samus', about: 'samus', lines: [['samus', 'be-still'], ['falcon', 'quite-sharp']] },
  { id: 'ml-go', on: 'open', a: 'mario', b: 'luigi', lines: [['mario', 'lets-a-go'], ['luigi', 'lets-a-go']] },
  { id: 'ml-thanks', on: 'revived', a: 'mario', b: 'luigi', about: 'luigi', by: 'mario', lines: [['luigi', 'thanks'], ['mario', 'woohoo']] },
  // groups of 3-4 (2026-12-11): every one of them present; they take the moment before any pair does
  { id: 'g-open4', on: 'open', with: ['fox', 'falco', 'falcon', 'samus'], lines: [['fox', 'guard-up'], ['falcon', 'show-me-your-moves-3'], ['samus', 'try-me'], ['falco', 'bring-it-on']] },
  { id: 'g-open3', on: 'open', with: ['fox', 'falco', 'falcon'], lines: [['falcon', 'take-on-anybody'], ['falco', 'bring-it-on'], ['fox', 'lets-go-team']] },
  { id: 'g-final', on: 'final', with: ['fox', 'falco', 'falcon'], lines: [['fox', 'this-is-it-team'], ['falcon', 'take-on-anybody'], ['falco', 'get-outta-my-way'], ['fox', 'lets-go']] },
  { id: 'g-big', on: 'big', with: ['fox', 'falco', 'samus'], lines: [['fox', 'wait-whats-that'], ['falco', 'giant-and-ugly'], ['samus', 'youre-mine']] },
  { id: 'g-spoils', on: 'crate', with: ['fox', 'falco', 'falcon'], about: 'falcon', lines: [['falco', 'hey-paws-off-my-spoils'], ['falcon', 'heh-of-course-hows-this'], ['fox', 'really-okay']] },
  { id: 'g-won3', on: 'won', with: ['fox', 'falco', 'falcon'], lines: [['falco', 'solid-work'], ['falcon', 'of-course'], ['fox', 'no-end-to-these-things']] },
  { id: 'g-won4', on: 'won', with: ['fox', 'falco', 'falcon', 'samus'], lines: [['falcon', 'yeah'], ['falco', 'solid-work'], ['fox', 'mission-of-mercy'], ['samus', 'is-that-all']] },
  { id: 'g-quiet', on: 'quiet', with: ['fox', 'falco', 'falcon'], lines: [['fox', 'too-quiet'], ['falco', 'come-on-fox'], ['fox', 'bad-feeling'], ['falcon', 'come-on-then']] },
  { id: 'g-help', on: 'swarmed', with: ['fox', 'falco', 'luigi'], about: 'luigi', lines: [['luigi', 'help-me'], ['falco', 'hey-fox'], ['fox', 'hands-full']] },
  { id: 'g-mld', on: 'open', with: ['mario', 'luigi', 'dk'], lines: [['mario', 'lets-a-go'], ['luigi', 'wahoo'], ['dk', 'yeah']] },
];
