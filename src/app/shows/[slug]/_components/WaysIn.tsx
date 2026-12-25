// Every way into a show besides searching and "What now?", behind one control, grouped by what people want to do.
// ADDING A PAGE TO A SHOW? Give it a line in waysIn(), and nothing on the page itself. When it needs something on the tables, say what in
// src/lib/tables/needs.ts: a line that leads to an empty page is not offered. In sight is what most people come for and what holds something for this
// person now (`mine`); anything else is `rest`, under "More" at the end of its group.
import { plural } from "@/components/format";
import {
  AcrossIcon, AskIcon, BinderIcon, BoothIcon, BoxIcon, CardsIcon, CartIcon, ClockIcon, EyeIcon, LoopIcon, LotIcon, MapIcon, PeopleIcon, PictureIcon, PostIcon, RouteIcon, SignIcon, StampIcon, TableIcon, TradeUpIcon, WarmUpIcon,
} from "@/components/icons";
import { WayList, type Way } from "@/components/WayList";
import type { WhatNow } from "@/lib/data";
import { spanText } from "@/lib/hours";
import { LOST } from "../help/words";
import { works, type Feature, type Floor } from "@/lib/tables/needs";

export interface WaysInput {
  base: string;
  slug: string;
  phase: "live" | "upcoming" | "past";
  /** The doors are closed: for today, or for good on the last day. */
  closed?: "today" | "over" | null;
  has: WhatNow["has"];
  hasTaste: boolean;
  /** Cards on last call, for anybody. */
  called: number;
  /** Minutes until the doors close. */
  left: number | null;
  lots: number;
  /** Their own table at this show. */
  registered: boolean;
  /** A trade night that is on or to come. */
  night: { note: string; mine: boolean } | null;
  /** The copies of a card they have compared, and the one they held last. */
  copies?: { id: number; count: number } | null;
  /** Cards of theirs in somebody else's case here. */
  lent?: { n: number; booths: string[]; sold: number } | null;
  /** Entries on their own list of cards to sell. */
  selling?: number | null;
  /** The friends they walk this show with, and how many answers wait for theirs. */
  hunt?: { others: string[]; waiting: number } | null;
  /** Cards they came close to and did not get, once the show has closed for good. */
  away?: number;
  /** Tables with a slab whose label is covered. */
  guess?: number;
  /** There are slabs here to hold a raw card next to, and the doors are open. */
  beside?: boolean;
  /** Tables that say they are glad to see kids. */
  kind?: number;
  /** What lies on the tables. Left out: enough for everything. */
  floor?: Floor;
  /** The button above the list leads to the cards to say yes or no to. */
  asked?: boolean;
  /** Not signed in: a table starts with the short form, not with the page to sign in. */
  guest?: boolean;
  /** The show's id, for whoever does not run it: a message to its organizer. */
  organizer?: number;
  /** The show is called off: nobody can join it. */
  off?: boolean;
}

const answers = (n: number) => `${n} ${n === 1 ? "needs" : "need"} your answer`;

export function waysIn({ base, slug, phase, closed, has, hasTaste, called, left, lots, registered, night, copies, selling, hunt, away, guess, beside, floor, guest, asked, lent, kind, organizer, off }: WaysInput): Way[] {
  const ways: Way[] = [], can = (what: Feature) => !floor || works(what, floor);
  // On the evening of the last day nobody can walk to a table any more, though the show is not in the past until midnight.
  const open = phase !== "past" && closed !== "over";
  // ---- Find cards ----
  if (open && (has.booths || can("walk"))) ways.push({ group: "find", title: "My walk", note: has.booths ? plural(has.booths, "booth") : "One route past every booth with a card you want", href: `${base}/walk`, icon: RouteIcon, mine: has.booths > 0 });
  if (hasTaste && open) ways.push({ group: "find", title: "Cards you may like", note: "The booths that have them", href: `${base}/warm-up`, icon: WarmUpIcon });
  // For whoever is new, "What now?" right above has this as its button already.
  else if (has.canWarmUp && !asked) ways.push({ group: "find", title: "Cards you may like", note: "Say yes or no to a few, and get your booths", href: `${base}/warm-up`, icon: WarmUpIcon });
  if (has.holes) ways.push({ group: "find", title: "Finish my sets", note: `${plural(has.holes, "missing card")} ${phase === "live" ? "here" : "coming"}`, href: `/sets?show=${slug}`, icon: BinderIcon, mine: true });
  if (called) {
    ways.push({ group: "find", title: "Last call", note: has.called ? `${plural(has.called, "card")} for you` : `Cards vendors want to talk about before closing${left ? `, ${spanText(left)} left` : ""}`, href: `${base}/last-call`, icon: ClockIcon, mine: has.called > 0 });
  }
  if (lots) ways.push({ group: "find", title: "Share a lot", note: has.splits ? answers(has.splits) : "Want only a few cards of a lot? Buy it with others", rest: true, href: `${base}/lots`, icon: LotIcon, mine: has.splits > 0 });
  if (copies) ways.push({ group: "find", title: "The best copy", note: `You have looked at ${plural(copies.count, "copy", "copies")}`, href: `${base}/cards/${copies.id}/copies`, icon: CardsIcon });
  if (beside) ways.push({ group: "find", title: "Next to one in a slab", note: "A raw card in your hand? Hold it beside a graded one before you decide", rest: !copies, href: `${base}/beside`, icon: CardsIcon });
  // Opens over the page: src/components/say. Not before there is a table to go to. Whoever has a table, a list to sell or copies to compare has talked at one before.
  if (open && can("walk") && !registered && !selling && !copies) ways.push({ group: "find", title: "What do I say?", note: "Words for talking to a vendor, and a minute of practice", rest: true, href: "#say", icon: AskIcon });
  if (away) ways.push({ group: "find", title: "The ones that got away", note: `${plural(away, "card")} you came close to`, href: `${base}/got-away`, icon: CardsIcon, mine: true });
  // ---- Sell or trade mine ----
  if (open && (selling || can("sell"))) ways.push({ group: "trade", title: "Sell my cards", note: selling ? `The tables for the ${plural(selling, "entry", "entries")} on your list` : "Know your cards, or found a box of them? The tables to go to", href: `${base}/sell`, icon: CartIcon, mine: Boolean(selling), outside: selling ? undefined : "Found a box of cards?" });
  if (open && (has.loops || can("loops"))) ways.push({ group: "trade", title: "Three-way trades", note: has.loops ? answers(has.loops) : "Your card goes to one person, and theirs gets you yours", rest: true, href: `${base}/loops`, icon: LoopIcon, mine: has.loops > 0 });
  if (open && can("tradeUp")) ways.push({ group: "trade", title: "Trade up", note: "From your cards to the one you dream of, one trade at a time", rest: true, href: `${base}/trade-up`, icon: TradeUpIcon });
  if (open && phase === "live") ways.push({ group: "trade", title: "Two binders", note: "Sitting with another collector? See what you could swap", rest: true, href: `${base}/binders`, icon: BinderIcon });
  // Opens over the page: src/components/across.
  if (open && phase === "live") ways.push({ group: "trade", title: "Across the table", note: "Loud, or no language in common? Your phone shows the questions, turned round for them", href: "#across", icon: AcrossIcon, outside: "Can’t talk? Show it" });
  if (night) ways.push({ group: "trade", title: "Trade night", note: night.note, rest: true, href: `${base}/trade-night`, icon: TableIcon, mine: night.mine });
  // ---- Around the hall ----
  const n = has.fresh;
  if (open && (n.today || n.since)) {
    const note = n.since ? `${n.since} at ${n.at || `${n.tables} tables`} since you were there${n.mine ? `, ${n.mine} for you` : ""}` : `${plural(n.today, "card")} put out since the doors opened today`;
    ways.push({ group: "hall", title: "New on the tables", note, href: `${base}/new`, icon: CardsIcon, mine: n.since > 0 });
  }
  if (has.map) ways.push({ group: "hall", title: "Floor map", note: "Find a booth", href: `${base}/map`, icon: MapIcon });
  if (open && (hunt || can("together"))) {
    const friends = hunt?.others.length ? `With ${hunt.others.length < 3 ? hunt.others.join(" and ") : `${hunt.others.slice(0, -1).join(", ")} and ${hunt.others.at(-1)}`}` : hunt ? "Your link is ready to share" : "Came with friends? Split the hall and look for each other";
    ways.push({ group: "hall", title: "Hunt together", rest: true, note: hunt?.waiting ? `${friends}, ${hunt.waiting === 1 ? "one answer" : `${hunt.waiting} answers`} for you` : friends, href: `${base}/together`, icon: PeopleIcon, mine: Boolean(hunt) });
  }
  if (guess) ways.push({ group: "hall", title: "Guess the grade", note: `${guess === 1 ? "One table has" : `${guess} tables have`} a slab with its label covered`, rest: true, href: `${base}/guess`, icon: EyeIcon });
  const hunts = phase === "live" && !closed && can("kids");
  if (hunts) ways.push({ group: "hall", title: "Kids’ hunt", note: "For a child: a few cards to spot at the tables", href: `${base}/kids`, icon: EyeIcon, outside: "For a child" });
  // A parent plans the day before it comes: until the doors open the line is there for every show, also while no table has said so.
  if (open && (kind || phase === "upcoming" || closed === "today")) ways.push({ group: "hall", title: hunts ? "Tables glad to see kids" : "For a child", note: kind ? `${plural(kind, "table")} where a beginner is welcome, and which of them trade` : "Which tables are glad to see kids, and when the kids’ hunt starts", href: `${base}/kids?tables=1`, icon: PeopleIcon });
  if (has.exhibits) {
    ways.push({ group: "hall", title: "Cards just to see", note: has.stamps ? `You have seen ${has.stamps} of ${has.exhibits}` : `${has.exhibits} not for sale${phase === "past" ? "" : ", and their owners will show you"}`, rest: true, href: `${base}/trail`, icon: StampIcon });
  }
  if (has.day) ways.push({ group: "hall", title: "Your day, as a picture", note: "Where you went and what came of it, to keep or to share", href: `${base}/day${has.day}`, icon: PictureIcon, mine: phase === "past" });
  // For everybody, also the day after. src/app/shows/[slug]/help.
  ways.push({ group: "hall", title: LOST, note: "Where to go, and whom to ask first", href: `${base}/help`, icon: SignIcon, outside: "Lost something?" });
  if (organizer) ways.push({ group: "hall", title: "Write to the organizer", note: "A question about the show, or about a table at it", href: `/inbox/new?organizer=${organizer}`, icon: AskIcon });
  // ---- At my table ----
  if (registered) ways.push({ group: "table", title: "My case", note: phase === "past" ? "How it went" : "Your cards at this show, and what people ask", href: `/my-shows/${slug}`, icon: BoothIcon, mine: true });
  else if (open && !off) ways.push({ group: "table", title: "Set up my case", note: "Have a table here? Bring your collection in and give your booth number", href: `/my-shows/${slug}${guest ? "/quick" : ""}`, icon: BoothIcon });
  // For whoever has no table: a vendor they know has one. Once a card of theirs is in a case the line stays until it is back, not only as long as the doors are open.
  if (lent?.n || lent?.sold || (open && !registered && !guest && can("walk"))) {
    const at = lent?.booths.length ? ` at ${lent.booths.slice(0, 3).join(", ")}` : "", many = lent?.n !== 1;
    ways.push({
      group: "table", title: "Give my cards to a vendor for the day", href: `${base}/lent`, icon: BoxIcon, mine: Boolean(lent?.n || lent?.sold),
      note: lent?.n ? `${plural(lent.n, "card")} of yours ${many ? "are" : "is"} in a case${at}${phase === "past" || closed ? `. Pick ${many ? "them" : "it"} up` : ""}` : lent?.sold ? `${plural(lent.sold, "card")} of yours went. See the vendor` : "No table? A vendor you know can show your cards for the day",
    });
  }
  return ways;
}

/** After the show: what it taught. The sign, the slips and the picture are for the weeks before. */
export function organizerWays(base: string, phase: WaysInput["phase"] = "upcoming", /** Called off: nothing that brings people or tables to it, and the sign and the picture say so. */ off = false): Way[] {
  const past = phase === "past";
  const ways: (Omit<Way, "group"> & { before?: boolean; draws?: boolean })[] = [
    { title: "Your tables", note: past ? "Who was there, and your own list" : phase === "live" ? "Put a booth number right, or say who did not come" : "Who has joined, your own list, and a word to all vendors", href: `${base}/edit/tables`, icon: BoothIcon },
    { title: "Edit the details", note: "Dates, door times, place", href: `${base}/edit`, icon: BoxIcon },
    { title: "Lay out the floor map", note: "Booths, aisles, entrance", href: `${base}/edit/map`, icon: MapIcon, before: true, draws: true },
    ...(past ? [{ title: "Same show, next date", note: "With this hall, its map, its times and your text", href: `${base}/edit/again`, icon: BoxIcon }] : []),
    { title: "What people ask for", note: "Searches at your show", href: `${base}/edit/asks`, icon: AskIcon },
    { title: past ? "What this hall was missing" : "What this hall is missing", note: past ? "For the tables of your next show" : "What people want and no table has listed", href: `${base}/edit/missing`, icon: PeopleIcon, draws: true },
    { title: off ? "Print a sign for the door" : "Print an entrance sign", note: off ? "It says that the show is called off" : "With a code to scan", rest: true, href: `${base}/sign`, icon: SignIcon, before: true },
    { title: "The big board", note: "The show, live on a TV at the entrance", rest: true, href: `${base}/board`, icon: PictureIcon, before: true, draws: true },
    { title: "Slips for tables", note: "For the ones that are not on ShowSwap yet", rest: true, href: `${base}/slips`, icon: BoothIcon, before: true, draws: true },
    { title: "The hall on paper", note: "The plan with booth numbers, and who is where", rest: true, href: `${base}/slips?what=hall`, icon: MapIcon, before: true, draws: true },
    { title: "Picture to post", note: off ? "It says that the show is called off, and so does the text" : "And the text to go with it: when, where and the link", rest: true, href: `${base}/post`, icon: PostIcon, before: true },
  ];
  return ways.filter((w) => !(past && w.before) && !(off && !past && w.draws)).map(({ title, note, href, icon, rest }) => ({ title, note, href, icon, rest, group: "run" }));
}

export function WaysIn({ ways, about }: { ways: readonly Way[]; /** On a phone only. */ about?: string }) {
  return <div className="mt-3 max-w-2xl"><WayList felt title="Everything at this show" ways={ways} order={["run", "find", "trade", "hall", "table"]} about={about} /></div>;
}
