// Whole evenings with made-up people, for the tests and for reporting what the seating is worth. Not used by the app.
import { cardSearchText } from "@/lib/db/text";
import { identify } from "@/lib/sets/identify";
import { talkAmong, type BroughtCard, type Guest, type Level, type Talk } from "./reasons";
import { dice, seat, type Sitter } from "./seating";

interface World { category: string; share: number; names: string[]; sets: string[] }
const WORLDS: World[] = [
  { category: "Pokemon", share: 0.45, names: "Charizard Pikachu Umbreon Gengar Lugia Mew Mewtwo Rayquaza Blastoise Venusaur Snorlax Eevee Espeon Dragonite Gyarados Sylveon Giratina Typhlosion Feraligatr Ampharos Jolteon Vaporeon Flareon Lapras Haunter Alakazam Machamp Scyther Tyranitar Celebi".split(" "), sets: ["Base Set", "Jungle", "Fossil", "Neo Genesis", "Evolving Skies", "Lost Origin", "151", "Paldea Evolved"] },
  { category: "Basketball", share: 0.17, names: ["Luka Doncic", "Cade Cunningham", "Ja Morant", "Victor Wembanyama", "LeBron James", "Kobe Bryant", "Michael Jordan", "Stephen Curry", "Nikola Jokic", "Anthony Edwards", "Trae Young", "Paolo Banchero"], sets: ["Prizm", "Donruss Optic", "Topps Chrome", "Select"] },
  { category: "Football", share: 0.17, names: ["Josh Allen", "Joe Burrow", "Barry Sanders", "Tom Brady", "Jared Goff", "Lamar Jackson", "Patrick Mahomes", "Jahmyr Gibbs", "Peyton Manning", "Caleb Williams"], sets: ["Prizm", "Topps", "Score", "Donruss Optic"] },
  { category: "Baseball", share: 0.11, names: ["Shohei Ohtani", "Mike Trout", "Ken Griffey", "Derek Jeter", "Aaron Judge", "Paul Skenes", "Riley Greene", "Al Kaline"], sets: ["Topps", "Bowman Chrome", "Upper Deck", "Topps Chrome"] },
  { category: "Magic", share: 0.1, names: ["Rhystic Study", "Sylvan Library", "Mana Crypt", "The One Ring", "Force of Will", "Cyclonic Rift", "Dockside Extortionist"], sets: ["Prophecy", "Legends", "Eternal Masters", "Commander"] },
];
const FINISH = ["", "Holo", "Reverse Holo", "Silver", "1st Edition"];

export interface Evening { guests: Guest[]; sitters: Sitter[]; blocks: Set<string> }
export interface EveningOptions { people: number; seed: number; /** Share of people who came without telling the app anything. */ silent?: number; blocks?: number }

/** People with one main interest (some with two), 5 to 40 cards, 0 to 6 wants, one in four building a set, one in three with friends. */
export function makeEvening({ people, seed, silent = 0.08, blocks = Math.floor(people / 25) }: EveningOptions): Evening {
  const roll = dice(seed);
  const int = (a: number, b: number) => a + Math.floor(roll() * (b - a + 1));
  // The first of a list far more often than the last: everybody has a Charizard.
  const pick = <T>(list: readonly T[], skew = 1.6) => list[Math.floor(list.length * roll() ** skew)];
  const world = () => { let r = roll(); return WORLDS.find((w) => (r -= w.share) < 0) ?? WORLDS[0]; };
  let cardId = 0;
  const guests = Array.from({ length: people }, (_, i): Guest => {
    const id = i + 1;
    if (roll() < silent) return { id, cards: [], wants: [], sets: [] };
    const main = world(), side = roll() < 0.3 ? world() : main;
    const from = () => (roll() < 0.8 ? main : side);
    const cards = Array.from({ length: roll() < 0.07 ? 0 : int(5, 40) }, (): BroughtCard => {
      const w = from();
      const set_name = pick(w.sets), number = int(1, 100);
      const c = { name: pick(w.names, 1.2), set_name, category: w.category, variant: pick(FINISH), grader: "", grade: "", card_number: w.category === "Pokemon" ? `${number}/100` : `${number}`, year: 2000, condition: "NM", cert_number: "" };
      const slot = identify(c);
      return { ...c, card_id: ++cardId, text: cardSearchText(c), set_key: slot?.set_key ?? "", slot: slot?.slot ?? "", total: slot?.total ?? null };
    });
    const wants = Array.from({ length: roll() < 0.12 ? 0 : int(1, 6) }, (_, k) => {
      const w = from(), name = pick(w.names, 1.2);
      return { id: id * 10 + k, query: roll() < 0.6 ? `${name} ${pick(w.sets)}` : roll() < 0.5 ? name : `${name} ${pick(w.sets)} ${pick(FINISH)}`.trim(), form: "any" as const, min_grade: null };
    });
    const builds = main.category === "Pokemon" && roll() < 0.25;
    const set = builds ? identify({ name: "x", set_name: pick(main.sets), card_number: "1/100", category: "Pokemon", year: 2000, variant: "", condition: "", grader: "", grade: "", cert_number: "" }) : null;
    const missing = new Set(Array.from({ length: 30 }, () => String(int(1, 100))));
    return { id, cards, wants, sets: set ? [{ key: set.set_key, name: "their set", total: 100, printing: "any", missing }] : [] };
  });
  const sitters: Sitter[] = [];
  for (let i = 0; i < people; ) {
    const size = roll() < 0.68 ? 1 : int(2, 3);
    const party = i + 1;
    for (let k = 0; k < size && i < people; k++, i++) sitters.push({ id: i + 1, party, size: roll() < 0.05 ? 2 : 1, keep: 0, waited: 0, dry: 0 });
  }
  const apart = new Set<string>();
  for (let tries = 0; apart.size < blocks * 2 && tries < 1000; tries++) {
    const [a, b] = [int(1, people), int(1, people)];
    if (sitters[a - 1].party !== sitters[b - 1].party) { apart.add(`${a}:${b}`); apart.add(`${b}:${a}`); }
  }
  return { guests, sitters, blocks: apart };
}

export interface Played {
  /** Of all person-rounds: how many had at least this at their table. */
  both: number; trade: number; something: number;
  /** People who twice or more had nothing to trade about, while somebody they had not sat with yet had something for them. */
  dryTwice: number;
  /** The same, but with not even something in common. */
  nothingTwice: number;
  /** Rounds in which two people who do not belong together met again, per person and round. */
  again: number;
  /** People without a chair, per round. */
  waiting: number;
  apartBroken: number;
  /** Longest single seating, ms, and the matching once per evening. */
  slowest: number; matching: number;
}
/** Play an evening. `blind`: friends stay together and the apart stay apart, and nothing else is known: seating at random. */
export function play(e: Evening, o: { tables: number; seats: number; rounds: number; blind?: boolean; seed?: number }): Played {
  const t0 = performance.now();
  const talk: Talk = talkAmong(e.guests);
  const matching = performance.now() - t0;
  const people = e.sitters.map((s) => ({ ...s }));
  const met = new Map<string, number>();
  const apart = (a: number, b: number) => e.blocks.has(`${a}:${b}`);
  /** The best they could still have hoped for before this round. */
  const hope = (p: Sitter) => Math.max(0, ...people.map((q) => (q.party === p.party || apart(p.id, q.id) || met.has(`${p.id}:${q.id}`) ? 0 : talk.level(p.id, q.id))));
  let last = new Map<number, number>();
  const got: Level[] = [];
  const dry = new Map<number, number>(), none = new Map<number, number>();
  const out: Played = { both: 0, trade: 0, something: 0, dryTwice: 0, nothingTwice: 0, again: 0, waiting: 0, apartBroken: 0, slowest: 0, matching };
  for (let r = 1; r <= o.rounds; r++) {
    const t = performance.now();
    const s = seat({
      people, tables: o.tables, seats: o.seats, last, seed: (o.seed ?? 1) * 100 + r, apart,
      value: o.blind ? () => 0 : talk.value, met: o.blind ? () => 0 : (a, b) => met.get(`${a}:${b}`) ?? 0,
    });
    out.slowest = Math.max(out.slowest, performance.now() - t);
    out.waiting += s.waiting.length;
    const could = new Map(people.map((p) => [p.id, hope(p)]));
    const at = new Map<number, number[]>();
    for (const [id, table] of s.at) at.set(table, [...(at.get(table) ?? []), id]);
    const best = new Map<number, Level>(s.waiting.map((id) => [id, 0]));
    for (const ids of at.values()) for (const a of ids) {
      let level: Level = 0;
      for (const b of ids) {
        if (a === b || people[a - 1].party === people[b - 1].party) continue;
        if (apart(a, b)) out.apartBroken++;
        // Somebody they have sat with is nobody new to talk to.
        if (met.has(`${a}:${b}`)) out.again++; else level = Math.max(level, talk.level(a, b)) as Level;
      }
      best.set(a, level);
    }
    for (const ids of at.values()) for (const a of ids) for (const b of ids) if (a !== b) met.set(`${a}:${b}`, (met.get(`${a}:${b}`) ?? 0) + 1);
    for (const p of people) {
      const level = best.get(p.id)!;
      got.push(level);
      if (level < 2) p.dry++;
      if (level < 2 && could.get(p.id)! >= 2) dry.set(p.id, (dry.get(p.id) ?? 0) + 1);
      if (level < 1 && could.get(p.id)! >= 1) none.set(p.id, (none.get(p.id) ?? 0) + 1);
      p.waited = s.at.has(p.id) ? p.waited : p.waited + 1;
    }
    last = s.at;
  }
  const n = got.length;
  out.both = got.filter((l) => l === 3).length / n;
  out.trade = got.filter((l) => l >= 2).length / n;
  out.something = got.filter((l) => l >= 1).length / n;
  out.dryTwice = [...dry.values()].filter((n) => n >= 2).length;
  out.nothingTwice = [...none.values()].filter((n) => n >= 2).length;
  out.again /= n;
  out.waiting /= o.rounds;
  return out;
}
