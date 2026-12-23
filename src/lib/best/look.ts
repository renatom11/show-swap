// What somebody saw when they held one copy of a card. Pure, and used by the phone and the server alike. It is theirs alone.
export type Level = 0 | 1 | 2;
/** The nine places of a side, row by row: a corner, an edge, a corner; an edge, the surface, an edge; and the same below. */
export const ZONES = ["top left corner", "top edge", "top right corner", "left edge", "surface", "right edge", "bottom left corner", "bottom edge", "bottom right corner"] as const;
export const SURFACE = 4;
export const isCorner = (i: number) => i === 0 || i === 2 || i === 6 || i === 8;

export interface Side {
  /** One figure for each of ZONES: 0 clean, 1 a little, 2 clearly. */
  marks: string;
  /** Centering by eye. */
  off: Level;
  /** Measured on their own photo: how much of the border is on the left, and how much at the top, in percent. */
  lr?: number;
  tb?: number;
}
export interface Look {
  /** When, by the phone's clock. The newest one counts. */
  at: number;
  front: Side | null;
  back: Side | null;
  /** For a slab: 1 looks great, 2 fine, 3 not for me. 0: not said. */
  eye: 0 | 1 | 2 | 3;
  note: string;
  /** The card was not at the table. */
  none?: 1;
  /** Taken back: as if they had never looked. */
  off?: 1;
  /** Which card it was a copy of, and where: for when it has left the case. */
  key: string;
  vendor: string;
  booth: string;
}
export type Looks = Record<number, Look>;

export const MAX_NOTE = 280;
/** Copies one person can keep remarks on at one show. The oldest go first. */
export const MAX_LOOKS = 120;
/** Sent in one go. */
export const MAX_SEND = 40;

export const CLEAN: Side = { marks: "000000000", off: 0 };
export const blank = (key: string, vendor: string, booth: string): Look => ({ at: 0, front: null, back: null, eye: 0, note: "", key, vendor, booth });
export const setMark = (s: Side, zone: number, level: Level): Side => ({ ...s, marks: s.marks.slice(0, zone) + level + s.marks.slice(zone + 1) });
/** Clean, a little, clearly, clean again. */
export const nextLevel = (l: Level): Level => ((l + 1) % 3) as Level;
export const markAt = (s: Side, zone: number) => Number(s.marks[zone]) as Level;

/** Something was seen: enough to say something about it. */
export const isLooked = (l: Look | undefined): l is Look => Boolean(l && !l.off && !l.none && (l.front || l.back || l.eye));
/** Nothing more to do at that table. */
export const isDone = (l: Look | undefined): boolean => Boolean(l && !l.off && (l.none || l.front || l.back || l.eye));

const text = (v: unknown, most: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, most) : "");
const share = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v) : undefined);
function cleanSide(v: unknown): Side | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Partial<Side>;
  if (typeof s.marks !== "string" || !/^[012]{9}$/.test(s.marks)) return null;
  const lr = share(s.lr), tb = share(s.tb);
  return { marks: s.marks, off: s.off === 1 || s.off === 2 ? s.off : 0, ...(lr !== undefined && { lr }), ...(tb !== undefined && { tb }) };
}
/** What a phone sends, or has kept: nothing in it is trusted. */
export function cleanLook(v: unknown, now: number): Look | null {
  if (!v || typeof v !== "object") return null;
  const l = v as Partial<Look>;
  if (typeof l.at !== "number" || !Number.isFinite(l.at) || l.at <= 0) return null;
  const off = l.off === 1;
  return {
    // A phone whose clock is ahead must not win over everything said later.
    at: Math.min(Math.floor(l.at), now),
    front: off ? null : cleanSide(l.front), back: off ? null : cleanSide(l.back), eye: !off && (l.eye === 1 || l.eye === 2 || l.eye === 3) ? l.eye : 0,
    note: off ? "" : text(l.note, MAX_NOTE), ...(l.none === 1 && !off && { none: 1 as const }), ...(off && { off: 1 as const }),
    key: text(l.key, 240), vendor: text(l.vendor, 80), booth: text(l.booth, 40),
  };
}
export function cleanLooks(v: unknown, now: number, most = MAX_LOOKS): Looks {
  if (!v || typeof v !== "object") return {};
  const all = Object.entries(v).flatMap(([id, l]): [number, Look][] => {
    const look = /^[1-9]\d{0,14}$/.test(id) ? cleanLook(l, now) : null;
    return look ? [[Number(id), look]] : [];
  });
  return Object.fromEntries(all.sort((a, b) => b[1].at - a[1].at).slice(0, most));
}
/** The newest remark on each copy. */
export function mergeLooks(a: Looks, b: Looks): Looks {
  const out = { ...a };
  for (const [id, l] of Object.entries(b)) if (!out[Number(id)] || l.at >= out[Number(id)].at) out[Number(id)] = l;
  return out;
}
