// What a vendor writes where visitors read it is about their own table (src/lib/look-alike.ts says when a line is about another one). The line
// of a table may not name another vendor of the show. A profile and the name of an account go along to every show, so there only what is plainly
// said about somebody counts. Asked when it is written: a line that stood there before a vendor came stays.
import { getDb } from "@/lib/db";
import { showPhase } from "@/lib/format";
import { speaksOf, type About, type Hall } from "@/lib/look-alike";
import type { Show } from "@/lib/types";
import { ValidationError } from "./errors";
import { getShowMap } from "./maps";
import { onCards } from "./vouch";

const hallOf = (showId: number, userId: number, booth: string, name: string): Hall => ({
  name, booth, labels: getShowMap(showId)?.booths.map((b) => b.label) ?? [],
  // Not from the cases (./sheets): whoever joins has just changed those, and they hold every card.
  others: getDb().prepare("SELECT u.name, sv.booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' AND sv.user_id <> ?").all(showId, userId) as { name: string; booth: string }[],
});
const why = (a: About, where: string) =>
  a.kind === "name" ? `Write about your own table. ${a.what} is another vendor at ${where}` : `Write about your own table. ${a.what} is another table at ${where}. If you mean a card, write “card ${a.what}”`;
const personOf = (userId: number) => getDb().prepare("SELECT name, bio FROM users WHERE id = ?").get(userId) as { name: string; bio: string };

/** A line of their table at one show. `booth`: the number they have, or are about to have. */
export function assertOwnLine(userId: number, showId: number, booth: string, line: string): void {
  if (!line.trim() && booth.trim().length < 4) return;
  const hall = hallOf(showId, userId, booth, personOf(userId).name);
  // The field for the number can hold words too. Two vendors at one table both write its number, so only what is said about somebody counts.
  const about = speaksOf(line, hall, true, onCards) ?? speaksOf(booth.replace(/\b(?:at|booths?|tables?|stands?)\b/gi, " "), { ...hall, booth: "" }, false, onCards);
  if (about) throw new ValidationError(why(about, "this show"));
}
/** Before a table is public: the name and the profile that come with it. */
export function assertOwnProfile(userId: number, showId: number, booth: string): void {
  const { name, bio } = personOf(userId);
  const about = said(hallOf(showId, userId, booth, name), name, bio);
  if (about) throw new ValidationError(`${why(about, "this show")}. It is in your name or your profile. Change it under Account, then join`);
}
const said = (hall: Hall, name: string, bio: string) => speaksOf(name, { ...hall, name: "" }, false, onCards) ?? speaksOf(bio, hall, false, onCards);
/** Words that show at every table of theirs: at the shows that are not over. */
export function assertOwnWords(userId: number, { name, words }: { name?: string; words: string }): void {
  if (name === undefined && !words.trim()) return;
  const tables = getDb().prepare("SELECT s.id, s.name, s.starts_on, s.ends_on, s.timezone, sv.booth FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND s.removed_at = ''").all(userId) as (Pick<Show, "id" | "name" | "starts_on" | "ends_on" | "timezone"> & { booth: string })[];
  for (const t of tables) {
    if (showPhase(t) === "past") continue;
    const about = said(hallOf(t.id, userId, t.booth, name ?? personOf(userId).name), name ?? "", words);
    if (about) throw new ValidationError(why(about, t.name));
  }
}
