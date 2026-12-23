// The taste of whoever is looking: from the account, or for somebody who is not signed in from a cookie on their own device. The
// server keeps nothing for them. The cookie holds only which cards got a yes or a no, cannot be read by scripts, and moves into the
// account at sign-up or sign-in.
import { cookies } from "next/headers";
import { LONGEST } from "@/lib/taste";
import { carryTaste, getTaste, readAnswers, type AnswerRef, type KeptAnswer } from "@/lib/data";

const COOKIE = "showswap_taste";
const DAYS = 90;
/** The newest three rounds. */
const MAX_KEPT = LONGEST * 3;

async function keptRefs(): Promise<AnswerRef[]> {
  const raw = (await cookies()).get(COOKIE)?.value ?? "";
  return raw.split(".").flatMap((s) => {
    const m = /^(\d{1,15})([yn])$/.exec(s);
    return m ? [{ id: Number(m[1]), liked: m[2] === "y" }] : [];
  }).slice(-MAX_KEPT);
}

/** Server action / route handler only. */
async function write(refs: readonly AnswerRef[]): Promise<void> {
  const store = await cookies();
  if (!refs.length) return void store.delete(COOKIE);
  store.set(COOKIE, refs.slice(-MAX_KEPT).map((r) => `${r.id}${r.liked ? "y" : "n"}`).join("."), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS * 24 * 60 * 60,
  });
}

/** Oldest first. Safe in server components. */
export async function tasteFor(userId: number | null): Promise<KeptAnswer[]> {
  return userId === null ? readAnswers(await keptRefs()) : getTaste(userId);
}

/** Not signed in: a finished round takes the place of an earlier one at the same show. Server action only. */
export async function keepRound(showId: number, round: readonly KeptAnswer[]): Promise<void> {
  const now = new Set(round.map((a) => a.card.id));
  const before = readAnswers(await keptRefs()).filter((a) => a.show_id !== showId && !now.has(a.card.id));
  await write([...before, ...round].map((a) => ({ id: a.card.id, liked: a.liked })));
}
/** Server action only. No id: everything. */
export async function dropKept(showCardId?: number): Promise<void> {
  await write(showCardId === undefined ? [] : (await keptRefs()).filter((r) => r.id !== showCardId));
}

/** Right after signing up or in. Never stands in the way of either. Server action only. */
export async function carryKept(userId: number): Promise<void> {
  try {
    const refs = await keptRefs();
    if (!refs.length) return;
    carryTaste(userId, refs);
    await write([]);
  } catch (err) {
    console.error("the warm-up was not carried over", err);
  }
}
