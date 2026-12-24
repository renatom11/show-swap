// "Send your list along": what somebody at home and the friend at the show read about one card. Used by the pages and by the saved walk.

/** What the friend said (look: nothing yet), and what came back. off: the want is paused or gone. */
export type CarriedState = "look" | "asked" | "yes" | "declined" | "call" | "no" | "got" | "off";
/** One friend a card is for, on the walk of whoever looks for it. */
export interface Carried { list: number; /** 0: nothing said about it yet. */ row: number; name: string; /** The words of the want. */ want: string; state: CarriedState; /** Marked sold, or out of the case. */ gone: boolean }

export type AlongSays = "ask" | "no" | "got" | "undo";
export type AlongReply = "yes" | "no" | "call";
/** What a phone sends. `card`: 0 once it has left the case. */
export interface Tell { list: number; row: number; card: number; says: AlongSays }

/** For the one at the show. "" while there is nothing to say. */
export function saidOf({ state, name, gone }: Pick<Carried, "state" | "name" | "gone">): string {
  const sold = gone && (state === "asked" || state === "yes" || state === "call") ? " It is marked sold now." : "";
  switch (state) {
    case "look": return "";
    case "asked": return `${name} has been asked. The answer shows up here.${sold}`;
    case "yes": return `${name} says: yes, get it.${sold}`;
    case "call": return `${name} says: call me.${sold}`;
    case "declined": return `${name} says: no, thanks.`;
    case "no": return `You told ${name}: not this one.`;
    case "got": return `You told ${name} that you got it.`;
    case "off": return `${name} is not looking for this any more.`;
  }
}
/** "Graded 8 or better". "" when any copy will do. */
export function copyWords(w: { form: string; min_grade: number | null }): string {
  if (w.min_grade !== null) return `Graded ${w.min_grade}${w.min_grade < 10 ? " or better" : ""}`;
  return w.form === "graded" ? "Graded only" : w.form === "raw" ? "Raw only" : "";
}
/** "Casey", "Casey and Dee", "Casey, Dee and Sam". */
export const andList = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Above the walk: how much of it is there for friends at home (`only`: for whom). "" when nothing is. */
export function forFriendsLine({ only, stops, late, more }: { only: readonly string[]; stops: number; late: boolean; more: number }, total: number): string {
  const who = andList(only);
  return [
    !stops ? "" : stops >= total ? `${stops > 1 ? `All ${stops} stops are` : "This stop is"} there for ${who}.` : `${stops} of your ${total} stops ${stops > 1 ? "are" : "is"} there for ${who}${late ? ", after your own" : ""}.`,
    more ? `${more} more ${more > 1 ? "tables have" : "table has"} a card for ${stops ? "them" : "a friend"}: ${more > 1 ? "they come" : "it comes"} in as you finish these.` : "",
  ].filter(Boolean).join(" ");
}
