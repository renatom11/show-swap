// What stands at the top of the vendor's case page, in one place.
//
// ADDING A FEATURE TO THE CASE PAGE? Add it here, not to page.tsx:
//   - it needs an answer or a hand from the vendor right now  -> one now.push(...) in caseTop(), at its place in the order
//   - it is a place to go                                     -> one tools.push(...)
// Nothing else goes above the cards: a vendor opens this page fifty times a day to get to a card.
import { AskIcon, BinderIcon, BoxIcon, ClockIcon, CartIcon, EyeIcon, HoldIcon, LoopIcon, PostIcon, SignIcon, StampIcon, TableIcon, type IconProps } from "@/components/icons";
import { plural } from "@/components/format";
import {
  asksAheadWaiting, doorsNow, eyesWaiting, groupsWaiting, listForVendor, listMyShows, loopsWaitingCount, myTrailPieces, packList, packProgress, sentToMe, slabsOut, stillExpected, storyPrompt, tableNews, tablesAt, thanksLine, tradesWaitingAt, trailThanks,
  vendorAsks,
} from "@/lib/data";
import { showPhase, showToday } from "@/lib/format";
import { FEW_OUT } from "./scan/out";
import { spanText } from "@/lib/hours";
import type { Show } from "@/lib/types";

/** One line, one tap. Listed only while there is something to do. */
export interface NowItem {
  key: string;
  /** Shown in the badge. Leave out when a number says nothing. */
  count?: number;
  /** What it is, short enough for one or two lines on a phone. */
  text: string;
  href: string;
  /** Somebody is standing at the table: drawn stronger. Nothing else is. */
  person?: boolean;
  /** Good to know, not to do: no badge. */
  quiet?: boolean;
}
export interface Tool {
  /** One or two short words: a quarter of a phone's width. */
  title: string;
  /** A few words more, where there is room for them. */
  note: string;
  /** Instead of the note on a phone, e.g. "4/31". */
  short?: string;
  href: string;
  icon: (p: IconProps) => React.ReactNode;
  /** One of the few that stay in sight on a phone. */
  daily?: boolean;
}

/** The picture for the night before takes a place in sight this many days before the doors open. */
const POST_DAYS = 3;
const rank = (order: string[], title: string) => (order.includes(title) ? order.indexOf(title) : order.length);
const and = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** `tables` is the version of the list of people at the table, for the watcher that refreshes the page (null: not watched). */
export function caseTop(userId: number, show: Show, reg: { id: number; booth: string }, opts: { offMap: boolean }): { now: NowItem[]; tools: Tool[]; tables: string | null } {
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
  const pieces = myTrailPieces(userId, show.id).filter((p) => p.location !== "off_site");
  const seen = trailThanks(userId, show.id);

  // ---- Needs you now: whoever is waiting the hardest comes first ----
  const now: NowItem[] = [];
  if (at.length) {
    const cards = at.reduce((n, t) => n + t.case_cards.length + t.bag_cards.length, 0);
    now.push({
      key: "table", count: cards, person: true, href: `${base}/table`,
      text: `${and(at.map((t) => t.other_name))} ${at.length === 1 ? "is" : "are"} at your table with ${cards === 1 ? "a card" : "cards"} to talk about`,
    });
  }
  const coming = stillExpected(sent);
  if (coming.length) {
    const from = [...new Set(coming.map((s) => s.vendor))];
    now.push({
      key: "sent", quiet: true, href: `${base}/table#sent`,
      text: coming.length === 1 ? `${from[0]} sent someone to you for the ${coming[0].card}` : `${and(from.slice(0, 3))} sent ${coming.length} people to you`,
    });
  }
  if (holds.length) {
    now.push({ key: "holds", count: holds.length, href: "/reservations?tab=requests", text: holds.length === 1 ? `${holds[0].requester_name} asks you to hold ${holds[0].name}` : "Hold requests to answer" });
  }
  const selling = phase === "past" ? 0 : asksAheadWaiting(userId, show);
  if (selling) now.push({ key: "sell", count: selling, href: `${base}/buy#asked`, text: selling === 1 ? "Somebody asks if they should bring cards over to sell" : "People ask if they should bring cards over to sell" });
  if (trades.length) {
    now.push({
      key: "trades", count: trades.length, href: trades.length === 1 ? `/inbox/${trades[0].thread_id}` : "/trades",
      text: trades.length === 1 ? `${trades[0].other_name} offers you a trade` : "Trade offers to answer",
    });
  }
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
    if (asks.canAnswer.length) {
      const [most] = asks.canAnswer;
      now.push({ key: "asks", count: asks.canAnswer.length, href: `${base}/asks`, text: asks.canAnswer.length === 1 ? `${plural(most.people, "person asks", "people ask")} for ${most.label}. You own it, nobody brought it` : "Cards people ask for: you own them, nobody brought them" });
    }
    const eyes = phase === "live" ? eyesWaiting(userId, show.id) : [];
    if (eyes.length) {
      now.push({
        key: "eyes", count: eyes.length, href: eyes.length === 1 ? `/eyes/${eyes[0].id}` : `${base}/eyes`,
        text: eyes.length === 1 ? `Somebody who isn’t here asks for a second look at ${eyes[0].name}` : "People who aren’t here ask for a second look at your cards",
      });
    }
    const story = phase === "live" ? storyPrompt(userId, show.id) : null;
    if (story) now.push({ key: "story", href: `${base}/stamp?story=${story.card_id}#story-${story.card_id}`, text: `You told ${story.people === 1 ? "someone" : `${story.people} people`} about your ${story.name}. Write it on its placard` });
    if (opts.offMap) now.push({ key: "map", href: "#booth", text: `Booth ${reg.booth} is not on the map. Check it with the organizer` });
  } else {
    const thanks = thanksLine(seen);
    if (thanks) now.push({ key: "thanks", href: `${base}/stamp`, text: thanks, quiet: true });
  }

  // ---- Tools: places to go, most used first. A phone shows the four of the moment, the rest is one tap away ----
  const tools: Tool[] = [];
  if (phase !== "past") tools.push({ title: "At my table", note: at.length ? `${plural(at.length, "person", "people")} now` : "Nobody right now", href: `${base}/table`, icon: TableIcon });
  tools.push({ title: "Holds", note: holds.length ? `${holds.length} to answer` : "Requests and holds", href: "/reservations?tab=requests", icon: HoldIcon });
  tools.push(phase === "past"
    ? { title: "Pack up", note: "Everything back in the box?", href: `${base}/pack`, icon: BoxIcon }
    : { title: "Packing", note: `${progress.packed} of ${progress.total} packed`, short: phase === "upcoming" || progress.packed ? `${progress.packed}/${progress.total}` : undefined, href: `${base}/pack`, icon: BoxIcon });
  if (phase !== "past") tools.push({ title: "Find in box", note: "Which row, between which cards", href: `${base}/boxes`, icon: BinderIcon });
  const doors = doorsNow(show);
  if (doors && doors.state !== "closed") tools.push({ title: "Last call", note: doors.left === null ? "Cards you’d rather not carry" : `${spanText(doors.left)} left`, href: `${base}/last-call`, icon: ClockIcon });
  tools.push({ title: "Asked for", note: "What people look for here", href: `${base}/asks`, icon: AskIcon });
  tools.push({ title: "3-way trades", note: loops ? `${loops} to answer` : "Your card, theirs, and back", href: `/shows/${show.slug}/loops`, icon: LoopIcon });
  const later = phase === "past" ? null : listMyShows(userId).find((s) => s.starts_on > show.starts_on && showPhase(s) === "upcoming");
  if (phase === "past") tools.push({ title: "How it went", note: "And what to bring next", href: `${base}/recap`, icon: CartIcon });
  else tools.push({ title: "To buy", note: later ? `What you buy, and for ${later.name}` : "Say what you buy", href: `${base}/buy`, icon: CartIcon });
  if (pieces.length || phase === "past") tools.push({ title: "Stamps", note: seen.people ? `${plural(seen.people, "person", "people")} came` : `${plural(pieces.length, "card")} people can come and see`, href: `${base}/stamp`, icon: StampIcon });
  tools.push({ title: "Booth sign", note: "Print it, with a QR code", href: `${base}/sign`, icon: SignIcon });
  tools.push({ title: "Buyer view", note: "Your case as they see it", href: `/shows/${show.slug}/vendors/${reg.id}`, icon: EyeIcon });

  if (phase !== "past") tools.push({ title: "Post it", note: "A picture of your case, and a link", href: `${base}/post`, icon: PostIcon });

  // Before the show it is about filling the box and the sign for the table; during it, about the people in front of the table.
  const daily = { upcoming: ["Packing", "Asked for", "Booth sign", "Buyer view"], live: ["At my table", "Holds", "Last call", "Packing"], past: ["How it went", "Pack up", "Holds", "Stamps"] }[phase];
  // The last days are when people post, and a picture of the case says more than a look at it as a buyer.
  if (phase === "upcoming" && Date.parse(show.starts_on) - Date.parse(showToday(show.timezone)) <= POST_DAYS * 86_400_000) daily[daily.indexOf("Buyer view")] = "Post it";
  tools.sort((a, b) => rank(daily, a.title) - rank(daily, b.title));
  for (const t of tools) t.daily = daily.includes(t.title);

  return { now, tools, tables: phase === "past" ? null : tableNews(at, sent) };
}
