// What the copy of the show on this phone can say about a card, while there is no signal: which tables have one, and the figure it was saved
// with. Who looks for it is never on a phone.
import { cardSetLine } from "@/components/format";
import { meantInPocket, searchPocket } from "@/lib/pocket/find";
import type { PocketShow } from "@/lib/pocket/format";
import type { Asked } from "./ask";
import { NONE, NO_OFFER, isSaid, isSame, likeIt, otherTables, ownHere, readOffer, saysAsMuch, shapeWord, whichCard, type OfferAnswer } from "./match";

/** `skip`: tables of people this vendor has blocked. */
export function offerFromCopy(show: PocketShow, me: number, ask: Asked, skip: readonly number[] = []): OfferAnswer {
  const { words: typed, shape: said } = readOffer(ask.text), shape = ask.shape && isSaid(ask.shape) ? ask.shape : said;
  const find = (q: string) => searchPocket(show, { q }).filter((c) => !skip.includes(c.show_vendor_id));
  const out: OfferAnswer = { ...NO_OFFER, q: typed, people: null };
  if (!typed) return out;
  let words = typed, found = find(words);
  const meant = found.length || ask.of === NONE ? null : meantInPocket(show, words);
  if (meant?.found && !meant.odd) { words = out.meant = meant.q; found = find(words); }
  const which = whichCard(found, words, ask.of), card = which.card;
  if (!card && which.picks.length) return { ...out, picks: which.picks, more: which.more };
  if (!card) return { ...out, card: { of: 0, name: words, line: "" } };
  const same = found.filter((c) => isSame(c, card)), priced = likeIt(same, shape).find((c) => c.value && c.value.source !== "import");
  return {
    ...out, card: saysAsMuch(words, card) ? { of: 0, name: words, line: "" } : { of: card.show_card_id, name: card.name, line: cardSetLine(card) }, tables: otherTables(same, me), own: ownHere(same, me),
    market: priced ? {
      for: shapeWord(priced) === shapeWord(shape) ? "" : shapeWord(priced) || "one that is not graded",
      quotes: [{ card_id: 0, source: priced.value!.source, cents: priced.value!.cents, basis: "From the copy on this phone", url: "", fetched_at: `${priced.value!.day}T12:00:00.000Z` }],
    } : null,
  };
}
