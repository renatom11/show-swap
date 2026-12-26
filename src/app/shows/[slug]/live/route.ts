// Phones that wait for each other ask here every few seconds whether anything has moved. They get a version, no names and no cards. One
// address for all of them, because each one more is 3 KB of the Worker:
//   (nothing)          two binders side by side
//   ?of=along          what a friend at the show and somebody at home say about a card
//   ?of=table          a vendor: did somebody come to the table, leave, agree on something, or was sent by another vendor
//   ?of=night[&room]   a trade night: also the time left. Every phone in it, and the big screen
//   ?of=table&at=12    a visitor at that table: has the list on the screen changed
//   ?of=line           the numbers somebody took at busy tables, for their own phone only; &v= what it knows already
//   &n=                on ?of=line, ?of=table and ?of=meet: what the phone knows about its owner's holds and messages. `news` is null while that is so (src/lib/data/news.ts)
//   ?of=table and ?of=help also say who waits in line there, in numbers: that changes often, and the page around it does not
//   ?of=lent           two people and the cards one of them puts in the other's case: has either said something
//   ?of=meet           friends who hunt together: where and when they meet, and what the others said to that, in words, or ""
//   ?of=ring           a phone that wants to ring when it is locked: the key its browser asks for, whether it is on, and for the organizer's words too. No show: /shows/-/live
//   ?of=tap&id=        whether a tap whose answer got lost has arrived (src/components/signal/wire.ts)
//   ?of=help           somebody who helps at a table; &give=12: the code that hands over a card they marked sold; &offer=: a card somebody wants to sell
// What a friend taps at a table for somebody at home comes here too, what a helper taps at theirs, a number found in a box, a dot in the photo of a case and the plan of what goes in it, a stop of the walk ticked without signal, what somebody bought, everything about a number in line, and not to a server action, because
// the phone sends a tap without signal again (src/components/outbox.ts).
import { toId } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { keptFor } from "@/lib/pocket/names";
import type { AlongSays } from "@/lib/along/words";
import { getCurrentUser, sessionToken } from "@/lib/auth";
import { refreshPricesLater } from "@/app/_lib/prices";
import { addBought, lateTick, buyIt, unbuyIt, wantAnother, tapState, answerLine, answerSpot, alongNews, binderNews, callNumber, getShowBySlug, giveNumber, huntMeeting, lentNews, myLine, myTableLine, markNotificationsRead, newsSince, numberCame, sayLineCard, sayUnheard, setNumbers, takeBackNumber, takeNumber, deviceOn, ringWords, wordsOn, dropDevice, ringKey, saveDevice, tryRing, helpAct, helpNews, helpOffer, helpingNow, myTable, nightPulse, saveGlass, sentToMe, setCaseDot, setCaseDots, spotsWaiting, tableNews, tableVersion, tablesAt, tellAlong, tickSlot } from "@/lib/data";
import type { Say } from "@/lib/casephoto/spot";
import { MAX_SAY, type HelpAct } from "@/lib/helping/words";
import type { Told } from "@/lib/line/words";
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

/** "/shows/<slug>/live" */
const showOf = (request: Request) => getShowBySlug(decodeURIComponent(new URL(request.url).pathname.split("/")[2] ?? ""));

export async function GET(request: Request, { params }: Props): Promise<Response> {
  const user = await getCurrentUser(), ask = new URL(request.url).searchParams, of = ask.get("of"), at = ask.get("at");
  if (!user) return answer({ v: "", tap: "no", left: 0, round: 0 });
  if (!of) return answer({ v: binderNews(user.id) });
  if (of === "table" && at !== null) return answer({ v: tableVersion([myTable(user.id, toId(at) ?? 0)]) });
  if (of === "tap") return answer({ tap: tapState(user.id, ask.get("id") ?? ""), who: user.id });
  if (of === "ring") return answer({ key: await ringKey(), on: deviceOn(await sessionToken()), words: wordsOn(await sessionToken()) });
  const show = getShowBySlug((await params).slug);
  const give = of === "help" && show && toId(ask.get("give"));
  if (give) {
    try { return answer(giveScreen(user.id, show.id, give, siteOrigin(request.headers))); } catch (e) { return answer({ error: failure(e).message }, 409); }
  }
  if (of === "help" && show && ask.has("offer")) {
    try { return answer(helpOffer(user.id, show.id, readAsk(ask))); } catch (e) { return answer({ error: failure(e).message }, 422); }
  }
  if (of === "night") return answer((show && nightPulse(show.id, user.id, ask.has("room"))) || { v: "", left: 0, round: 0 });
  // Rides on what is asked anyway, and reads nothing while nothing has changed.
  const known = ask.get("n"), news = known === null ? {} : { news: newsSince(user.id, known) };
  if (of === "meet") return answer({ ...news, meet: show ? huntMeeting(user.id, show).line : "" });
  if (of === "lent") return answer({ v: show ? lentNews(user.id, show.id) : "" });
  if (of === "line") return answer({ ...news, ...(show ? myLine(user.id, show, ask.get("v") ?? "") : { v: "", numbers: [] }) });
  if (of === "help" && show) return answer(helpingNow(user.id, show.id));
  return answer({ ...news, line: show && of === "table" ? myTableLine(user.id, show) : null, v: !show ? "" : of === "along" ? alongNews(user.id, show.id) : of === "table" ? tableNews(tablesAt(user.id, show.id), sentToMe(user.id, show)) + helpNews(user.id, show.id) + spotsWaiting(user.id, show.id).v : "" });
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
    // A visitor's number. The answer is what their phone shows next. `take` is a table, everything else a number of their own.
    else if (b.line) {
      const id = count(b.line), show = showOf(request);
      if (b.say === "take") takeNumber(user.id, id);
      else if (b.say === "card") sayLineCard(user.id, id, count(b.card));
      else if (b.say === "unheard") sayUnheard(user.id, id, count(b.card) === 1);
      else if (["coming", "leave", "done", "again", "back"].includes(String(b.say))) answerLine(user.id, id, b.say as Told);
      return answer({ ok: true, ...(show && myLine(user.id, show)) });
    }
    // Their own alerts about holds, opened or put away on the page they came to.
    else if (Array.isArray(b.seen)) markNotificationsRead(user.id, b.seen.slice(0, 20).map(count));
    // The vendor's side of it. A helper's comes in as `help`, below.
    else if (b.free) {
      const show = showOf(request), ageMs = Number(b.ageMs) || 0;
      if (show && b.say === "came") numberCame(user.id, show.id, count(b.free), new Date(), ageMs);
      // Said out loud to somebody without a phone: the table waits for this answer.
      else if (show && b.say === "foot") return answer({ ok: true, n: giveNumber(user.id, show.id, word(b.tap) ?? ""), line: myTableLine(user.id, show) });
      else if (show && b.say === "unfoot") takeBackNumber(user.id, show.id, count(b.free));
      else if (show && (b.say === "on" || b.say === "off" || b.say === "last")) setNumbers(user.id, show.id, b.say === "last" ? "last" : b.say === "on", new Date(), ageMs);
      else if (show) callNumber(user.id, show.id, { n: count(b.free), tap: word(b.tap) ?? "", ageMs });
    }
    // This browser and nothing else: which one it is comes from its own session, never from what it says.
    else if (b.ring === "off") dropDevice(await sessionToken());
    else if (b.ring === "words" || b.ring === "no-words") ringWords(user.id, await sessionToken(), b.ring === "words");
    else if (b.ring === "try") tryRing(user.id, await sessionToken());
    else if (b.ring && typeof b.ring === "object") return answer({ ok: true, ...await saveDevice(user.id, await sessionToken(), b.ring, siteOrigin(request.headers) ?? new URL(request.url).origin) });
    // Ticked in the saved copy of the walk, or on the live page as the signal went: then the id is that of the first try.
    else if (b.walk) {
      const show = showOf(request);
      if (show) lateTick(user.id, show.id, { stop: count(b.walk), say: String(b.say), tap: word(b.tap) ?? "", ageMs: Number(b.ageMs) });
    }
    // Their own purchase: which card, for which want. An amount is never sent, and would go nowhere (src/lib/data/bought.ts).
    else if (b.bought) {
      const tap = word(b.tap) ?? "";
      // "add": to My cards. The purchase comes first, if it has not arrived by itself yet.
      if (b.say === "bought" || b.say === "add") buyIt(user.id, count(b.bought), { tap, wantId: count(b.want), n: count(b.n) }, new Date(Date.now() - Math.min(Math.max(Number(b.ageMs) || 0, 0), keptFor("bought"))));
      if (b.say === "add") { const card = addBought(user.id, tap); refreshPricesLater([card]); return answer({ ok: true, card }); }
      if (b.say === "unbought") unbuyIt(user.id, tap);
      else if (b.say === "another") wantAnother(user.id, tap);
    }
    else if (b.dig) tickSlot(user.id, count(b.dig), String(b.slot ?? "").slice(0, 20), b.on === true);
    else if (b.help) {
      const show = showOf(request), n = helpAct(user.id, { help: count(b.help), act: String(b.act) as HelpAct, ref: count(b.ref), say: String(b.say ?? "").slice(0, MAX_SAY), sure: b.sure === true, tap: String(b.tap ?? "").slice(0, 60), ageMs: Number(b.ageMs) || 0 });
      if (n && show) return answer({ ok: true, n, line: helpingNow(user.id, show.id).line });
    }
    else tellAlong(user.id, { list: count(b.list), row: count(b.row), card: count(b.card), says: String(b.says) as AlongSays });
    return answer({ ok: true });
  } catch (e) {
    return answer({ error: failure(e).message }, 422);
  }
}
