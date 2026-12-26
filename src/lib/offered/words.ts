// What the vendor reads. The person who offers the card may read along, so nothing here praises, warns, or says what to pay or do.
import { FEWEST } from "./few";
import { shapeWord, type OfferAnswer, type OwnOne, type Shape } from "./match";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The one sentence. A few people or nobody at all is the same words, and no number: with two different ones, "nobody" would give the few away. */
export function sumUp(a: Pick<OfferAnswer, "people" | "tables" | "early">): string {
  const who = a.early ? "people who are coming" : "people here", n = a.tables.n, see = a.tables.see ?? 0;
  const have = n ? count(n, "other table has one", "other tables have one") : see ? `${see === 1 ? "one other table shows" : `${see} other tables show`} one, not for sale` : "no other table lists one";
  if (a.people === null) return `${have[0].toUpperCase()}${have.slice(1)}.`;
  if (a.people >= FEWEST) return `${a.people} or more ${who} look for it, and ${have}.`;
  if (a.early) return `Hardly anybody who is coming has said that they look for it, and ${have}.`;
  return `Hardly anybody here has said that they look for it, and ${have}.`;
}
/** Under it, when there is no number: what that means, so that it does not read as a bad card. */
export const FEW_NOTE = `Fewer than ${FEWEST} people, or nobody. Most people in the hall never tell ShowSwap what they look for.`;
export const FEW_EARLY = `Fewer than ${FEWEST} people, or nobody. Most people who come to a show never tell ShowSwap what they look for.`;
export function likeWords(a: Pick<OfferAnswer, "like">, shape: Shape): string {
  const it = shape.grade ? `one in a slab, like this ${shapeWord(shape)}` : "one that is not graded";
  return a.like === "some" ? `At least ${FEWEST} of them would take ${it}.` : a.like === "few" ? `Fewer than ${FEWEST} of them would take ${it}.` : "";
}
/** "" for a few or nobody: said about every second card, it is only in the way. */
export const nextWords = (next: OfferAnswer["next"]) => (next && next.people >= FEWEST ? `At ${next.name}, your next show, ${next.people} or more people so far.` : "");

const AT: Record<OwnOne["at"], string> = { on_floor: "in your case", behind_case: "behind your case", off_site: "at home", "": "not in this case" };
/** "You have 2: PSA 8 behind your case, NM at home." `box`: where in the vendor's boxes an entry of the case lies. */
export function ownWords(own: readonly OwnOne[], box: (id: number) => string = () => ""): string {
  const each = own.slice(0, 3).map((o) => [o.shape, (o.id && box(o.id)) || AT[o.at]].filter(Boolean).join(", "));
  return own.length ? `You have ${own.length === 1 ? "one" : own.length}: ${each.join("; ")}${own.length > 3 ? `; and ${own.length - 3} more` : ""}.` : "";
}
