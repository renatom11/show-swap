// When a phone rings, for people: the list in Alerts under "When does it ring?" and the short one on /who-sees-what. ./words.test.ts compares it with
// everything that is ever said on a locked screen (SAID in ./words.ts), so "nothing else" stays true.
import type { SAID } from "./words";

type Kind = Exclude<keyof typeof SAID, "trying">;
/** `ticked`: only where its owner asked for it as well. */
export const RINGS_WHEN: readonly { when: string; said: readonly Kind[]; ticked?: true }[] = [
  { when: "You are next, or it is your turn. Or the numbers at that table have ended, or are back.", said: ["turn", "next", "nextUnheard", "nextFirst", "lineOver", "lineBack"] },
  { when: "A table has moved to another booth, and it keeps a card for you or you have a number there.", said: ["moved"] },
  { when: "Somebody answers your hold, or a hold of yours has ended.", said: ["yes", "no", "ended", "gone"] },
  { when: "You have a table: somebody asks you for a hold, or takes the first number.", said: ["asks", "asksMany", "table"] },
  { when: "Somebody writes to you about a show.", said: ["message"] },
  { when: "Somebody in your group sets, changes or calls off where you meet.", said: ["meet", "meetLater", "meetOff"] },
  { when: "The doors are about to close, and a card is still kept for you or a card of yours is still in somebody’s case.", said: ["closing", "collect"] },
  { when: "A card of yours was sold from somebody else’s case.", said: ["lentSold"] },
  { when: "The organizer writes to everybody. Only if you ticked that.", said: ["word"], ticked: true },
];
export const RINGS_SHORT = "Your turn at a table, a table you are going to that has moved, holds, new messages and where your group meets.";
