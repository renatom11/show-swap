// The name of somebody who deletes their account goes at once, also where it was written into a sentence that somebody else reads: alerts, and with
// them the line on every page and "What now?", why a three-way trade or a group ended, a walk, what somebody bought, a shared day. What people
// typed themselves in a message is theirs and stays. leave-account.test.ts looks through every table for the name.
import { getDb } from "@/lib/db";
import { stirLinks } from "./news";

export const GONE_NAME = "Somebody who left";
const MOST_OTHERS = 200;
const GONE_VENDOR = "a vendor who left";
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** What a person does in our sentences: for a name that is also a word or a card, so that nobody can spoil other people's alerts with theirs. */
const DOES = "says|said|has|is|was|does|can|gave|gives|took|asked|asks|answered|answers|wants|sent|put|joined|came|comes|stopped|would|needs|invites|let|wrote|waits|turned|sells";

/** Puts "Somebody who left" in the place of the name. `others`: longer names with it in them ("Vic" in "Vic’s Cards"). `strict`: only where it is surely a person. */
export function withoutName(text: string, name: string, others: readonly string[] = [], strict = false): string {
  const edge = (s: string) => `(?<![\\p{L}\\p{N}])${escaped(s)}(?![\\p{L}\\p{N}])`;
  const person = strict ? `(?:(?<=\\b(?:with|from|by|ask|of) )${edge(name)}(?=[.,;:?!(]|[’']s |$| [a-z(])|(?<=^|[.?!] )${edge(name)}(?=[’']s | (?:${DOES})\\b))` : edge(name);
  return text.replace(new RegExp([...[...others].sort((a, b) => b.length - a.length).map(edge), `(?<gone>${person})`].join("|"), "gu"), (all: string, ...rest: unknown[]) => {
    const groups = rest.at(-1) as { gone?: string }, at = rest.at(-3) as number;
    return groups.gone === undefined ? all : at === 0 || /[.?!] $/.test(text.slice(0, at)) ? GONE_NAME : GONE_NAME.toLowerCase();
  });
}

/** Call it first, while it is still known which tables and trades were theirs, and what it returns last: ending things tells people of them by name. */
export function forgetName(me: number, name: string): () => void {
  const db = getDb(), all = <T>(sql: string, ...p: (string | number | Record<string, string | number>)[]) => db.prepare(sql).all(...p) as T[];
  // Cards, sets, shows and shops with the name in theirs. Too many of them, one of just that name, or an everyday word: then only where it is surely a person.
  const others = all<{ name: string }>(["users WHERE", "shows WHERE", "cards WHERE"].map((t) => `SELECT name FROM ${t} name <> @name AND instr(name, @name) > 0`).join(" UNION ") + ` UNION SELECT set_name FROM cards WHERE set_name <> @name AND instr(set_name, @name) > 0 LIMIT ${MOST_OTHERS}`, { name }).map((r) => r.name);
  const low = name.toLowerCase(), strict = low === name || others.length === MOST_OTHERS || all("SELECT 1 FROM cards WHERE name = @name OR set_name = @name UNION SELECT 1 FROM shows WHERE name = @name UNION SELECT 1 FROM notifications WHERE instr(' ' || text || ' ', ' ' || @low || ' ') > 0", { name, low }).length > 0;
  const clean = (text: string) => withoutName(text, name, others, strict);

  const mine = "SELECT id FROM show_vendors WHERE user_id = ?";
  db.prepare(`UPDATE walk_seen SET vendor = ? WHERE show_vendor_id IN (${mine})`).run(GONE_VENDOR, me);
  db.prepare(`UPDATE bought SET vendor = ? WHERE show_vendor_id IN (${mine})`).run(GONE_VENDOR, me);
  db.prepare(`DELETE FROM link_pictures WHERE show_vendor_id IN (${mine})`).run(me);
  for (const [table, theirs] of [
    ["loops", "SELECT loop_id FROM loop_legs WHERE giver_id = @me"],
    ["lot_splits", `SELECT split_id FROM lot_split_people WHERE user_id = @me UNION SELECT s.id FROM lot_splits s JOIN lots l ON l.id = s.lot_id WHERE l.show_vendor_id IN (${mine.replace("?", "@me")})`],
  ]) for (const r of all<{ id: number; text: string }>(`SELECT id, ended_text AS text FROM ${table} WHERE ended_text <> '' AND id IN (${theirs})`, { me })) db.prepare(`UPDATE ${table} SET ended_text = ? WHERE id = ?`).run(withoutName(r.text, name), r.id);
  for (const r of all<{ id: number; doc: string; named: string }>("SELECT id, doc, named FROM day_shares WHERE user_id <> ? AND EXISTS (SELECT 1 FROM json_each(named) n, json_each(n.value) v WHERE v.value = ?)", me, me)) {
    // The public page shows only names of tables that are there. This is what lies under it, and the preview was drawn with it.
    const named = JSON.parse(r.named) as Record<string, number[]>, was = Object.keys(named).filter((k) => named[k].every((id) => id === me));
    const doc = JSON.stringify(JSON.parse(r.doc), (key, v: unknown) => ((key === "from" || key === "name") && was.includes(v as string) ? "" : v));
    for (const k of was) delete named[k];
    db.prepare("UPDATE day_shares SET doc = ?, named = ?, picture = '' WHERE id = ?").run(doc, JSON.stringify(named), r.id);
  }
  return () => {
    // Somebody else goes by the same name: then only what is surely about this one.
    const twin = all("SELECT 1 FROM users WHERE id <> ? AND name = ?", me, name).length > 0;
    for (const n of all<{ id: number; text: string; href: string }>("SELECT id, text, href FROM notifications WHERE instr(text, ?) > 0", name)) {
      const thread = Number(/^\/inbox\/(\d+)/.exec(n.href)?.[1] ?? 0), who = thread ? all<{ a: number; b: number }>("SELECT starter_id AS a, vendor_id AS b FROM threads WHERE id = ?", thread)[0] : undefined;
      if (who ? who.a !== me && who.b !== me : twin) continue;
      const text = clean(n.text);
      if (text !== n.text) db.prepare("UPDATE notifications SET text = ? WHERE id = ?").run(text, n.id);
    }
    // Answers that are only kept to be faster, made again when somebody asks.
    db.prepare("DELETE FROM kept_answers WHERE key IN (SELECT key FROM kept_answers WHERE instr(value, ?) > 0)").run(JSON.stringify(name).slice(1, -1));
    stirLinks();
  };
}
