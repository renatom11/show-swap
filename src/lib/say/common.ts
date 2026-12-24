// The few sentences that more than one page puts in somebody's mouth: the coach (./coach), "Trade up" and "Found a box of cards?".
// One wording for one thing: somebody who read it on one page meets the same words on the next.

/** Above a sentence to say out loud. */
export const YOU_COULD_SAY = "You could say";
/** The way out of every conversation at a table. */
export const LEAVE = "Thanks, let me think about it.";

const list = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
/** "an Umbreon", "a Unicorn", "The One Ring": a name that brings its own article keeps it. */
export const a = (name: string) => (/^(the|a|an)\s/i.test(name) ? name : `${/^(?:[aeio](?!ne\b)|u(?!ni))/i.test(name) && !/^eu/i.test(name) ? "an" : "a"} ${name}`);
export const the = (name: string) => (/^(the|a|an)\s/i.test(name) ? name : `the ${name}`);

/** Cards of one's own for a card on the table. Not a word about what comes after. */
export const offerTrade = (give: readonly string[], get: string) => `Hi, I have ${list(give.map(a))}. Would you trade your ${get} for ${give.length === 1 ? "it" : "them"}?`;
