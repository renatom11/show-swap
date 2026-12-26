// What the big board is told, once for every screen in the building: src/lib/data/board.ts makes it, public/board/board.js draws it.
// ALL OF THIS IS PUBLIC. No name of a person, not even of a table's; no figure in dollars, and nothing that lets anybody work one out.

export interface BoardCard { name: string; set: string; /** "PSA 9", "NM" or "". */ shape: string; booth: string }
export interface BoardRow extends BoardCard {
  /** The same for as long as it is up: the show card. */
  id: number;
  /** When it was put out, in ms, and as it is read. */
  at: number; time: string;
  /** What else the same table put out in this while and is not on the board. On one of its rows only. */
  more: number;
}
export interface BoardWant { /** "Lugia Aquapolis", or a kind of card. */ what: string; /** In steps, from three up. */ people: number; /** Tables that say in public that they buy cards of this kind. */ booths: string[]; /** How many more of them. */ others: number }
export interface BoardMap { cols: number; rows: number; booths: [label: string, x: number, y: number][]; marks: [label: string, x: number, y: number, w: number, h: number][] }

export type BoardState = "soon" | "before" | "open" | "closed" | "over";
/** One line of the organizer. */
export interface Told { from: string; text: string; until: number }
export interface Board {
  /** The build that made this. A screen from an older one loads itself again. */
  v: string;
  /** The clocks of televisions are wrong: the time at the show, as an instant and in ms after midnight there. */
  now: number; day: number;
  /** soon: before its first day. before, open and closed: the doors today. over: for good. */
  state: BoardState;
  /** Instants, or null when nobody has said when. `opens`: the next time the doors open. */
  opens: number | null; closes: number | null;
  /** "Saturday, Jan 9, 10 AM to 5 PM" */
  when: string;
  cards: number;
  /** "About 35 tables · 2 on ShowSwap · 3 cards", as on the show's page. */
  count: string;
  /** Put out since the doors opened today, at all tables. */
  came: number;
  fresh: BoardRow[];
  wants: BoardWant[];
  /** Cards that vendors want to talk about before closing, one of a table after the other. */
  last: BoardCard[]; lastAll: number; lastTables: number;
  /** Slabs with a covered label. */
  guess: { booth: string; n: number }[];
  /** Null: there is no map. `lit`: how many cards came out at a booth of it lately. */
  map: BoardMap | null; lit: Record<string, number>;
  kinds: { what: string; n: number }[];
  night: { state: "soon" | "on" | "paused"; round: number; rounds: number; /** Until the round ends, or until the first one begins. */ ends: number; when: string; place: string } | null;
  /** What the organizer wrote to everybody, while it stands (@/lib/word). `until` is an instant. */
  word: (Told & { /** The older one, when two stand. */ also?: Told }) | null;
  /** For when the doors have closed. Always there, so that a screen without a network can say it too. */
  after: { title: string; line: string };
  /** The organizer called the show off: `after` says so, and nothing else is shown. */
  off?: true;
}
