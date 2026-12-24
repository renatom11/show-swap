// Phones that wait for each other ask here every few seconds whether anything has moved. They get a version, no names and no cards. One
// address for all of them, because each one more is 3 KB of the Worker:
//   (nothing)          two binders side by side
//   ?of=along          what a friend at the show and somebody at home say about a card
//   ?of=table          a vendor: did somebody come to the table, leave, agree on something, or was sent by another vendor
//   ?of=night[&room]   a trade night: also the time left. Every phone in it, and the big screen
//   ?of=table&at=12    a visitor at that table: has the list on the screen changed
//   ?of=help           somebody who helps at a table; &give=12: the code that hands over a card they marked sold
// What a friend taps at a table for somebody at home comes here too, what a helper taps at theirs, and a number found in a box, and not to a server action, because
// the phone sends a tap without signal again (src/components/outbox.ts).
import { toId } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import type { AlongSays } from "@/lib/along/words";
import { getCurrentUser } from "@/lib/auth";
import { alongNews, binderNews, getShowBySlug, helpAct, helpNews, helpingNews, myTable, nightPulse, sentToMe, tableNews, tableVersion, tablesAt, tellAlong, tickSlot } from "@/lib/data";
import type { HelpAct } from "@/lib/helping/words";
import { readCapped } from "@/lib/body";
import { sameOrigin, siteOrigin } from "@/lib/origin";
import { giveScreen } from "../help/give";

type Props = { params: Promise<{ slug: string }> };
const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
/** Bytes. A tap is a few numbers and a word. */
const MAX_TAP = 5_000;
const count = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : 0);

export async function GET(request: Request, { params }: Props): Promise<Response> {
  const user = await getCurrentUser(), ask = new URL(request.url).searchParams, of = ask.get("of"), at = ask.get("at");
  if (!user) return answer({ v: "", left: 0, round: 0 });
  if (!of) return answer({ v: binderNews(user.id) });
  if (of === "table" && at !== null) return answer({ v: tableVersion([myTable(user.id, toId(at) ?? 0)]) });
  const show = getShowBySlug((await params).slug);
  const give = of === "help" && show && toId(ask.get("give"));
  if (give) {
    try { return answer(giveScreen(user.id, show.id, give, siteOrigin(request.headers))); } catch (e) { return answer({ error: failure(e).message }, 409); }
  }
  if (of === "night") return answer((show && nightPulse(show.id, user.id, ask.has("room"))) || { v: "", left: 0, round: 0 });
  return answer({ v: !show ? "" : of === "along" ? alongNews(user.id, show.id) : of === "help" ? helpingNews(user.id, show.id) : of === "table" ? tableNews(tablesAt(user.id, show.id), sentToMe(user.id, show)) + helpNews(user.id, show.id) : "" });
}
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: SIGNED_OUT.message }, 401);
  const sent = await readCapped(request, MAX_TAP).catch(() => "");
  if (sent === null) return answer({ error: "That was too much for one tap" }, 413);
  let b: Record<string, unknown> = {};
  try { b = (JSON.parse(sent) ?? {}) as typeof b; } catch {}
  // Somebody else has signed in on this phone since.
  if (b.who !== user.id) return answer({ error: "That was tapped in another account" }, 409);
  try {
    if (b.dig) tickSlot(user.id, count(b.dig), String(b.slot ?? "").slice(0, 20), b.on === true);
    else if (b.help) helpAct(user.id, { help: count(b.help), act: String(b.act) as HelpAct, ref: count(b.ref), say: String(b.say ?? "").slice(0, 20), sure: b.sure === true, tap: String(b.tap ?? "").slice(0, 60), ageMs: Number(b.ageMs) || 0 });
    else tellAlong(user.id, { list: count(b.list), row: count(b.row), card: count(b.card), says: String(b.says) as AlongSays });
    return answer({ ok: true });
  } catch (e) {
    return answer({ error: failure(e).message }, 422);
  }
}
