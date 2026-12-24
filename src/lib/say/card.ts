// What the coach needs to know about a card at a table (./coach). For the pages on the server and for the copy of the show on the phone:
// everything in it stands on the card's page anyway.
import type { CardLocation, Intent, ShowCardStatus } from "@/lib/types";

export interface SayCard {
  name: string; grader: string; grade: string;
  location: CardLocation; intent: Intent; status: ShowCardStatus;
  /** A hold of the person who reads this: the vendor said yes, or has not answered. */
  hold?: "yes" | "asked";
  /** Goes together with other cards: how many in all. */
  lot?: number;
  /** "10:30": nobody is at the table until about then. */
  away?: string;
  /** Another card at this table that they came for. */
  other?: string;
}
type Seen = Pick<SayCard, "name" | "grader" | "grade" | "location" | "intent" | "status">;
export const sayCard = ({ name, grader, grade, location, intent, status }: Seen, more: Pick<SayCard, "hold" | "lot" | "away" | "other"> = {}): SayCard => ({
  name, grader, grade, location, intent, status,
  ...(more.hold && { hold: more.hold }), ...((more.lot ?? 0) > 1 && { lot: more.lot }), ...(more.away && { away: more.away }), ...(more.other && { other: more.other }),
});

const NEW_DAYS = 14, DAY = 86_400_000;
/** An account from the last two weeks: hardly a show behind it. Whoever has had one for longer finds the coach in the folds. */
export const newHere = (user: { created_at: string } | null, now: number): boolean => !user || now - Date.parse(user.created_at) < NEW_DAYS * DAY;
