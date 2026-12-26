// "I can't hear you call": who reads it, when, and that nothing of it is left.
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Told } from "@/lib/line/words";
import {
  addCardsToCase, answerLine, callNumber, createShow, getRegistration, getVendor, helpAct, helpingNow, joinHelp, lineAt, listForVendor, listNotifications, listThreads, myHelp, myLine, myTableLine, numberCame, openHelp, organizerDesk,
  registerForShow, requestReservation, getCase, saveImport, sayUnheard, setNumbers, setShowHours, sweepLines, tableLine, takeNumber,
} from "@/lib/data";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { freshDb, imported, makeUser } from "./testkit";

const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`);
const later = (min: number) => { vi.setSystemTime(Date.now() + min * 60_000); };
let org: User, vault: User, ruth: User, dana: User, eli: User, show: Show, table: number, help: number, n = 0;
const mine = (u = ruth) => myLine(u.id, show).numbers.find((x) => x.table === table);
const say = (what: Told) => answerLine(ruth.id, mine()!.id, what);
const free = (k: number) => { later(1); callNumber(vault.id, show.id, { n: k, tap: `t${n++}`, ageMs: 0 }); };
const line = () => tableLine(table, show), ofHelper = () => helpingNow(eli.id, show.id).line;
const left = () => (getDb().prepare("SELECT COUNT(*) AS n FROM line_places WHERE unheard <> 0").get() as { n: number }).n;
/** Everything that is stored, whatever the table. */
const stored = () => (getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%'").all() as { name: string }[]).map(({ name }) => `${name}: ${JSON.stringify(getDb().prepare(`SELECT * FROM "${name}"`).all())}`).join("\n");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T("13:00") });
  freshDb();
  [org, vault, ruth, dana, eli] = ["Org", "Vault", "Ruth", "Dana", "Eli"].map((x) => makeUser(x));
  show = createShow(org.id, { name: "Big Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(org.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);
  registerForShow(vault.id, show.id, "A3");
  addCardsToCase(vault.id, show.id, saveImport(vault.id, "generic", [imported({ name: "Gengar" })]).cardIds);
  table = getRegistration(vault.id, show.id)!.id;
  openHelp(vault.id, show.id); joinHelp(eli.id, show.id, myHelp(vault.id, show.id)!.code!.code);
  help = myHelp(vault.id, show.id)!.helpers[0].id;
});
afterEach(() => { vi.useRealTimers(); });

it("is read by the vendor and a helper at the call, not before and not after the number is here", () => {
  takeNumber(ruth.id, table); takeNumber(dana.id, table);
  const before = JSON.stringify(line());
  sayUnheard(ruth.id, mine()!.id, true);
  expect(mine()?.unheard).toBe(true);
  // While the number waits, the table's own answer is the same to the letter.
  for (const l of [line(), ofHelper(), myTableLine(vault.id, show)]) expect(JSON.stringify(l)).toBe(before);
  free(1);
  for (const l of [line(), ofHelper(), myTableLine(vault.id, show)]) expect(l!.called).toMatchObject([{ n: 1, unheard: true }]);
  expect(JSON.stringify(line())).not.toMatch(/Ruth/);
  free(2); expect(line()!.called.map((c) => "unheard" in c)).toEqual([true, false]);
  helpAct(eli.id, { help, act: "line", ref: 1, say: "came", sure: false, tap: "h", ageMs: 0 });
  expect(JSON.stringify([line(), ofHelper()])).not.toContain("unheard");
  expect(left()).toBe(0);
});
it("can be taken off again, twice is the same as once, and it is only for their own number", () => {
  takeNumber(ruth.id, table); const id = mine()!.id;
  sayUnheard(ruth.id, id, true); sayUnheard(ruth.id, id, true); sayUnheard(ruth.id, id, false);
  expect(mine()!.unheard).toBeUndefined(); expect(left()).toBe(0);
  expect(() => sayUnheard(dana.id, id, true)).toThrow(/not there/);
  expect(() => sayUnheard(vault.id, id, true)).toThrow(/not there/);
});
it.each<[string, () => void]>([
  ["served", () => { free(1); numberCame(vault.id, show.id, 1); }],
  ["done by themselves", () => { free(1); say("done"); }],
  ["given up", () => say("leave")],
  ["passed", () => { free(1); later(8); line(); expect(mine()?.state).toBe("passed"); }],
  ["sent away", () => setNumbers(vault.id, show.id, false)],
  ["nobody calls", () => { later(40); line(); }],
  ["closed", () => { vi.setSystemTime(T("17:01")); line(); }],
  ["another day begins", () => { vi.setSystemTime(T("12:00", 2)); takeNumber(dana.id, table); }],
  ["nobody looks at the line any more", () => { vi.setSystemTime(T("12:30", 2)); sweepLines(); }],
])("is deleted with the number: %s", (_, over) => {
  takeNumber(ruth.id, table); sayUnheard(ruth.id, mine()!.id, true); expect(left()).toBe(1);
  over();
  expect(left()).toBe(0);
});
it("moves nobody ahead and keeps no place longer", () => {
  takeNumber(dana.id, table); takeNumber(ruth.id, table);
  const { before, about } = mine()!;
  sayUnheard(ruth.id, mine()!.id, true);
  expect(mine()).toMatchObject({ before, about });
  free(1); free(2);
  const [a, b] = (getDb().prepare("SELECT called_at, keep_until FROM line_places ORDER BY number").all() as { called_at: string; keep_until: string }[]).map((r) => Date.parse(r.keep_until) - Date.parse(r.called_at));
  expect(b).toBe(a);
});
it("is in one column and nowhere else: not with their account, a hold, a message or an alert, and the organizer and others read nothing", () => {
  takeNumber(ruth.id, table);
  requestReservation(ruth.id, getCase(table)[0].show_card_id, "");
  const all = () => ({ profile: getVendor(table), holds: listForVendor(vault.id, { showId: show.id }), threads: listThreads(vault.id), alerts: [vault, ruth, org].map((u) => listNotifications(u.id)), desk: organizerDesk(org.id, show.id) });
  const was = JSON.stringify(all()), store = stored();
  sayUnheard(ruth.id, mine()!.id, true);
  expect(JSON.stringify(all())).toBe(was);
  // Beside the number itself only the line's own version and when it is looked at next have moved.
  const changed = stored().split("\n").filter((t) => !store.split("\n").includes(t)).map((t) => t.split(":")[0]);
  expect(changed.sort()).toEqual(["line_places", "table_lines"]);
  free(1);
  for (const who of [dana.id, org.id, null]) expect(JSON.stringify([lineAt(who, show, getRegistration(vault.id, show.id)!), who && myLine(who, show), who && myTableLine(who, show), who && helpingNow(who, show.id)])).not.toContain("unheard");
  expect(JSON.stringify([organizerDesk(org.id, show.id), getVendor(table), listForVendor(vault.id, { showId: show.id }), listNotifications(vault.id), listNotifications(ruth.id)])).not.toMatch(/unheard|hear/);
});
it("is known to no other code: no download, no page of the organizer, no count", () => {
  // It has a word of its own there: holds the vendor has not answered.
  const HOLDS = "app/reservations/page.tsx";
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && f !== HOLDS && /unheard/i.test(readFileSync(`src/${f}`, "utf8")));
  expect(files.sort()).toEqual([
    "app/shows/[slug]/live/route.ts", "components/line/LineBar.tsx", "components/line/LineHere.tsx", "components/line/TableLine.tsx", "components/line/Unheard.tsx", "components/line/kept.ts", "components/line/unheardDay.ts",
    "lib/data/index.ts", "lib/data/line.ts", "lib/data/ring-now.ts", "lib/db/schema.ts", "lib/db/setup.ts", "lib/line/hears.ts", "lib/line/words.ts", "lib/ring/when.ts", "lib/ring/words.ts",
  ]);
});
