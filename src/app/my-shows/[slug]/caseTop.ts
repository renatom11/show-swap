// What stands at the top of the vendor's case page, in one place.
//
// ADDING A FEATURE TO THE CASE PAGE? Add it here, not to page.tsx:
//   - it needs an answer or a hand from the vendor right now  -> one now.push(...) in caseTop(), at its place in the order
//   - it is a place to go                                     -> one tools.push(...), in the group of what people want to do
// Nothing else goes above the cards: a vendor opens this page fifty times a day to get to a card.
import { AcrossIcon, AskIcon, BinderIcon, BoothIcon, BoxIcon, ClockIcon, CartIcon, EyeIcon, HoldIcon, LoopIcon, PeopleIcon, PictureIcon, SignIcon, StampIcon, TableIcon } from "@/components/icons";
import { plural } from "@/components/format";
import { senderTag } from "@/components/sender";
import type { Way } from "@/components/WayList";
import {
  undecided, cameToAdd, asidesIn, type MyHelp, type NotMine, lentWaiting, asksAheadWaiting, beforeNote, doorsNow, eyesWaiting, groupsWaiting, helpNews, listForVendor, listMyShows, loopsWaitingCount, myDigBoxes, packList, packProgress, sentToMe, slabsOut, spotsWaiting, stillExpected, tableNews, tablesAt, tradesWaitingAt, trailThanks, unansweredAtTable, unreadAtTable, vendorAsks, waitingCards, hasTradeCards, myTrailPieces, storyPrompt, thanksLine,
} from "@/lib/data";
import { showPhase, showToday } from "@/lib/format";
import { PICTURES } from "./CasePictures";
import { FEW_OUT } from "./scan/out";
import { clockAt } from "@/lib/clock";
import { spanText } from "@/lib/hours";
import { saysWords } from "@/lib/dig/boxes";
import { undecidedSays } from "@/lib/same-day";
import { ASKS } from "@/lib/helping/words";
import { LOST, hallHelp } from "@/app/shows/[slug]/help/words";
import { wasDue } from "@/lib/aside-words";
import { notYours } from "@/lib/lent/words";
import type { Show } from "@/lib/types";

/** One line, one tap. Listed only while there is something to do. */
export interface NowItem {
  key: string;
  /** How many wait. Shown from two on: the words say what they are. */
  count?: number;
  /** What it is, short enough for one or two lines on a phone. */
  text: string;
  href: string;
  /** Somebody is standing at the table: drawn stronger. Nothing else is. */
  person?: boolean;
  /** Good to know, not to do. */
  quiet?: boolean;
  /** Answered right here, with two buttons and no page to go to: the show it is about. */
  puts?: number;
  /** The same: a card that came in a trade, to add to My cards or not (claimDeal). */
  deal?: string;
}
/** `title`: short enough for a quarter of a phone's width. `note`: a few words more, where there is room for them. */
export interface Tool extends Way {
  /** Instead of the note on a phone, e.g. "4/31". */
  short?: string;
  /** One of the four that stay in sight. */
  daily?: boolean;
}

/** The picture for the night before takes a place in sight this many days before the doors open. */
const POST_DAYS = 3;
const rank = (order: string[], title: string) => (order.includes(title) ? order.indexOf(title) : order.length);
const and = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** This long before the doors close for good, the cards of others are said at the top. */
const CLOSING_MIN = 90;
const whoseAll = (list: readonly NotMine[]) => and([...new Set(list.map((o) => o.owner))].slice(0, 3));

/** `tables` is the version of the list of people at the table, for the watcher that refreshes the page (null: not watched). */
export function caseTop(userId: number, show: Show, reg: { id: number; booth: string; removed_at?: string }, opts: { offMap: boolean; /** Cards that are on none of the vendor's several tables yet. */ noTable?: number; /** The table sells no cards (src/lib/tables/none.ts). */ none?: boolean }, help: MyHelp | null = null, others: readonly NotMine[] = []): { now: NowItem[]; tools: Tool[]; tables: string | null } {
  const phase = showPhase(show);
  const base = `/my-shows/${show.slug}`;
  const at = phase === "past" ? [] : tablesAt(userId, show.id);
  const sent = phase === "live" ? sentToMe(userId, show) : [];
  const holds = listForVendor(userId, { showId: show.id, status: "pending" });
  const trades = tradesWaitingAt(userId, show.id);
  const loops = loopsWaitingCount(userId, show.id);
  const packing = packList(userId, show.id);
  const progress = packProgress(packing);
  const asks = vendorAsks(userId, show.id);
  const spots = phase === "live" ? spotsWaiting(userId, show.id) : { n: 0, v: "" };
  const pieces = myTrailPieces(userId, show.id).filter((p) => p.location !== "off_site");
  const seen = trailThanks(userId, show.id);

  // ---- Needs you now: whoever is waiting the hardest comes first ----
  const now: NowItem[] = [];
  // Whoever asked for a hold sees nothing until it is answered, so nothing stands before it. One line, whoever and however many they are.
  if (holds.length) {
    // Newest first.
    const [last] = holds, people = new Set(holds.map((r) => r.requester_id)).size;
    now.push({
      key: "holds", count: people, href: "/reservations?tab=requests",
      text: people > 1 ? `${last.requester_name} and ${people - 1} more ask you to hold cards` : `${last.requester_name} (${senderTag(last.requester_booth)}) asks you to hold ${holds.length === 1 ? last.name : `${holds.length} cards`}`,
    });
  }
  // Nothing ends by itself: whoever was late may still come.
  const due = phase === "live" && !reg.removed_at ? [...asidesIn(reg.id, show, userId).values()].flat().filter((n) => n.due) : [];
  if (due.length) now.push({ key: "aside", count: due.length, href: "/reservations?tab=requests#aside", text: due.length === 1 ? `${wasDue(due[0])} Let it go?` : `${due.length} people are late for cards you put aside. Let them go?` });
  if (at.length) {
    const cards = at.reduce((n, t) => n + t.case_cards.length + t.bag_cards.length, 0);
    now.push({
      key: "table", count: cards, person: true, href: `${base}/table`,
      text: `${and(at.map((t) => t.other_name))} ${at.length === 1 ? "is" : "are"} at your table with ${cards === 1 ? "a card" : `${cards} cards`} to talk about`,
    });
  }
  // A customer waits for the answer, only at the vendor's own table and not in front of the vendor.
  const asked = help?.asked ?? [];
  if (asked.length) {
    const [{ who, title, ask }] = asked;
    now.push({ key: "help", count: asked.length, person: true, href: `/shows/${show.slug}/help?mine=1`, text: `${who} asks from your table, about ${title}: ${ASKS[ask].ask}` });
  }
  // Somebody stands there with their cards. And at the end of the day: whatever is not the vendor's own goes back.
  const bringing = phase === "past" || reg.removed_at ? 0 : lentWaiting(reg.id), theirs = others.filter((o) => !o.gone), said = theirs.filter((o) => o.says === "back"), wanted = theirs.filter((o) => o.says === "asked");
  const lent = `/shows/${show.slug}/lent`, hours = doorsNow(show), closing = phase === "past" || (hours !== null && hours.day === show.ends_on && (hours.state === "closed" || (hours.left !== null && hours.left <= CLOSING_MIN)));
  if (bringing) now.push({ key: "bringing", count: bringing, person: true, href: lent, text: "Somebody has cards for your case. Tick the ones you have in your hand" });
  const wrote = (phase === "past" ? unreadAtTable : unansweredAtTable)(userId, show.id), late = wrote.every((w) => w.read), writers = new Set(wrote.map((w) => w.who_id)).size;
  if (wrote.length) {
    const [w] = wrote, about = wrote.filter((x) => x.card), rest = wrote.length - about.length;
    now.push({
      key: "messages", count: writers, href: wrote.length === 1 ? `/inbox/${w.thread_id}` : "/inbox",
      text: writers > 1 ? `${w.who} and ${writers - 1} more ${late ? "wait for your answer" : "wrote to you"}` : `${w.who} ${late ? "waits for your answer" : "wrote to you"}${about.length ? ` about ${about.length > 1 ? `${about.length} cards` : about[0].card}${rest ? `, and ${rest === 1 ? "one more question" : `${rest} more questions`}` : ""}` : ""}`,
    });
  }
  // Saved for this show, and whoever was called away then thinks that visitors find them.
  const typed = phase === "past" || reg.removed_at ? 0 : waitingCards(reg, userId).length;
  if (typed) now.push({ key: "typed", puts: show.id, href: `${base}/add`, text: `${plural(typed, "card")} you typed ${typed === 1 ? "is" : "are"} not in your case yet` });
  // Nobody is asked twice: they said "Decide later".
  if (phase !== "past" && !reg.removed_at) for (const u of undecided(userId, show.id)) now.push({ key: `both-${u.show_id}`, href: `${base}/both`, text: `${undecidedSays(u.cards.length, u)} Decide` });
  if (opts.noTable && phase !== "past") now.push({ key: "tables", href: `${base}/tables`, text: `${plural(opts.noTable, "card")} ${opts.noTable === 1 ? "has" : "have"} no table yet. Say which one` });
  if (said.length) now.push({ key: "lent-back", count: said.length, href: lent, text: said.length === 1 ? `${said[0].owner} says that ${said[0].title} is back with them. Is it?` : "Cards that went back, as their owners say. Did they?" });
  else if (wanted.length) now.push({ key: "lent-asked", count: wanted.length, href: lent, text: wanted.length === 1 ? `${wanted[0].owner} would like ${wanted[0].title} back` : "People would like their cards back" });
  else if (closing && theirs.length) now.push({ key: "lent", href: lent, text: `${notYours(theirs.length)}: ${whoseAll(theirs)}` });
  if (spots.n) now.push({ key: "photo", count: spots.n, href: `${base}/photo`, text: spots.n === 1 ? "Somebody asks what a card in the photo of your case is" : "People ask what cards in the photo of your case are" });
  const coming = stillExpected(sent);
  if (coming.length) {
    const from = [...new Set(coming.map((s) => s.vendor))];
    now.push({
      key: "sent", quiet: true, href: `${base}/table#sent`,
      text: coming.length === 1 ? `${from[0]} sent someone to you for the ${coming[0].card}` : `${and(from.slice(0, 3))} sent ${coming.length} people to you`,
    });
  }
  const selling = phase === "past" ? 0 : asksAheadWaiting(userId, show);
  if (selling) now.push({ key: "sell", count: selling, href: `${base}/buy#asked`, text: selling === 1 ? "Somebody asks if they should bring cards over to sell" : "People ask if they should bring cards over to sell" });
  if (trades.length) {
    now.push({
      key: "trades", count: trades.length, href: trades.length === 1 ? `/inbox/${trades[0].thread_id}` : "/trades",
      text: trades.length > 1 ? (trades.some((t) => t.done) ? "Trades to answer" : "Trade offers to answer") : trades[0].done ? `${trades[0].other_name} says your trade is done. Is that right?` : `${trades[0].other_name} offers you a trade`,
    });
  }
  for (const d of cameToAdd(userId, show.id)) now.push({ key: `came-${d.deal}`, deal: d.deal, href: d.kind === "trade" ? "/trades" : `/shows/${show.slug}/loops#loop-${d.ref}`, text: `${d.name} came in with your trade, and is not in My cards yet` });
  // Packing up, and only a few to go. A week after the show it is no news any more.
  const out = phase === "past" && Date.now() - Date.parse(show.ends_on) > 8 * 86_400_000 ? [] : slabsOut(packing);
  if (out.length && out.length <= FEW_OUT) {
    now.push({ key: "out", count: out.length, href: `${base}/pack?way=home#still-out`, text: out.length === 1 ? `${out[0].name} is not back in the box yet` : "Slabs not back in the box yet" });
  }
  for (const g of phase === "past" ? [] : groupsWaiting(userId, show.id)) {
    const lot = { href: `/shows/${show.slug}/lots/${g.lot_id}`, key: `lot-${g.lot_id}` };
    now.push(g.status === "agreed" ? { ...lot, count: 1, text: `A group wants your whole lot “${g.name}”. Hold it for them?` } : { ...lot, quiet: true, text: `A group comes for your lot “${g.name}”: ${g.when}` });
  }
  if (loops) now.push({ key: "loops", count: loops, href: `/shows/${show.slug}/loops`, text: loops === 1 ? "A three-way trade needs your yes" : "Three-way trades need your yes" });
  if (phase !== "past") {
    // Once the doors are open, a card that is on the table was packed, ticked or not.
    const left = packing.items.filter((i) => i.group === "must" && i.state === "todo" && (phase === "upcoming" || i.location === "off_site"));
    if (left.length) now.push({ key: "promises", count: left.length, href: `${base}/pack`, text: left.length === 1 ? `You promised ${left[0].name}, and it is not packed` : "Promised cards not packed" });
    if (progress.waiting) now.push({ key: "bring", count: progress.waiting, href: `${base}/pack`, text: progress.waiting === 1 ? "Somebody is waiting to hear if you bring a card" : "People waiting to hear if you bring a card" });
    if (asks.canAnswer.length && !opts.none) {
      const [most] = asks.canAnswer;
      now.push({ key: "asks", count: asks.canAnswer.length, href: `${base}/asks`, text: asks.canAnswer.length === 1 ? `${plural(most.people, "person asks", "people ask")} for ${most.label}. You own it, and no case here has it` : "Cards people ask for: you own them, and no case here has them" });
    }
    const eyes = phase === "live" ? eyesWaiting(userId, show.id) : [];
    if (eyes.length) {
      now.push({
        key: "eyes", count: eyes.length, href: eyes.length === 1 ? `/eyes/${eyes[0].id}` : `${base}/eyes`,
        text: eyes.length === 1 ? `Somebody asks for a second look at ${eyes[0].name}` : "People ask for a second look at your cards",
      });
    }
    const story = phase === "live" ? storyPrompt(userId, show.id) : null;
    if (story) now.push({ key: "story", href: `${base}/stamp?story=${story.card_id}#story-${story.card_id}`, text: `You told ${story.people === 1 ? "someone" : `${story.people} people`} about your ${story.name}. Write it on its placard` });
    if (opts.offMap) now.push({ key: "map", href: "#booth", text: `Booth ${reg.booth} is not on the map. Check it with the organizer` });
    // Whoever waits for this vendor comes before a walk of their own.
    const early = beforeNote(show);
    if (early) now.push({ key: "before", href: `${base}/before`, quiet: early.example, text: early.example ? "Demo: the tables worth a visit before the doors open" : `Before the doors open at ${clockAt(new Date(early.until).toISOString(), show.timezone)}: the tables worth a visit` });
  } else {
    const thanks = thanksLine(seen);
    if (thanks) now.push({ key: "thanks", href: `${base}/stamp`, text: thanks, quiet: true });
  }

  // ---- Tools: places to go, most used first. The four of the moment are in sight, the rest is one tap away ----
  const tools: Tool[] = [];
  if (phase !== "past") tools.push({ group: "table", title: "Customers", note: at.length ? `${plural(at.length, "person", "people")} now` : "Who shows you their list right now", href: `${base}/table`, icon: TableIcon });
  if (phase === "live") tools.push({ group: "table", title: "Ask a customer", note: "On the screen, in their language", href: "#ask-a-customer", icon: AcrossIcon });
  tools.push({ group: "trade", title: "Holds", note: holds.length ? `${holds.length} to answer` : "Requests and holds", href: "/reservations?tab=requests", icon: HoldIcon });
  tools.push(phase === "past"
    ? { group: "table", title: "Pack up", note: "Everything back in the box?", href: `${base}/pack`, icon: BoxIcon }
    : { group: "table", title: "Packing", note: `${progress.packed} of ${progress.total} packed`, short: phase === "upcoming" || progress.packed ? `${progress.packed}/${progress.total}` : undefined, href: `${base}/pack`, icon: BoxIcon });
  if (phase !== "past") {
    // Said once, it changes at every show: then it does not lie under "More".
    const dig = myDigBoxes(userId);
    tools.push({ group: "table", title: "Your boxes", icon: BinderIcon, ...(dig.length
      ? { note: dig.length === 1 ? `${saysWords(dig[0].says)}. Change it` : `${dig.length} on your page. Change them`, href: `${base}/boxes#nobody-lists`, mine: true }
      : { note: "Which row a card is in, and boxes nobody lists", href: `${base}/boxes` }) });
  }
  // The last days are when people post, and a picture of the case says more than a look at it as a buyer.
  const posting = phase === "upcoming" && Date.parse(show.starts_on) - Date.parse(showToday(show.timezone)) <= POST_DAYS * 86_400_000;
  if (phase !== "past") tools.push({ group: "table", title: PICTURES, note: "A photo to tap, the layout, and one to post", href: `${base}/${posting ? "post" : "photo"}`, icon: PictureIcon });
  if (phase !== "past" || others.length) tools.push({ group: "table", title: "Cards of others in my case", note: theirs.length ? notYours(theirs.length) : "Somebody asks if you put theirs in your case", href: lent, icon: PeopleIcon });
  if (phase !== "past") tools.push({ group: "table", title: "Guess the grade", note: "Cover a label, and visitors guess", href: `${base}/guess`, icon: EyeIcon });
  const doors = hours;
  if (doors && doors.state !== "closed") tools.push({ group: "table", title: "Last call", note: doors.left === null ? "Cards you’d rather not carry" : `${spanText(doors.left)} left`, href: `${base}/last-call`, icon: ClockIcon });
  tools.push({ group: "find", title: "What people ask for", note: "Next to what you own", href: `${base}/asks`, icon: AskIcon });
  if (loops || hasTradeCards(userId)) tools.push({ group: "trade", title: "Three-way trades", note: loops ? `${loops} to answer` : "Your card, theirs, and back", href: `/shows/${show.slug}/loops`, icon: LoopIcon });
  const later = phase === "past" ? null : listMyShows(userId).find((s) => s.starts_on > show.starts_on && showPhase(s) === "upcoming");
  if (phase === "past") tools.push({ group: "table", title: "How it went", note: "And what to bring next", href: `${base}/recap`, icon: CartIcon });
  else tools.push({ group: "find", title: "What I buy", note: later ? `And what to get here for ${later.name}` : "Say it, and people bring it over", href: `${base}/buy`, icon: CartIcon });
  if (pieces.length || phase === "past") tools.push({ group: "table", title: "Cards just to see", note: seen.people ? `${plural(seen.people, "person", "people")} came` : `${plural(pieces.length, "card")} people can come and see`, href: `${base}/stamp`, icon: StampIcon });
  tools.push({ group: "table", title: "Booth sign", note: "Print it, with a QR code", href: `${base}/sign`, icon: SignIcon });
  tools.push({ group: "table", title: "What visitors see", note: "Your case on the show page", href: `/shows/${show.slug}/vendors/${reg.id}`, icon: EyeIcon });

  tools.push({ group: "table", title: LOST, note: "Also when somebody bothers you at your table", href: hallHelp(show) ?? `/shows/${show.slug}/help`, icon: SignIcon });

  tools.push({ group: "table", title: "Booth details", note: "Your number, what you bring, or leave the show", href: "#booth", icon: BoothIcon });

  // Before the show it is about filling the box and the sign for the table; during it, about the people in front of the table.
  const daily = { upcoming: ["Packing", "What people ask for", "Booth sign", "What visitors see"], live: ["Customers", "Holds", "Last call", "Packing"], past: ["How it went", "Pack up", "Holds", "Cards just to see"] }[phase];
  if (posting) daily[daily.indexOf("What visitors see")] = PICTURES;
  tools.sort((a, b) => rank(daily, a.title) - rank(daily, b.title));
  // Set up once, or for a quiet hour: they do not stand in the way of what is asked at the table.
  const rest = ["Your boxes", PICTURES, "Guess the grade", "Cards just to see", "Booth sign"];
  for (const t of tools) {
    t.daily = daily.includes(t.title);
    t.rest = !t.daily && rest.includes(t.title);
  }

  // Nothing about a case, where there is none to speak of.
  const own: Record<string, string | undefined> = { "Ask a customer": undefined, "What I buy": undefined, "Booth sign": undefined, "What visitors see": "Your table on the show page", [LOST]: undefined, "Booth details": "Your number, your line, or leave the show" };
  const listed = opts.none ? tools.filter((t) => t.title in own).map((t) => ({ ...t, daily: false, rest: false, note: own[t.title] ?? t.note })) : tools;
  return { now, tools: listed, tables: phase === "past" ? null : tableNews(at, sent) + helpNews(userId, show.id) + spots.v };
}
