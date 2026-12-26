// What people call the boxes they dig through. The one list of such words: the search ("monster box" lists the tables with boxes) and a pasted
// list of a vendor's own ("4 monster boxes" is no card) both read it.

/** Said of what a card in it costs, more or less. */
const CHEAP = "dollar|quarter|dime|nickel|penny|bargain|bulk|cheap";
/** What sort of box it is. */
const SORT = "monster|shoe|long|row|commons?";
/** For a line on a list, before "box", "bin" or "binder". "White box" and "card box" are boxes there, and no question for all tables in a search. */
export const BOX_KINDS = `${CHEAP}|${SORT}|white|cards?`;

/** Only as a search, where nothing else stands beside them: "value box" on a list is a sealed product. */
const ASKED = `${CHEAP}|${SORT}|buck|discount|value|junk|storage|digging|dig|rummage`;
const SUM = String.raw`\$ ?\d+|\d+ ?\$|\d+ ?(?:dollars?|bucks?|cents?|¢|c)|(?:one|two|five|ten) (?:dollars?|bucks?)|1`;
const HOLDER = "(?:box(?:es)?|boxs|bins?)", ROWS = "(?:[1-9]|one|two|three|four|five|six) rows?";
const BOXES = new RegExp(`^(?:(?:any|the|an?|some) )?(?:${[
  `(?:(?:${SUM}|${ASKED})(?: (?:${ASKED}|white|cards?|cardboard))?|${ROWS}(?: (?:${SORT}|storage|cards?|cardboard))?|\\d+k?(?: count| ct)|\\d+k) ${HOLDER}(?: to dig(?: (?:through|in))?)?`,
  "shoebox(?:es)?", ROWS, "box(?:es)? to dig(?: (?:through|in))?", "box(?:es)? of (?:commons?|bulk)", "bulk(?: (?:cards?|commons?|lots?))?", "commons?(?: (?:cards?|and uncommons?))?",
].join("|")})$`);
/** "Dollar box", "monster boxes", "long box", "5 row", "bulk": they want to dig, and any box here will do. The whole search, so "Monster Reborn" and "Bulk Up" are cards. */
export const asksForBoxes = (q: string): boolean => BOXES.test(q.normalize("NFKC").toLowerCase().replace(/['’.!?]/g, "").replace(/[-\u2010-\u2015_\s]+/g, " ").trim());
