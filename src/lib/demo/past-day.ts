// A show that is over, for "Your day at the show" (./seed.ts, piece "past-day"): the live demo show never closes, so there would be
// no day to look back on. The attendee had a lot going on, another attendee came for one card, and the vendor had a crowd.
import { createShow, saveShowMap, setShowHours, registerForShow } from "@/lib/data";
import { addRows, type FloorMap } from "@/lib/floormap";
import type { ImportedCard } from "@/lib/importers/types";
import type { Show } from "@/lib/types";
import { day, type Demo, SHOW_TIMEZONE } from "./kit";
import { getDb } from "@/lib/db";

export const PAST_SHOW = { name: "Flint Card Show", start: -13, end: -12 };

/** A smaller hall than the live show's: five rows, the doors on the left. */
function hall(): FloorMap {
  const front: FloorMap = { cols: 17, rows: 13, booths: [], landmarks: [{ kind: "food", x: 12, y: 0, w: 4, h: 2 }] };
  const rows = addRows(front, { from: "A", to: "F", perRow: 14, aisleEvery: 2, gapEvery: 7, twoDigits: true, direction: "across" });
  return { ...rows, landmarks: [...rows.landmarks, { kind: "entrance", x: 0, y: rows.rows - 1, w: 4, h: 1 }] };
}

type Pick = [name: string, set: string, number: string, year: number, variant: string, category?: string];
const card = ([name, set_name, card_number, year, variant, category = "Pokemon"]: Pick, intent: ImportedCard["intent"]): ImportedCard => ({
  name, set_name, card_number, year, variant, category, condition: "NM", grader: "", grade: "", cert_number: "", quantity: 1,
  market_cents: null, image_url: "", notes: "", intent, external_id: "", dedupe_key: `demo-past-day:${set_name}:${card_number}`,
});

const TABLES: { user: string; booth: string; blurb: string; cards: Pick[] }[] = [
  { user: "vintage", booth: "C04", blurb: "Neo and e-Series, and one gold star to look at.", cards: [
    ["Ledian", "Neo Discovery", "7/75", 2001, "Holo"], ["Yanma", "Neo Discovery", "17/75", 2001, "Holo"], ["Wigglytuff", "Aquapolis", "38/147", 2003, "Reverse Holo"], ["Houndour", "Neo Revelation", "38/64", 2001, "1st Edition"]] },
  { user: "modern", booth: "A09", blurb: "Alt arts, and a table for trades.", cards: [
    ["Gardevoir ex", "Scarlet & Violet", "245/198", 2023, "Special Illustration Rare"], ["Miraidon ex", "Scarlet & Violet", "244/198", 2023, "Special Illustration Rare"]] },
  { user: "hoops", booth: "F12", blurb: "Pistons, Pistons, Pistons.", cards: [["Jaden Ivey", "Prizm", "249", 2022, "Silver", "Basketball"], ["Ausar Thompson", "Prizm", "270", 2023, "Silver", "Basketball"]] },
  { user: "gridiron", booth: "E02", blurb: "Score, Topps and Bowman.", cards: [["Herman Moore", "Topps Stadium Club", "94", 1991, "Rookie", "Football"], ["Chris Spielman", "Topps", "61", 1989, "Rookie", "Football"]] },
];

/** All of it or none: half a day would tell another story. */
export function pastDay(d: Demo): void {
  d.step(() => weekend(d));
}
function weekend(d: Demo): void {
  const db = d.db;
  const organizer = d.user("organizer"), fan = d.user("fan"), sam = d.user("sam"), vintage = d.user("vintage"), modern = d.user("modern"), gridiron = d.user("gridiron");
  if (d.has("SELECT 1 FROM shows WHERE organizer_id = ? AND name = ?", organizer, PAST_SHOW.name)) return;
  const show = createShow(organizer, {
    name: PAST_SHOW.name, venue: "Dort Financial Center", city: "Flint", region: "MI", starts_on: day(PAST_SHOW.start), ends_on: day(PAST_SHOW.end), timezone: SHOW_TIMEZONE,
    description: "Eighty tables over two days, and free parking.",
  });
  saveShowMap(organizer, show.id, hall());
  setShowHours(organizer, show.id, [{ opens: 600, closes: 1020 }, { opens: 600, closes: 960 }]);
  const run = (sql: string, ...args: (string | number | null)[]) => Number(db.prepare(sql).run(...args).lastInsertRowid);
  /** Minutes after ten in the morning, on the first or second day. Eastern time is four or five hours behind: ten there is then ten or eleven, and either is in opening hours. */
  const at = (which: 0 | 1 | -1, minutes: number) => new Date(Date.parse(`${day(PAST_SHOW.start + which)}T15:00:00Z`) + minutes * 60_000).toISOString();
  for (const t of TABLES) {
    const user = d.user(t.user);
    registerForShow(user, show.id, t.booth, t.blurb);
    d.put(user, show.id, d.cards(user, "manual", t.cards.map((c) => card(c, "sale_or_trade"))), "on_floor");
  }
  const inCase = (vendor: number, c: ImportedCard) => {
    const [id] = d.cards(vendor, "manual", [c]);
    d.put(vendor, show.id, [id], "on_floor");
    return { id, entry: (db.prepare("SELECT sc.id FROM show_cards sc JOIN show_vendors v ON v.id = sc.show_vendor_id WHERE sc.card_id = ? AND v.show_id = ?").get(id, show.id) as { id: number }).id };
  };
  const gone = (entry: number, status: "sold" | "traded", when: string) => run("UPDATE show_cards SET status = ?, updated_at = ? WHERE id = ?", status, when, entry);
  /** Bought at the table, by the code on the vendor's phone. */
  const taken = (from: number, name: string, booth: string, mine: number, when: string) => {
    run(`INSERT INTO handovers (from_id, to_id, new_card_id, show_id, status, title, show_name, booth, from_name, sold_at, done_at, created_at)
         SELECT ?, ?, c.id, ?, 'done', c.name, ?, ?, ?, ?, ?, ? FROM cards c WHERE c.id = ?`, from, fan, show.id, show.name, booth, name, when, when, when, mine);
    run("UPDATE cards SET created_at = ? WHERE id = ?", when, mine);
  };
  // They had their collection here before the show.
  run("UPDATE cards SET created_at = ? WHERE owner_id = ? AND created_at > ?", at(0, -40 * 1440), fan, at(0, -1440));

  // ---- The attendee's Saturday: in at the front, four tables, a trade that took three people, two pockets of Base Set.
  const espeon = inCase(vintage, card(["Espeon", "POP Series 5", "16/17", 2007, "Gold Star"], "pc"));
  const stamp = (who: number, minutes: number, which: 0 | 1 = 0) =>
    run(`INSERT INTO stamps (user_id, show_id, card_id, vendor_id, seen_at, show_name, vendor_name, booth, name, category, set_name, card_number, year, variant)
         VALUES (?, ?, ?, ?, ?, ?, 'Vintage Vault', 'C04', 'Espeon', 'Pokemon', 'POP Series 5', '16/17', 2007, 'Gold Star')`, who, show.id, espeon.id, vintage, at(which, minutes), show.name);
  taken(gridiron, "Diamond & Gridiron", "E02", d.own("fan", "Beedrill", "Base Set"), at(0, 25));
  stamp(fan, 70);
  const suicune = inCase(vintage, card(["Suicune", "Neo Revelation", "14/64", 2001, "Holo 1st Edition"], "for_trade"));
  const [mine] = d.cards(fan, "manual", [card(["Suicune", "Neo Revelation", "14/64", 2001, "Holo 1st Edition"], "pc")]);
  const vault = (db.prepare("SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?").get(show.id, vintage) as { id: number }).id;
  const loop = run("INSERT INTO loops (show_id, key, size, status, host_vendor_id, expires_at, created_at, updated_at) VALUES (?, ?, 3, 'done', ?, ?, ?, ?)", show.id, `demo-past-day:${suicune.id}`, vault, at(0, 0), at(-1, 0), at(0, 130));
  const leg = "INSERT INTO loop_legs (loop_id, pos, giver_id, receiver_id, card_id, from_case, show_card_id, title, answer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'yes')";
  run(leg, loop, 0, vintage, fan, suicune.id, 1, suicune.entry, "Suicune");
  run(leg, loop, 1, fan, d.user("marcus"), null, 0, null, "Dragonite");
  run(leg, loop, 2, d.user("marcus"), vintage, null, 0, null, "Herman Moore");
  gone(suicune.entry, "traded", at(0, 130));
  const filed = (from: number, given: number, kept: number, entry: number, deal: string, title: string, booth: string, name: string, when: string) =>
    run(`INSERT INTO handovers (from_id, to_id, card_id, new_card_id, show_card_id, show_id, deal, status, title, show_name, booth, from_name, sold_at, done_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'done', ?, ?, ?, ?, ?, ?, ?)`, from, fan, given, kept, entry, show.id, deal, title, show.name, booth, name, when, when, when);
  filed(vintage, suicune.id, mine, suicune.entry, `l:${loop}:0`, "Suicune", "C04", "Vintage Vault", at(0, 130));
  taken(modern, "Paldea Pulls", "A09", d.own("fan", "Onix", "Base Set"), at(0, 190));
  const look = db.prepare("SELECT id FROM show_cards WHERE show_vendor_id = (SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?) ORDER BY id").get(show.id, d.user("hoops")) as { id: number };
  const asked = run("INSERT INTO eyes_requests (show_id, show_card_id, vendor_id, asker_id, name, title, items, day, status, looker_id, created_at, updated_at) VALUES (?, ?, ?, ?, 'Jaden Ivey', 'Jaden Ivey, 2022 Prizm', 'corners', ?, 'answered', ?, ?, ?)",
    show.id, look.id, d.user("hoops"), d.user("jo"), day(PAST_SHOW.start), fan, at(0, 60), at(0, 235));
  run("INSERT INTO eyes_answers (request_id, by_id, role, verdicts, created_at) VALUES (?, ?, 'looker', 'corners:good', ?)", asked, fan, at(0, 235));

  // ---- Their Sunday: the one card they had asked for on Friday.
  const umbreon = inCase(modern, card(["Umbreon", "Neo Discovery", "32/75", 2001, "Unlimited"], "sale_or_trade"));
  const [own] = d.cards(fan, "manual", [card(["Umbreon", "Neo Discovery", "32/75", 2001, "Unlimited"], "pc")]);
  const hold = run("INSERT INTO reservations (show_card_id, requester_id, status, outcome, created_at, updated_at) VALUES (?, ?, 'completed', 'sold', ?, ?)", umbreon.entry, fan, at(-1, 120), at(1, 45));
  gone(umbreon.entry, "sold", at(1, 45));
  filed(modern, umbreon.id, own, umbreon.entry, `r:${hold}`, "Umbreon", "A09", "Paldea Pulls", at(1, 45));

  run("UPDATE show_cards SET added_at = ? WHERE show_vendor_id IN (SELECT id FROM show_vendors WHERE show_id = ?)", at(-1, 0), show.id);

  // ---- Another attendee came for one card and stood in front of it. And others came to see it too.
  run("INSERT INTO walk_cards (user_id, show_card_id, saved_at, done_at) VALUES (?, ?, ?, ?)", sam, espeon.entry, at(-1, 300), at(1, 90));
  stamp(sam, 90, 1);
  ["modern", "hoops", "robin", "jo", "marcus", "priya", "dale"].forEach((who, i) => stamp(d.user(who), 40 + i * 31, i > 4 ? 1 : 0));
}

/** Everything about that weekend moves along with the demo shows, or it would soon be too long ago to be of interest. */
export function rollPastDay(live: Show, days: number): void {
  const db = getDb();
  const show = db.prepare("SELECT * FROM shows WHERE organizer_id = ? AND name = ?").get(live.organizer_id, PAST_SHOW.name) as Show | undefined;
  if (!show) return;
  const move = (table: string, columns: string[], where: string) => {
    for (const c of columns) db.prepare(`UPDATE ${table} SET ${c} = strftime('%Y-%m-%dT%H:%M:%fZ', ${c}, ?) WHERE ${c} IS NOT NULL AND ${c} <> '' AND ${where}`).run(`+${days} days`, show.id);
  };
  const cases = "SELECT sc.id FROM show_cards sc JOIN show_vendors v ON v.id = sc.show_vendor_id WHERE v.show_id = ?";
  move("cards", ["created_at"], "id IN (SELECT new_card_id FROM handovers WHERE show_id = ?)");
  move("handovers", ["sold_at", "done_at", "created_at"], "show_id = ?");
  move("stamps", ["seen_at"], "show_id = ?");
  move("loops", ["created_at", "updated_at", "expires_at"], "show_id = ?");
  move("walk_cards", ["saved_at", "done_at"], `show_card_id IN (${cases})`);
  move("reservations", ["created_at", "updated_at"], `show_card_id IN (${cases})`);
  move("show_cards", ["added_at"], `id IN (${cases})`);
  move("show_cards", ["updated_at", "gone_at"], `status IN ('sold','traded') AND id IN (${cases})`);
  move("eyes_answers", ["created_at"], "request_id IN (SELECT id FROM eyes_requests WHERE show_id = ?)");
  move("eyes_requests", ["created_at", "updated_at"], "show_id = ?");
  db.prepare("UPDATE eyes_requests SET day = date(day, ?) WHERE show_id = ?").run(`+${days} days`, show.id);
  // A link somebody switched on is about dates that are not those of the show any more.
  db.prepare("DELETE FROM day_shares WHERE show_id = ?").run(show.id);
  db.prepare("UPDATE shows SET starts_on = date(starts_on, ?), ends_on = date(ends_on, ?) WHERE id = ?").run(`+${days} days`, `+${days} days`, show.id);
}
