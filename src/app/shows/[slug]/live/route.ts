// Phones that wait for each other ask here every few seconds whether anything has moved. They get a version, no names and no cards. One
// address for all of them, because each one more is 3 KB of the Worker:
//   (nothing)          two binders side by side
//   ?of=along          what a friend at the show and somebody at home say about a card
//   ?of=table          a vendor: did somebody come to the table, leave, agree on something, or was sent by another vendor
//   ?of=night[&room]   a trade night: also the time left. Every phone in it, and the big screen
//   ?of=table&at=12    a visitor at that table: has the list on the screen changed
//   ?of=help           somebody who helps at a table; &give=12: the code that hands over a card they marked sold; &offer=: a card somebody wants to sell
// What a friend taps at a table for somebody at home comes here too, what a helper taps at theirs, a number found in a box, a dot in the photo of a case and the plan of what goes in it, and not to a server action, because
// the phone sends a tap without signal again (src/components/outbox.ts).
import { toId } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import type { AlongSays } from "@/lib/along/words";
import { getCurrentUser } from "@/lib/auth";
import { answerSpot, alongNews, binderNews, getShowBySlug, helpAct, helpNews, helpOffer, helpingNews, myTable, nightPulse, saveGlass, sentToMe, setCaseDot, setCaseDots, spotsWaiting, tableNews, tableVersion, tablesAt, tellAlong, tickSlot } from "@/lib/data";
import type { Say } from "@/lib/casephoto/spot";
import type { HelpAct } from "@/lib/helping/words";
import { readJson } from "@/lib/body";
import { readAsk } from "@/lib/offered/ask";
import { sameOrigin, siteOrigin } from "@/lib/origin";
import { giveScreen } from "../help/give";

type Props = { params: Promise<{ slug: string }> };
const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
/** Bytes. A tap is a few numbers and a word; a plan of a case, or every mark of a photo, some hundred numbers. */
const MAX_TAP = 12_000;
const count = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : 0);
/** A short word of the phone's own. */
const word = (v: unknown) => (typeof v === "string" ? v.slice(0, 60) : undefined);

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
  if (of === "help" && show && ask.has("offer")) {
    try { return answer(helpOffer(user.id, show.id, readAsk(ask))); } catch (e) { return answer({ error: failure(e).message }, 422); }
  }
  if (of === "night") return answer((show && nightPulse(show.id, user.id, ask.has("room"))) || { v: "", left: 0, round: 0 });
  return answer({ v: !show ? "" : of === "along" ? alongNews(user.id, show.id) : of === "help" ? helpingNews(user.id, show.id) : of === "table" ? tableNews(tablesAt(user.id, show.id), sentToMe(user.id, show)) + helpNews(user.id, show.id) + spotsWaiting(user.id, show.id).v : "" });
}
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: SIGNED_OUT.message }, 401);
  const b = await readJson(request, MAX_TAP);
  if (!b) return answer({ error: "That was too much for one tap" }, 413);
  // Somebody else has signed in on this phone since.
  if (b.who !== user.id) return answer({ error: "That was tapped in another account" }, 409);
  try {
    // The vendor's own taps on the photo of their case. A helper is a stranger here: setCaseDot asks whose photo it is.
    if (b.photo && Array.isArray(b.all)) setCaseDots(user.id, count(b.photo), b.all.map((d) => (Array.isArray(d) ? { card: count(d[0]), x: Number(d[1]), y: Number(d[2]), of: count(d[3]) } : { card: 0, x: 0, y: 0 })), { v: word(b.v), off: Array.isArray(b.off) ? b.off.map(count) : undefined });
    else if (b.photo) setCaseDot(user.id, { photo: count(b.photo), card: count(b.card), of: count(b.of), v: word(b.v), x: Number(b.x), y: Number(b.y), on: b.on === true, from: Array.isArray(b.from) ? { x: Number(b.from[0]), y: Number(b.from[1]) } : undefined });
    // Private to the vendor whose case it is: saveGlass looks for their own table at this show.
    else if (b.glass) saveGlass(user.id, count(b.glass), { cases: b.cases, at: b.at, not: b.not, laid: b.laid === true, of: b.of, me: word(b.me), after: word(b.after) });
    else if (b.spot) answerSpot(user.id, count(b.spot), String(b.say) as Say);
    else if (b.dig) tickSlot(user.id, count(b.dig), String(b.slot ?? "").slice(0, 20), b.on === true);
    else if (b.help) helpAct(user.id, { help: count(b.help), act: String(b.act) as HelpAct, ref: count(b.ref), say: String(b.say ?? "").slice(0, 20), sure: b.sure === true, tap: String(b.tap ?? "").slice(0, 60), ageMs: Number(b.ageMs) || 0 });
    else tellAlong(user.id, { list: count(b.list), row: count(b.row), card: count(b.card), says: String(b.says) as AlongSays });
    return answer({ ok: true });
  } catch (e) {
    return answer({ error: failure(e).message }, 422);
  }
}
