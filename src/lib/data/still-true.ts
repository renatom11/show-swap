// "Joe Namath will be at Great Lakes" and "Back again: ..." stand among the alerts of whoever wants the card for as long as the show is not over.
// Its vendor can take the card out, sell it or leave, and come back. So whether it is still so is looked up when the alerts are read, and nothing is written.
import { CARD_BOOTH } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { cardTitle, showPhase } from "@/lib/format";
import type { Card, Notification, Show } from "@/lib/types";

/** The cards of an alert: cards.id@created_at, one or more. The key of "Back again" is made here, so that both ends know it. */
export const backKey = (cards: readonly string[], showId: number, vendorId: number): string => `back:${cards.join(",")}:show:${showId}:by:${vendorId}`;
const ONE = /^want:.+?:show:(\d+):(?:card|here):(\d+@.+)$/, BACK = /^back:(.+?):show:(\d+):/;
export function cardsOfKey(key: string | null): { show: number; cards: string[] } | null {
  const one = key && ONE.exec(key), back = !one && key ? BACK.exec(key) : null;
  return one ? { show: Number(one[1]), cards: [one[2]] } : back ? { show: Number(back[2]), cards: back[1].split(",") } : null;
}
export const areBack = (n: number, live: boolean, show: string, place: string, names: readonly string[]): string =>
  `Back again: ${n} cards you want ${live ? "are" : "will be"} at ${show} with ${place}: ${names.slice(0, NAMED).join(", ")}${n > NAMED ? ` and ${n - NAMED} more` : ""}.`;
const NAMED = 6;

type There = { show: number; card: string; entry: number; reg: number; location: string; booth: string };
/** Where these cards are in a case now and can be had, at these shows. */
export function thereNow(pairs: readonly { show: number; card: string }[]): There[] {
  return getDb().prepare(
    `SELECT sv.show_id AS show, c.id || '@' || c.created_at AS card, sc.id AS entry, sv.id AS reg, sc.location, ${CARD_BOOTH} AS booth
     FROM json_each(?) j CROSS JOIN cards c ON c.id = json_extract(j.value, '$.id') CROSS JOIN show_cards sc ON sc.card_id = c.id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
     WHERE sv.show_id = json_extract(j.value, '$.show') AND sv.removed_at = '' AND sc.status IN ('available','reserved')`,
  ).all(JSON.stringify([...new Map(pairs.map((p) => [`${p.show} ${p.card}`, { show: p.show, id: Number(p.card.split("@")[0]) }])).values()])) as There[];
}
/** A vendor deleted the card and typed it again: it is there, as another row. `lines`: what the alerts say, which has the card and its vendor in it. */
function typedAgain(shows: readonly number[], lines: readonly string[]): (show: number, text: string) => boolean {
  const rows = getDb().prepare(
    `SELECT sv.show_id AS show, u.name AS vendor, c.* FROM show_vendors sv JOIN users u ON u.id = sv.user_id CROSS JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id
     WHERE sv.show_id IN (SELECT value FROM json_each(?)) AND sv.removed_at = '' AND sc.status IN ('available','reserved') AND EXISTS (SELECT 1 FROM json_each(?) t WHERE instr(t.value, c.name) > 0 AND instr(t.value, u.name) > 0)`,
  ).all(JSON.stringify(shows), JSON.stringify(lines)) as (Card & { show: number; vendor: string })[];
  return (show, text) => rows.some((r) => r.show === show && text.replace(/^Back again: /, "").startsWith(`${cardTitle(r)} `) && text.includes(` ${r.vendor}`));
}

export function asItIsNow(rows: Notification[]): Notification[] {
  const about = rows.map((n) => (n.kind === "want" ? cardsOfKey(n.dedupe_key) : null)), ids = [...new Set(about.flatMap((a) => (a ? [a.show] : [])))];
  if (!ids.length) return rows;
  const shows = new Map((getDb().prepare("SELECT * FROM shows WHERE removed_at = '' AND id IN (SELECT value FROM json_each(?))").all(JSON.stringify(ids)) as Show[]).filter((s) => showPhase(s) !== "past").map((s) => [s.id, s]));
  if (!shows.size) return rows;
  const there = new Map(thereNow(about.flatMap((a) => (a && shows.has(a.show) ? a.cards.map((card) => ({ show: a.show, card })) : []))).map((t) => [`${t.show} ${t.card}`, t]));
  /** At home is as good as gone, unless the alert said so from the start. */
  const isThere = (show: number, card: string, text: string) => { const t = there.get(`${show} ${card}`); return t && (t.location !== "off_site" || text.includes(" stays home")) ? t : undefined; };
  const missing = rows.flatMap((n, i) => { const a = about[i]; return a && a.cards.length === 1 && shows.has(a.show) && !isThere(a.show, a.cards[0], n.text) ? [n.text] : []; });
  const again = missing.length ? typedAgain([...shows.keys()], missing) : () => false;
  return rows.map((n, i) => {
    const a = about[i], show = a && shows.get(a.show);
    if (!a || !show) return n;
    const left = a.cards.flatMap((c) => isThere(a.show, c, n.text) ?? []), page = `/shows/${show.slug}`, live = showPhase(show) === "live";
    if (a.cards.length > 1) {
      const out = a.cards.length - left.length;
      if (!left.length) return { ...n, text: `${a.cards.length} cards you want were back at ${show.name}. They are not there any more.`, href: page };
      return { ...n, href: `${page}/vendors/${left[0].reg}`, text: out ? `${n.text} ${out} of them ${out === 1 ? "is" : "are"} not there any more.` : n.text };
    }
    // The page of a show, because the card had gone: now there is a page of the card again.
    // And the table can have another number by now (./moved).
    if (left.length) return { ...n, text: left[0].booth.trim() ? n.text.replace(/, booth [^.]+(?=\.)/, () => `, booth ${left[0].booth.trim()}`) : n.text, href: n.href === page ? `${page}/cards/${left[0].entry}` : n.href };
    const title = /^(?:Back again: )?(.+?) (?:(?:will be|is) at|is listed for) /.exec(n.text)?.[1];
    if (!title || again(show.id, n.text)) return n;
    return { ...n, text: `${title} ${live ? `is not at ${show.name} any more` : `is no longer listed for ${show.name}`}.${/ You want “.+”/.exec(n.text)?.[0].concat(".") ?? ""}` };
  });
}
