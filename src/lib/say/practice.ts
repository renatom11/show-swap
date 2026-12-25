// "Try it once first": a minute at a pretend table. Pure, and on the phone alone: nothing of it is stored or sent.
//
// RULES, read by say.test.ts, which walks every way through:
// - The vendor, the cards and the money are made up. The money is buttons, never dollars, so that no number here can be taken for one of a
//   real card. A price is named and never changed in figures: "a little better" is all anybody hears, so there is no discount to copy.
// - Every reply on offer is a good one. There is no wrong answer, no score, and every ending is a fine one: bought, traded, walked on, back later.
// - The remark says why it works, with the vendor in mind as much as the visitor. It never teaches a way to get a price down.
// - The replies lead forward only, so nothing is said twice. Three to five replies, then it is over.
import { the, a } from "./common";
import type { WordKey } from "./coach";

export type Ending = "bought" | "traded" | "walked" | "later";
/** What they say, why it works, where it leads. A word of the trade in it is explained. */
type Reply = readonly [say: string, why: string, to: string, word?: WordKey];
interface Talk { they: string; words?: WordKey[]; replies: readonly [Reply, Reply, Reply] }
interface End { they: string; end: Ending }
export interface Scene { id: string; /** Where they are, before the first word. */ setup: string; talk: Record<string, Talk | End> }
export const isEnd = (t: Talk | End): t is End => "end" in t;

export const ENDINGS: Record<Ending, readonly [title: string, line: string]> = {
  bought: ["You bought it", "You asked, you agreed, you paid. That’s all there is to it."],
  traded: ["You made a trade", "Two people, two cards, and both are happy."],
  walked: ["You walked on with a smile", "No sale, and nobody minds. That happens all day at a show."],
  later: ["You’ll come back later", "Looking around first is normal. If you change your mind, that’s fine, too."],
};

type Three = Talk["replies"];
const HIGH: Three = [
  ["Thanks. That’s more than I planned to spend. Is there any room on it?", "You said thanks, gave a reason and asked once. That’s all it takes.", "room", "room"],
  ["It’s really nice. Could I think about it for a minute?", "A price is only an answer. You can take your time with yours.", "think"],
  ["Okay, I’ll take it!", "If you like the card and the price, you don’t have to haggle.", "pay"],
];
const FIRM: Three = [
  ["Would there be any room on that?", "It’s a fair question when you ask it once.", "firm", "room"],
  ["Is that your best on it?", "It means the same thing as “Can you do any better?” Once is enough.", "firm", "best"],
  ["That’s fair. Let me think about it.", "You don’t owe anybody an answer on the spot.", "sure"],
];
const TURN: Three = [
  ["That works for me. I’ll take it!", "Short and clear. They can get back to the next person in line.", "pay"],
  ["Thanks. It’s a bit more than I have today.", "One honest reason is plenty.", "aside"],
  ["Thanks! I’ll think it over while you help the next person.", "You made room at the table. Vendors love that.", "later"],
];
const BOTH: Three = [
  ["If I took both, what would they be together?", "It’s a friendly way to ask, and the answer is up to them.", "both"],
  ["I’ll take just the first one, please.", "One is plenty. You never have to buy more to be polite.", "pay"],
  ["Both would be more than I brought today.", "Saying so early helps them help you.", "one"],
];
const SWAP: Three = [
  ["Me, too. Deal!", "When you’re both happy, just say yes.", "traded"],
  ["Could I look yours over first?", "Corners, edges, front and back. Let them check yours, too.", "checked"],
  ["Let me think about it. That one means a lot to me.", "They’re your cards. A trade can always wait.", "later"],
];
const THEIRS: Three = [
  ["I’m not sure. What would you like for it?", "You don’t have to go first. It’s their card, so they can name the price.", "price"],
  ["I’m new at this. What’s a fair price to you?", "Being new is nothing to hide. Most people are glad to help.", "price"],
  ["I’d be happy to pay {n}. Would that work?", "Only say a number you’d be glad to pay, and then stand by it.", "short"],
];
const SEEN: Three = [
  ["How did you get to that number?", "Asking how is friendlier than saying it’s wrong.", "how"],
  ["Is it okay if I look it up?", "Ask first, then look for yourself. Nobody likes a phone held up to them.", "look"],
  ["That sounds fair. I’ll take it!", "You heard a price you like, and you said so.", "pay"],
];
const SHOWN: Three = [
  ["I love it. I’ll take it!", "You looked first and decided after. Good order.", "pay"],
  ["Thanks for showing me. I’m going to look around some more.", "They know you were happy with how they treated you. That counts.", "later"],
  ["That’s out of my range, but I’m glad I got to see it.", "You can enjoy a card without buying it.", "walked"],
];

export const SCENES: readonly Scene[] = [
  {
    id: "a bit high", setup: "You stop at a table. {A} catches your eye.",
    talk: {
      start: { they: "Hey there! Want to see {the} up close?", replies: [
        ["Yes, please!", "You waited until they handed it to you. That’s good manners at any table.", "price"],
        ["I’d love to. What are you asking for it?", "It’s fine to ask right away. They hear it all day.", "price"],
        ["I’m just looking for now, thanks.", "That’s always okay. Nobody expects you to buy.", "anyway"],
      ] },
      price: { they: "Here you go. I’ve got {n} on that one.", replies: HIGH },
      anyway: { they: "Take your time! If it helps, I’ve got {n} on that one.", replies: HIGH },
      room: { they: "I can do a little better for you. How does that sound?", replies: [
        ["Good to me. I’ll take it, thank you!", "Once you’ve both said yes, that’s the price. No more haggling.", "pay"],
        ["That’s kind of you. It’s still a bit much for me today.", "You can turn down a better price, too. A thank-you makes it easy.", "walked"],
        ["Thanks! Can I look around first and come back?", "It’s honest, and it leaves them free to sell it.", "later"],
      ] },
      think: { they: "Of course. No rush at all.", replies: [
        ["Thanks. I’ll take a lap and come back.", "Stepping away also makes room for the next person.", "later"],
        ["You know what? I’ll take it.", "You took your time, and now you’re sure.", "pay"],
        ["I’ll leave it for somebody else today. Thanks for showing me!", "A clear no is kinder than a long maybe.", "walked"],
      ] },
      pay: { they: "Great! Cash, or would you like to use an app?", replies: [
        ["Cash is good. Here you go.", "Count it out together, so you both know it’s right.", "bought"],
        ["Is an app okay for you?", "It’s good to ask. Some tables only take cash.", "bought"],
        ["Cash. Do you have a sleeve for it?", "Most tables have one, and it’s fine to ask.", "bought"],
      ] },
      bought: { they: "Sure thing! Enjoy it, and have a great show.", end: "bought" },
      walked: { they: "No problem at all. Thanks for stopping by!", end: "walked" },
      later: { they: "Sounds good. I’ll be here all day.", end: "later" },
    },
  },
  {
    id: "firm", setup: "You see {a} in the front row of a case.",
    talk: {
      start: { they: "Hi! Anything you’d like to see?", replies: [
        ["Could I take a look at {the}, please?", "You asked before you touched it. That’s the best start there is.", "here"],
        ["Hi! How’s your show going?", "A little small talk is never wrong.", "chat"],
        ["What can you tell me about {the}?", "People who sell cards usually love to talk about them.", "story"],
      ] },
      here: { they: "Here you go. Just hold it by the edges for me. It’s {n}.", replies: FIRM },
      chat: { they: "Pretty good, thanks for asking! I see you’re looking at {the}. That one’s {n}.", replies: FIRM },
      story: { they: "I found it in a shoebox at a yard sale. Can you believe it? It’s {n}.", replies: FIRM },
      firm: { they: "Sorry, that one’s firm. I really like it myself.", words: ["firm"], replies: [
        ["No problem, thanks for telling me. I’ll take it.", "Firm isn’t rude. They just told you where they stand.", "pay"],
        ["That’s okay! It’s out of my range today.", "You took a no with a smile. People remember that.", "walked"],
        ["Got it. Would you look at a card of mine for trade?", "Firm on the price can still mean open to a trade. It’s fine to ask.", "trade"],
      ] },
      sure: { they: "Sure thing. It’s firm, just so you know.", words: ["firm"], replies: [
        ["Thanks for saying so. I’ll take it.", "Now you both know where you stand.", "pay"],
        ["Good to know. I’ll walk around and decide.", "You were clear, and they can help the next person.", "later"],
        ["Thanks. I’ll pass today, but it’s a great card.", "You can like a card and still leave it there.", "walked"],
      ] },
      trade: { they: "Let’s see. Oh, I’ve been looking for this one! Want to swap?", replies: [
        ["Deal!", "You’re both happy. That’s what a good trade is.", "traded"],
        ["Could we both look them over first?", "Checking together is fair to both of you.", "checked"],
        ["Hmm, I think I’ll hang on to it after all. Sorry!", "You can say no to a trade you started, as long as you say it kindly.", "kept"],
      ] },
      pay: { they: "Great. I take cash or an app, whatever’s easier.", replies: [
        ["Cash is easier. Here you go.", "They named two ways to pay, and you picked one. Simple.", "bought"],
        ["I’ll use the app. Can you check that I have the right name?", "Look at the name together before you send anything.", "bought"],
        ["Cash. Would you count it with me?", "Nobody minds, and it’s good for both of you.", "bought"],
      ] },
      bought: { they: "Perfect. It’s all yours. Thank you!", end: "bought" },
      traded: { they: "Deal! That made my day.", end: "traded" },
      checked: { they: "Good idea. Yours looks great. Happy with mine? Then it’s a deal!", end: "traded" },
      walked: { they: "No worries. Come say hi if you’re back this way.", end: "walked" },
      kept: { they: "Totally fine. I’d keep it, too.", end: "walked" },
      later: { they: "Good plan. I’m not going anywhere.", end: "later" },
    },
  },
  {
    id: "busy", setup: "You’d like to ask about {a}. The vendor is helping somebody else.",
    talk: {
      start: { they: "Hi! I’ll be right with you.", replies: [
        ["No rush!", "You stepped aside and let them finish. Every vendor is grateful for that.", "turn"],
        ["Take your time. Is it okay if I look?", "Looking is fine while you wait. Hands come later.", "turn"],
        ["No problem, I’ll come back in a bit.", "Coming back is just as polite as waiting.", "again"],
      ] },
      turn: { they: "Thanks for waiting! What can I do for you?", replies: [
        ["Could I see {the}, please?", "Now it’s your turn, and they know just what you’d like.", "here"],
        ["I like {the}. What are you asking for it?", "You can say that you like a card. It’s not a secret.", "here"],
        ["I think they were here before me.", "That’s kind, and everybody at the table notices.", "kind"],
      ] },
      again: { they: "Hey, you came back! What can I show you?", replies: [
        ["{The}, please. I couldn’t stop thinking about it.", "It’s nice for them to hear what you love about their cards.", "here"],
        ["How much is {the}?", "Short is fine. It’s a busy table.", "here"],
        ["Does {the} have any marks on it?", "Ask about marks before you talk about the price.", "marks"],
      ] },
      kind: { they: "That’s nice of you. Now you! I saw you looking at {the}. It’s {n}.", replies: TURN },
      here: { they: "Here it is. I’m asking {n} for it.", replies: TURN },
      marks: { they: "One soft corner, right there. I’m asking {n} for it.", replies: TURN },
      aside: { they: "I hear you. Want me to put it aside for an hour?", replies: [
        ["Yes, please! I’ll be back in an hour.", "Be back when you said, or tell them if you change your mind.", "held"],
        ["That’s nice of you, but somebody else might want it.", "They can sell it now, and you don’t have to hurry.", "walked"],
        ["Would you look at a card for trade?", "No cash is no problem. Just ask.", "trade"],
      ] },
      trade: { they: "Sure, show me. Ooh, this is a fun one. I’d swap for that.", replies: [
        ["Great, let’s do it!", "You both said yes, so shake on it.", "traded"],
        ["Go ahead and take a close look first.", "You’d want the same if it were the other way around.", "checked"],
        ["Oh, I’d miss that one. Maybe next time.", "It’s your card, and you can keep it.", "kept"],
      ] },
      pay: { they: "Wonderful. How would you like to pay?", replies: [
        ["What’s easier for you, cash or an app?", "You let them choose. That’s a nice touch.", "bought"],
        ["Cash. I have it right here.", "Having it ready keeps the line moving.", "bought"],
        ["Cash. Could I have a bag, too?", "Ask away. Many tables have a few.", "bought"],
      ] },
      bought: { they: "Works for me. Thanks for being so patient!", end: "bought" },
      traded: { they: "Deal! Thanks for waiting around for me.", end: "traded" },
      checked: { they: "Thanks, that’s good of you. It looks great. Deal!", end: "traded" },
      walked: { they: "Thanks for being honest with me. Have a good one!", end: "walked" },
      kept: { they: "I get it. Bring it by anytime, I’d love to see it again.", end: "walked" },
      held: { they: "You got it. See you in an hour!", end: "later" },
      later: { they: "Thanks! Wave at me when you’re ready.", end: "later" },
    },
  },
  {
    id: "two cards", setup: "You can’t choose between {a} and {a2}. The vendor sees you smile.",
    talk: {
      start: { they: "Two good ones! Can I help?", replies: [
        ["Yes! What are you asking for them?", "Asking about both at once saves time for the two of you.", "prices"],
        ["I can’t decide between them.", "Just say so. They may help you choose.", "hard"],
        ["Is it okay if I pick them up?", "They’ll be glad you asked first.", "sure"],
      ] },
      prices: { they: "{The} is {n}, and {the2} is {m}.", replies: BOTH },
      hard: { they: "That’s the hard part, right? {The} is {n}, and {the2} is {m}.", replies: BOTH },
      sure: { they: "Sure, thanks for asking! {The} is {n}, and {the2} is {m}.", replies: BOTH },
      both: { they: "If you take the lot, I’ll do a little better on it.", words: ["lot"], replies: [
        ["That works for me. I’ll take them both!", "You asked, they answered, and you’re done.", "pay"],
        ["Thanks! Let me check with somebody first.", "It’s always okay to ask a parent, a partner or a friend.", "later"],
        ["That’s nice of you. I think I’ll stick with one, though.", "They made you an offer, and you still get to choose.", "pay"],
      ] },
      one: { they: "No problem. Do you have a favorite?", replies: [
        ["This one. It makes me smile.", "That’s the best reason to buy a card.", "pay"],
        ["I do, but not today. Thanks for helping me look!", "They helped, you said thanks, and that’s a good visit.", "walked"],
        ["This one. Could I trade you a card for it?", "They can always say no, so there’s no harm in asking.", "trade"],
      ] },
      trade: { they: "Let’s see it. Oh, nice. I’d do that!", replies: [
        ["Deal, thank you!", "You both got something you like.", "traded"],
        ["Are you happy with it, too?", "A good trade is good for both sides. It’s kind to ask.", "happy"],
        ["Hmm, I’ll keep mine after all. Sorry!", "It’s okay to change your mind before you shake on it.", "kept"],
      ] },
      pay: { they: "All right! Do you have cash, or an app?", replies: [
        ["I have cash. Let me count it.", "Take the time you need. Nobody is in a hurry.", "bought"],
        ["An app, if that’s okay.", "That’s how to ask. If it isn’t okay, they’ll tell you.", "bought"],
        ["Cash. Could you put it in something safe for me?", "They pack cards all day, and they’re good at it.", "bought"],
      ] },
      bought: { they: "You bet! I’ll pack it up nicely for you.", end: "bought" },
      traded: { they: "My pleasure! Good trade.", end: "traded" },
      happy: { they: "Very! Thanks for asking. It’s a deal.", end: "traded" },
      walked: { they: "Anytime. Enjoy the show!", end: "walked" },
      kept: { they: "Don’t be. I can see why you like it.", end: "walked" },
      later: { they: "Of course. Go ask, I’ll be here.", end: "later" },
    },
  },
  {
    id: "a trade", setup: "Somebody at a table waves you over. They have {a}.",
    talk: {
      start: { they: "Hi! Did you bring cards to trade?", replies: [
        ["I did! Want to take a look?", "Now they’re the visitor. Let them turn the pages.", "pages"],
        ["I did. It’s my first trade, though.", "Say so! Everybody had a first one, and they’ll go slow.", "slow"],
        ["No, I didn’t bring any cards.", "Plenty of people come without one. Just say so.", "none"],
      ] },
      none: { they: "No problem at all! Do you see anything you like?", replies: [
        ["{The}! What are you asking for it?", "You don’t need a card to ask about one.", "cash"],
        ["{The}. Is it a real one? How can I tell?", "People ask that all day, and most are glad to show you.", "real"],
        ["I’m only looking, but I like {the}.", "Looking is fine, and a kind word is always welcome.", "fan"],
      ] },
      real: { they: "Good question! Feel it, and hold it next to this one. See? Same print, same back.", replies: [
        ["I do! What are you asking for it?", "You looked first, so now the price is a good next question.", "cash"],
        ["Oh, now I see it. Thanks for showing me!", "You learned something, and you owe them nothing for it.", "glad"],
        ["Thanks! I’ll look around first.", "Now you know what to look for at every table.", "back"],
      ] },
      fan: { they: "Me, too! It’s one of my favorites. Would you like to hold it?", replies: [
        ["Yes, please! What are you asking for it?", "They offered, so you can ask.", "cash"],
        ["Thanks, but I’ll leave it where it’s safe.", "Nobody minds a no when it’s a friendly one.", "glad"],
        ["Maybe later. I’ll look around first.", "You can always come back.", "back"],
      ] },
      cash: { they: "I’m asking {n} for that one.", replies: [
        ["That works for me. I’ll take it!", "You asked, they answered, and you’re happy with it.", "sold"],
        ["It’s a present, and I have less with me. What would you pick?", "Say what it’s for, and they can help you look.", "gift"],
        ["Thanks for telling me! I’ll think about it.", "A price is only an answer. You can take your time with yours.", "back"],
      ] },
      pages: { they: "Sure! Ooh, I’d love this one. Do you see anything you like here?", replies: [
        ["{The}! Would you swap the two?", "A clear question gets a clear answer.", "even"],
        ["{The}. Do you think they’re about even?", "Working it out together beats guessing alone.", "close"],
        ["That one’s not for trade, sorry. Is there another one you like?", "Your cards, your call. They ask because they like it.", "other"],
      ] },
      slow: { they: "Then we’ll go slow. I like this one of yours. What do you like of mine?", replies: [
        ["{The}! Would you trade it for that one?", "You said just what you’d give and what you’d get.", "even"],
        ["{The}. Is that a fair trade?", "You can ask that out loud. A friendly vendor will talk it through.", "close"],
        ["I like {the}, but I’d rather keep that one. Is there another?", "It’s good to know which cards you won’t trade before you start.", "other"],
      ] },
      even: { they: "One for one? I’d be happy with that.", replies: SWAP },
      close: { they: "Pretty close, I’d say. We can look up some comps if you like.", words: ["comps"], replies: [
        ["Good idea. Let’s look together.", "When you both look, nobody feels tested.", "same"],
        ["That’s close enough for me. Let’s trade!", "It doesn’t have to match to the last button.", "traded"],
        ["I’d like to look around first, if that’s okay.", "It’s okay. A good trade can wait.", "later"],
      ] },
      same: { they: "See? Not far apart. Should we do it?", replies: [["Yes, let’s do it!", "You looked together, so you both know why it’s fair.", "traded"], SWAP[1], SWAP[2]] },
      other: { they: "Fair enough! Then how about this one?", replies: [
        ["Sure, I’d trade that one!", "You found one you can both agree on.", "traded"],
        ["That could work. Can I check {the} first?", "Look before you shake on it. They’ll do the same.", "checked"],
        ["I think I’ll keep them all today. Thanks for looking!", "No trade is a fine way to end, too.", "walked"],
      ] },
      traded: { they: "Deal! Take good care of it.", end: "traded" },
      checked: { they: "Please do. All good? Then we have a deal!", end: "traded" },
      sold: { they: "Great! I’ll put it in a sleeve for you.", end: "bought" },
      gift: { they: "How nice! Then I’d pick this one. I’ll wrap it up for you.", end: "bought" },
      glad: { they: "My pleasure. Enjoy the show!", end: "walked" },
      back: { they: "Sure thing. I’m here all day.", end: "later" },
      walked: { they: "You have some great cards there. Have fun!", end: "walked" },
      later: { they: "Take all the time you need. You know where I am.", end: "later" },
    },
  },
  {
    id: "make me an offer", setup: "You’ve looked at {a} for a while.",
    talk: {
      start: { they: "Hey! That’s a fun one, isn’t it?", replies: [
        ["It is! What are you asking for it?", "They started the talk, and you kept it going.", "offer"],
        ["It’s so cool. Is it for sale?", "Not everything on a table is, so it’s a good question.", "offer"],
        ["Yes! Could I see it, please?", "Look first, talk about the price after.", "here"],
      ] },
      offer: { they: "You know what? Make me an offer.", replies: THEIRS },
      here: { they: "Sure, here you go. And if you want it, make me an offer.", replies: THEIRS },
      price: { they: "Fair enough. I’d say {n}.", replies: [
        ["That works for me. I’ll take it!", "You asked, they answered, and that’s that.", "pay"],
        ["Thanks for telling me. That’s not in my budget today.", "Nobody has to know how much you do have.", "walked"],
        ["Thanks. Could I think about it and come back?", "They know where you stand, and nobody has to wait around.", "later"],
      ] },
      short: { they: "Hmm, I was hoping for a bit more than that.", replies: [
        ["I understand. That’s as far as I can go, so I’ll leave it with you.", "You were honest, and you didn’t push.", "honest"],
        ["That’s okay. What did you have in mind?", "Asking is friendlier than guessing again.", "more"],
        ["Would you take that and a card of mine?", "Adding a card is a friendly way to meet in the middle.", "trade"],
      ] },
      more: { they: "Just a few more buttons, and it’s yours.", replies: [
        ["I can do that. Deal!", "You both moved a little, and now it’s settled.", "pay"],
        ["I’m going to stop here, but thank you!", "Knowing when to stop is a skill, too.", "honest"],
        ["Let me see what I have, and I’ll come back.", "They’d rather wait than rush you.", "later"],
      ] },
      trade: { they: "Let me see. Sure, I like that one!", replies: [
        ["Great! Then we have a deal?", "Say it out loud, so you both know it’s settled.", "traded"],
        ["Want to look it over first?", "Let them check your card the way you checked theirs.", "checked"],
        ["Oh, wait. I’d rather keep it. I’m sorry!", "Better to say it now than after you shake on it.", "kept"],
      ] },
      pay: { they: "It’s a deal! Is cash okay?", replies: [
        ["Yes, here it is.", "Hand it over once the card is in front of you.", "bought"],
        ["Would an app be okay, too?", "They asked, so you can ask back.", "bought"],
        ["Sure. Could you break a big one for me?", "Many tables keep change. Early in the day, small bills help them.", "bought"],
      ] },
      bought: { they: "No problem. Thanks, that was a pleasure!", end: "bought" },
      traded: { they: "We sure do. Enjoy it!", end: "traded" },
      checked: { they: "Thanks! Looks good to me. It’s a deal.", end: "traded" },
      walked: { they: "That’s okay! I’m glad you asked.", end: "walked" },
      honest: { they: "No hard feelings at all. It was nice talking to you!", end: "walked" },
      kept: { they: "Don’t worry about it. Good cards are hard to give up.", end: "walked" },
      later: { they: "Of course. Come find me.", end: "later" },
    },
  },
  {
    id: "what do you see it at", setup: "A vendor hands you {a} to look at.",
    talk: {
      start: { they: "Good pick! So, what do you see it at?", words: ["see"], replies: [
        ["I’m not sure. What are you asking for it?", "You can hand the question right back.", "comps"],
        ["I haven’t looked it up. I just like it!", "Liking it is reason enough.", "like"],
        ["Do you mean the price?", "If you don’t know a phrase, ask. Everybody learned it once.", "talk"],
      ] },
      comps: { they: "Going by comps, I’m at {n}.", words: ["comps"], replies: SEEN },
      like: { they: "Best reason there is! I have it at {n}.", replies: SEEN },
      talk: { they: "Ha, yes, sorry! That’s how we talk here. I have it at {n}.", replies: SEEN },
      how: { they: "Sure, let me show you what the last few sold for.", replies: [
        ["Thanks, that helps. I’ll take it!", "They took the time to explain, and you said thanks.", "pay"],
        ["I see. I’ll keep looking, but thank you for showing me.", "You can understand a price and still pass.", "walked"],
        ["That makes sense. Could I come back later?", "No need to decide while they watch.", "later"],
      ] },
      look: { they: "Go right ahead. I’d do the same.", replies: [
        ["Thanks. I’m good with that. I’ll take it!", "You checked for yourself, and nobody had to argue.", "pay"],
        ["I think I’ll wait on this one. Thanks, though!", "You don’t have to say what you found.", "walked"],
        ["Would you trade for it instead?", "There’s more than one way to get a card.", "trade"],
      ] },
      trade: { they: "I might. What do you have? Oh, I like this one!", replies: [
        ["Great, it’s yours. Deal?", "Ask for the yes, so nobody has to wonder.", "traded"],
        ["Take your time and look it over.", "A trade feels better when nobody is rushed.", "checked"],
        ["Sorry, I just noticed that’s my last one. I’ll keep it.", "Say why if you like. A simple “sorry” does it, too.", "kept"],
      ] },
      pay: { they: "Awesome. What works for you, cash or an app?", replies: [
        ["Cash works.", "Two words are enough when you both agree.", "bought"],
        ["An app, please. Could you show me the name to send it to?", "Read it off their screen, and there’s no mix-up.", "bought"],
        ["Cash. And thanks for explaining everything!", "Vendors help people all day, and few say so.", "bought"],
      ] },
      bought: { they: "You got it. Come back anytime!", end: "bought" },
      traded: { they: "Deal! Nice trading with you.", end: "traded" },
      checked: { they: "Looks great. Let’s do it!", end: "traded" },
      walked: { they: "No problem. Good luck finding one!", end: "walked" },
      kept: { they: "Then you’d better keep it! No problem.", end: "walked" },
      later: { they: "Sure. No pressure.", end: "later" },
    },
  },
  {
    id: "raw or slab", setup: "It’s your first table of the day.",
    talk: {
      start: { they: "Welcome! Are you after raw cards or slabs today?", words: ["raw", "slab"], replies: [
        ["I’m new. What’s the difference?", "Good question. Nobody was born knowing.", "teach"],
        ["Raw, I think. I like to hold the card itself.", "There’s no wrong answer. Collect what you like.", "raw"],
        ["I’m just looking around, thanks.", "You can say that at every table, all day long.", "around"],
      ] },
      teach: { they: "Raw is just the card. A slab has been graded and sealed in a case, like {the} here.", replies: [
        ["Thanks! Can I see it up close?", "You asked, you learned, and you waited for the yes.", "up"],
        ["That’s neat. What are you asking for it?", "Slab or raw, the question is the same.", "price"],
        ["Got it. What do you like about this one?", "They picked every card on this table, so they’ll have an answer.", "art"],
      ] },
      raw: { they: "Same here! Have a look at {the}. It’s in a sleeve, so go ahead.", replies: [
        ["Thanks! Is it okay if I turn it over?", "They said go ahead, and you still checked. That’s good care.", "up"],
        ["It’s great. How much is it?", "You can ask that in any words you like.", "price"],
        ["Where did you find it?", "Many cards come with a story.", "art"],
      ] },
      around: { they: "Look all you want! My favorite is {the}, right there.", replies: [
        ["Oh, wow. Could I see it?", "You were just looking, and now you’re curious. That’s how it goes.", "up"],
        ["I can see why! What’s the price on it?", "They brought it up, so it’s easy to ask.", "price"],
        ["What makes it your favorite?", "This may be the best question at any table.", "art"],
      ] },
      up: { they: "Of course, here you go. It’s {n}, by the way.", replies: SHOWN },
      price: { they: "That one’s {n}.", replies: SHOWN },
      art: { they: "I saw one as a kid, and I never forgot it. This one’s {n}.", replies: SHOWN },
      pay: { they: "Thank you! Cash or app?", replies: [
        ["Do you take both?", "Now you know for next time, too.", "bought"],
        ["Cash, please.", "Quick and easy.", "bought"],
        ["App, please. I’ll show you when it’s sent.", "Show them the screen, so they don’t have to ask.", "bought"],
      ] },
      bought: { they: "Sounds good. You’re all set!", end: "bought" },
      walked: { they: "Me, too! Thanks for coming by.", end: "walked" },
      later: { they: "Have fun out there!", end: "later" },
    },
  },
];

// ---- One round ----

/** Made up, every one of them: say.test.ts looks for them among real cards and real tables. */
export const CARDS = ["Turnip Knight", "Captain Teapot", "Pancake Wizard", "Sock Dragon", "Grumpy Toaster", "Professor Noodle"] as const;
/** Numbers people say, in buttons. */
export const PRICES = ["twelve", "twenty", "thirty", "forty-five", "sixty", "seventy-five"] as const;

export interface Round { scene: Scene; cards: readonly [string, string]; prices: readonly [string, string] }
/** Another one than the last few. `seen` is what has been played since the page was opened. */
export function deal(seen: readonly string[] = [], random: () => number = Math.random): Round {
  const pick = <T,>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const last = new Set(seen.slice(-(SCENES.length - 1))), scene = pick(SCENES.filter((s) => !last.has(s.id)));
  const card = pick(CARDS), price = pick(PRICES);
  return { scene, cards: [card, pick(CARDS.filter((c) => c !== card))], prices: [price, pick(PRICES.filter((p) => p !== price))] };
}
/** The round's cards and numbers put into a line. */
export function fill(line: string, { cards: [x, y], prices: [n, m] }: Pick<Round, "cards" | "prices">): string {
  const words: Record<string, string> = { the: the(x), a: a(x), the2: the(y), a2: a(y), n: `${n} buttons`, m: `${m} buttons` };
  return line.replace(/\{(\w+)\}/g, (_, key: string) => {
    const word = words[key.toLowerCase()];
    return /^[A-Z]/.test(key) ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  });
}
