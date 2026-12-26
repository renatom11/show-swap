// Read by ./words.test.ts, which looks for a kind of alert that nobody has thought about yet. README.md says the same in fewer words.

/**
 * Every kind of alert there is under the bell (KIND_LABEL in src/app/alerts/page.tsx), and whether it rings. It rings only when somebody has
 * to walk or answer now, at the show, and nobody else can. Holds and messages have no alert of their own there; they ring by themselves.
 */
export const BELL_RINGS: Record<string, { rings: boolean; why: string }> = {
  line: { rings: true, why: "the place is only kept for a few minutes" },
  hold: { rings: true, why: "they may be walking there for a card that is not kept any more" },
  "not-coming": { rings: false, why: "for the vendor: the card is behind their table and is free again, and nobody has to walk" },
  want: { rings: false, why: "many cards match a want, and most are still there in an hour" },
  bring: { rings: false, why: "about what to pack at home" },
  loop: { rings: false, why: "three people have to agree, over days" },
  handover: { rings: false, why: "the card is in their hand already" },
  trade: { rings: false, why: "the steps of a trade are messages too, and those ring" },
  "last-call": { rings: false, why: "for many people at once. A card kept for somebody can’t be on last call; doors that close on a hold ring by themselves" },
  eyes: { rings: false, why: "whoever asked is often not at the show" },
  photo: { rings: false, why: "asked from anywhere, and My case shows it when the vendor looks" },
  lot: { rings: false, why: "a group decides, and it can wait" },
  away: { rings: false, why: "a break is over in minutes, and a card on hold stays held, also at a table that is not here today" },
  desk: { rings: false, why: "for the owner of the site" },
  worth: { rings: false, why: "nothing to walk to" },
  missing: { rings: false, why: "a slab that is missing is looked for over weeks" },
  sent: { rings: false, why: "the person comes to the table by themselves" },
  night: { rings: false, why: "a trade night has a big screen and a clock of its own" },
  sell: { rings: false, why: "asked before the show" },
  "got-away": { rings: false, why: "another copy is not a promise" },
  invite: { rings: false, why: "before the show" },
  along: { rings: false, why: "a friend’s list; the screen is open while they use it" },
  account: { rings: false, why: "another phone: whoever let it in has theirs in the hand. A new password: the phones it could ring were signed out by it. The rest can wait" },
  lent: { rings: false, why: "a card in somebody else’s case. That it was sold, and doors that close while it is there, ring by themselves" },
  meet: { rings: true, why: "friends who hunt together: they have to be somewhere else at another time, and each looks around with the phone in a pocket" },
  organizer: { rings: false, why: "new dates, a corrected table number or a note to all tables: My case says it too when the vendor looks, and nobody has to walk. The word to everybody rings by itself, only for whoever ticked that" },
  moved: { rings: false, why: "many can have one table on their walk. For a card that is kept there, or a number in its line, it rings by itself while the doors are open" },
  helper: { rings: false, why: "whoever helps stands at the table and has it open" },
};

