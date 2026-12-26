"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  askFirst, saying, answerReadAgain, keepOne, leaveTwice, twoAgain, assertBoothFree, backIntoCase, getOrCreateThread, lostHold, type LostHold, endWaiting, waitingCards, setKidsLine, setPartial, setShowCopies, LOCATIONS, SHOW_CARD_STATUSES, ValidationError, bulkUpdateCase, casePlaces, completeReservation, countMyCards, getList, getRegistration, joinUnder, getShow,
  lastCase, leaveShow, listMyCardIds, moveToTable, offerSpareKey, registerForShow, removeManyFromCase, letAsideGo, sayAside, sellAside, sayPlaces, shelfLetter, setAside, setLocation, setStatus, takeIn, tradeBack, updateRegistration,
} from "@/lib/data";
import { plural } from "@/components/format";
import { sameOf } from "@/lib/same-day";
import { NO_CARDS } from "@/lib/tables/none";
import { sweepWorthLater } from "../_lib/worth";
import { addUnlessMissing, noticeParam } from "../_lib/missing";
import { refreshPricesLater } from "../_lib/prices";
import type { Show, ShowCardStatus } from "@/lib/types";
import { oneOf, toId, toIds, type ActionResult, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure, notJoined, refused, str, typedValues } from "../cards/_lib/server";
import { holdEffect } from "./_lib/holdWords";
import { holdsForIds } from "./_lib/holds";

function refresh() {
  revalidatePath("/my-shows", "layout");
  // The public case and search pages show the same rows.
  revalidatePath("/shows", "layout");
}

export async function joinShowAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let slug: string;
  const show = getShow(toId(showId) ?? 0);
  try {
    if (!show) throw new ValidationError("That show is no longer listed");
    if (getRegistration(user.id, show.id)) throw new ValidationError("You are already signed up for this show");
    assertBoothFree(user.id, show.id, str(form.get("booth"), 20));
    joinUnder(user.id, str(form.get("name"), 80), () => {
      const reg = registerForShow(user.id, show.id, str(form.get("booth"), 20), str(form.get("blurb"), 300));
      if (form.get("none") === "1") setPartial(user.id, reg.id, NO_CARDS);
    });
    offerSpareKey(user.id, show);
    slug = show.slug;
  } catch (e) {
    return notJoined(e, user, show, form);
  }
  refresh();
  redirect(`/my-shows/${slug}?joined=1`);
}

export async function updateBoothAction(showVendorId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let show: Show | null = null;
  try {
    const reg = updateRegistration(user.id, toId(showVendorId) ?? 0, {}), booth = str(form.get("booth"), 20);
    show = getShow(reg.show_id);
    if (booth !== reg.booth) assertBoothFree(user.id, reg.show_id, booth);
    // With a new name when theirs points at another table.
    joinUnder(user.id, str(form.get("name"), 80), () => {
      updateRegistration(user.id, reg.id, { booth, blurb: str(form.get("blurb"), 300) });
      setPartial(user.id, reg.id, form.get("none") === "1" && form.get("cards") !== "1" ? NO_CARDS : form.get("partial") === "1");
    });
    setShowCopies(user.id, reg.id, form.get("show_copies") === "1");
    const kids = form.get("kids");
    if (kids !== null) setKidsLine(user.id, reg.id, kids === "own" ? str(form.get("kids_own"), 200) : String(kids).slice(0, 200));
  } catch (e) {
    return notJoined(e, user, show, form);
  }
  refresh();
  return { message: "Booth details saved." };
}

export async function leaveShowAction(showId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    leaveShow(user.id, toId(showId) ?? 0);
    // All their cards go at once: whoever wanted them hears of it now, and not when somebody happens to open the show.
    sweepWorthLater(toId(showId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  redirect("/my-shows?left=1");
}

/** Cards that came in with a place from the file, at a vendor with several tables who has not said yet which table that place is at: that is asked next. */
function asksPlaces(userId: number, showId: number, added: number): boolean {
  const reg = added > 0 ? getRegistration(userId, showId) : null;
  return Boolean(reg && casePlaces(userId, reg.id).some((p) => !p.table));
}
/** "Case A, 40 cards: E01." One pick for each place, all saved at once. */
export async function sayPlacesAction(showVendorId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let target: string;
  try {
    const reg = updateRegistration(user.id, toId(showVendorId) ?? 0, {});
    // What was said for a single code counts before what was said for its letter.
    const said = (name: string) => { const v = form.get(name); return v === null ? null : str(v, 20); };
    const places = form.getAll("place").map((p, i) => {
      const place = String(p), one = said(`table-${i}`) ?? "", was = said(`was-${i}`) ?? one;
      return { place, table: one !== was ? one : said(`letter-${shelfLetter(place)}`) ?? one };
    });
    const n = sayPlaces(user.id, reg.id, places, str(form.get("rest"), 20));
    target = `/my-shows/${getShow(reg.show_id)!.slug}?moved=${n}`;
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  refresh();
  redirect(target);
}

/** From the add-cards picker: the ticked cards go into the case. */
export async function addCardsAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let target: string;
  try {
    const show = getShow(toId(showId) ?? 0);
    const location = oneOf(form.get("location"), LOCATIONS);
    // "Select all" covers cards that were not on the page: the same search again, without the ones that were unticked.
    const except = new Set(toIds(form.getAll("except")));
    // Ticked in another search, which the page did not show again: one that was sold or deleted since is passed over.
    const also = new Set(toIds(form.getAll("also")));
    const others = also.size && show ? listMyCardIds(user.id, { notAtShow: show.id }).filter((id) => also.has(id)) : [];
    const picked = form.get("all") && show
      ? listMyCardIds(user.id, { q: str(form.get("q"), 200), listId: toId(form.get("list")), graded: form.get("graded") === "1", inShow: toId(form.get("from")), notAtShow: show.id }).filter((id) => !except.has(id))
      : toIds(form.getAll("card"));
    const ids = [...new Set([...picked, ...others])];
    if (!show) throw new ValidationError("That show is no longer listed");
    if (!location) throw new ValidationError("Pick where the cards will be");
    if (!ids.length) throw new ValidationError("Tick at least one card to add");
    const r = saying(sameOf(form), () => addUnlessMissing(user.id, show.id, ids, location, str(form.get("table"), 20)));
    refreshPricesLater(ids);
    // Back to picking, with the same choice of cards, while there is something left to pick. A notice about a slab is read on the case page.
    const keep = new URLSearchParams([["list", str(form.get("list"), 12)], ["graded", form.get("graded") === "1" ? "1" : ""], ["sort", form.get("sort") === "value" ? "value" : ""]].filter(([, v]) => v));
    const more = r.added > 0 && !r.notices.length && countMyCards(user.id, { notAtShow: show.id }) > 0;
    target = `/my-shows/${show.slug}${!r.notices.length && asksPlaces(user.id, show.id, r.added) ? "/tables" : more ? "/add" : ""}?added=${r.added}&skipped=${r.alreadyInCase}&sold=${r.skippedSold}${noticeParam(r)}${more && keep.size ? `&${keep}` : ""}`;
  } catch (e) {
    return { ...refused(e), values: typedValues(form) };
  }
  refresh();
  redirect(target);
}

/** "9 cards you typed are not in your case yet": they go in, or they stay out. Which ones is read here again. */
export async function waitingAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let target = "";
  try {
    const show = getShow(toId(showId) ?? 0), reg = show && getRegistration(user.id, show.id), ids = reg ? waitingCards(reg, user.id) : [];
    if (!show) throw new ValidationError("That show is no longer listed");
    if (form.get("op") === "in" && ids.length) {
      const r = saying(sameOf(form), () => addUnlessMissing(user.id, show.id, ids, "on_floor"));
      refreshPricesLater(ids);
      target = `/my-shows/${show.slug}${!r.notices.length && asksPlaces(user.id, show.id, r.added) ? "/tables" : ""}?added=${r.added}&skipped=${r.alreadyInCase}&sold=${r.skippedSold}${noticeParam(r)}`;
    }
    endWaiting(user.id, show.id);
  } catch (e) {
    return refused(e);
  }
  refresh();
  if (target) redirect(target);
  return { said: "They stay out of your case" };
}

/** "6 older cards can be read better", and that some moved to another kind. A yes is to the names that stood on the page. */
export async function readAgainAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let n: number;
  const op = form.get("op");
  try {
    const changed = answerReadAgain(user.id, op === "yes" ? "yes" : op === "seen" ? "seen" : "no", form.getAll("card").map(String));
    // A name that says less beside the card can find what it goes for.
    refreshPricesLater(changed, true);
    n = changed.length;
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  return { said: op === "yes" ? `${plural(n, "card")} changed` : op === "seen" ? "All right" : "They stay as you wrote them" };
}

/** "You have 19 cards twice": one of each, two again, or left as they are. */
export async function twiceAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const op = form.get("op");
  let said: string;
  try {
    if (op === "one") {
      const { one, both } = keepOne(user.id, toIds(form.getAll("card").map(String)), form.get("copies") === "list" ? "list" : "was");
      said = `${plural(one, "card")} ${one === 1 ? "is" : "are"} there once now${both ? `. ${both} ${both === 1 ? "stays" : "stay"} twice, because somebody waits for ${both === 1 ? "it" : "them"} or ${both === 1 ? "it is" : "they are"} part of a deal` : ""}`;
    } else if (op === "undo") { const n = twoAgain(user.id); said = n ? `${plural(n, "card")} ${n === 1 ? "is" : "are"} there twice again` : "Nothing to undo: they were changed or sold since"; }
    else { leaveTwice(user.id); said = "All right"; }
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  revalidatePath("/cards", "layout");
  return { said };
}

/** "Bring over my last case": what it holds is read here again, not taken from the page. */
export async function lastCaseAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let target: string;
  try {
    const show = getShow(toId(showId) ?? 0), last = show && lastCase(user.id, show.id);
    if (!show) throw new ValidationError("That show is no longer listed");
    if (!last || last.pick) throw new ValidationError("Everything from your last case is here already");
    // One question, and not one for each place in the case.
    const answer = sameOf(form);
    saying(answer, () => askFirst(user.id, show.id, last.cards.filter((c) => c.location !== "off_site").map((c) => c.card_id)));
    const sum: { added: number; skipped: number; sold: number; notices: number[]; tickOff?: true; stay: number } = { stay: 0, added: 0, skipped: 0, sold: 0, notices: [] };
    for (const location of LOCATIONS) {
      const ids = last.cards.filter((c) => c.location === location).map((c) => c.card_id);
      if (!ids.length) continue;
      const r = saying(answer, () => addUnlessMissing(user.id, show.id, ids, location));
      sum.added += r.added; sum.skipped += r.alreadyInCase; sum.sold += r.skippedSold; sum.notices.push(...r.notices); sum.tickOff ??= r.tickOff; sum.stay += r.stay ?? 0;
    }
    refreshPricesLater(last.cards.map((c) => c.card_id));
    target = `/my-shows/${show.slug}?added=${sum.added}&skipped=${sum.skipped}&sold=${sum.sold}${noticeParam(sum)}`;
  } catch (e) {
    return refused(e);
  }
  refresh();
  redirect(target);
}

export async function applyListAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let target: string;
  try {
    const show = getShow(toId(showId) ?? 0);
    const location = oneOf(form.get("location"), LOCATIONS);
    const listId = toId(form.get("list"));
    if (!show) throw new ValidationError("That show is no longer listed");
    if (!location || !listId) throw new ValidationError("Pick a list and where the cards will be");
    const ids = getList(user.id, listId).cards.map((c) => c.id);
    const r = saying(sameOf(form), () => addUnlessMissing(user.id, show.id, ids, location, str(form.get("table"), 20)));
    refreshPricesLater(ids);
    target = `/my-shows/${show.slug}${!r.notices.length && asksPlaces(user.id, show.id, r.added) ? "/tables" : ""}?added=${r.added}&skipped=${r.alreadyInCase}&sold=${r.skippedSold}${noticeParam(r)}`;
  } catch (e) {
    return { ...refused(e), values: typedValues(form) };
  }
  refresh();
  redirect(target);
}

/**
 * The case page asks before a tap that closes someone's reservation. If a request came in after the page was loaded the
 * vendor has not been asked, so stop here: the refreshed page shows the request and the next tap asks.
 */
function unseenHolds(userId: number, ids: number[], status: ShowCardStatus | undefined, sure: boolean): ActionResult | null {
  if (!status || sure) return null;
  if (!holdEffect(holdsForIds(userId, ids), status)) return null;
  refresh();
  return { ok: false, message: "Someone asked for a card here since this page loaded, so nothing was changed. Check the request on the card, then tap again." };
}

/**
 * One tap on a card's location or status switch. `sure`: the vendor confirmed what happens to open reservations. Several copies: `saw` is how
 * many the phone showed, `hold` the hold whose copy goes, "aside" for one put aside by hand, or "other" for somebody who had none, `took` how many they took, `patch.aside` how many are to be put aside, and `went` in the answer the row of the copy that went, for Undo, which says `whole`: all that went in that sale.
 */
export async function setCardAction(showCardId: number, patch: { location?: string; status?: string; aside?: number }, sure = false, copies?: { saw: number; hold?: number | "aside" | "other" | `note ${number}`; took?: number }, whole = false): Promise<ActionResult & { went?: number }> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let went: number | undefined;
  try {
    const id = toId(showCardId) ?? 0, hold = typeof copies?.hold === "string" ? undefined : toId(copies?.hold), saw = toId(copies?.saw);
    const note = Number(/^note (\d{1,15})$/.exec(String(copies?.hold ?? ""))?.[1]) || 0;
    const location = oneOf(patch?.location, LOCATIONS);
    const status = oneOf(patch?.status, SHOW_CARD_STATUSES);
    if (typeof patch?.aside === "number") setAside(user.id, id, patch.aside);
    else if (!location && !status) throw new ValidationError("Nothing to change");
    const stop = unseenHolds(user.id, [id], status, sure === true);
    if (stop) return stop;
    if (location) setLocation(user.id, id, location);
    if (hold && (status === "sold" || status === "traded")) went = completeReservation(user.id, hold, status, false, toId(copies?.took)).show_card_id;
    // The one that was aside for "red cap".
    else if (note && (status === "sold" || status === "traded")) went = sellAside(user.id, id, note, status, saw);
    else if (status) went = setStatus(user.id, id, status, undefined, false, saw, copies?.hold === "aside", copies?.hold === "other", whole === true).id;
  } catch (e) {
    // Another phone was first: this one shows how it is now.
    if (copies) refresh();
    return failure(e);
  }
  refresh();
  return { ok: true, message: "Saved", went };
}

/** For whom a card is put aside ("say"), and "Let it go" ("go"). `id`: which of several, 0 for one without a word. */
export async function asideAction(showCardId: number, what: "say" | "go", id: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  try {
    if (what === "go") letAsideGo(user.id, toId(showCardId) ?? 0, toId(id) ?? 0);
    else sayAside(user.id, toId(showCardId) ?? 0, { word: str(form.get("word"), 80), back: str(form.get("back"), 10), id: toId(id) ?? 0 });
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  refresh();
  return { said: what === "go" ? "Back on sale." : "Saved." };
}

/** "What did you get?", after a card was marked traded. */
export async function tookInAction(showCardId: number, line: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let name: string;
  try {
    const came = takeIn(user.id, toId(showCardId) ?? 0, typeof line === "string" ? line.slice(0, 200) : "");
    refreshPricesLater([came.card_id]);
    name = came.name;
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: `${name} is in your case` };
}
/** The trade did not happen. `out`: the card that came for it goes too. */
export async function tradeBackAction(showCardId: number, status: string, out: boolean): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    tradeBack(user.id, toId(showCardId) ?? 0, status === "reserved" ? "reserved" : "available", out === true);
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: "Saved" };
}

export async function bulkCaseAction(showCardIds: number[], patch: { location?: string; status?: string; /** One of several tables, "" for not said. */ table?: string; /** Sold or traded: to whoever had them on hold, or to somebody else. */ to?: string }, sure = false): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let n: number;
  const went = { pieces: 0, several: false };
  try {
    if (typeof patch?.table === "string") {
      const table = patch.table.slice(0, 20);
      moveToTable(user.id, toIds(showCardIds ?? []), table);
      refresh();
      return { ok: true, message: table ? `${plural(showCardIds.length, "card")} at ${table} now` : `Which table: not said, for ${plural(showCardIds.length, "card")}` };
    }
    const location = oneOf(patch?.location, LOCATIONS);
    const status = oneOf(patch?.status, SHOW_CARD_STATUSES);
    if (!location && !status) throw new ValidationError("Nothing to change");
    const stop = unseenHolds(user.id, toIds(showCardIds ?? []), status, sure === true);
    if (stop) return stop;
    n = bulkUpdateCase(user.id, toIds(showCardIds ?? []), { ...(location ? { location } : {}), ...(status ? { status, to: oneOf(patch.to, ["holder", "other"] as const) } : {}) }, went);
  } catch (e) {
    return failure(e);
  }
  refresh();
  // One of several went, or as many as somebody had on hold: then "2 cards" does not say what is gone.
  return { ok: true, message: went.several ? `${plural(went.pieces, "piece")} marked ${patch.status}, of ${plural(n, "card")}` : `Updated ${plural(n, "card")}` };
}

export async function removeFromCaseAction(showCardIds: number[]): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let n: number;
  try {
    const ids = toIds(showCardIds ?? []);
    n = removeManyFromCase(user.id, ids, ids.length > 1);
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: `Took ${plural(n, "card")} out of the case. ${n === 1 ? "It is" : "They are"} still in your collection.` };
}
/** "Undo", right after that. */
export async function backIntoCaseAction(showId: number, cardIds: number[]): Promise<ActionResult & { /** Whose hold could not be brought back. */ lost?: LostHold[] }> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let n: number;
  const got = { back: 0, lost: [] as LostHold[] };
  try {
    n = backIntoCase(user.id, toId(showId) ?? 0, toIds(cardIds ?? []), got);
    if (!n && !got.lost.length) throw new ValidationError("Nothing was put back. It is in your case already, or it was sold or lent somewhere else.");
  } catch (e) {
    return failure(e);
  }
  refresh();
  if (!n) return { ok: false, message: "It is not in your case, because it was sold or lent somewhere else.", lost: got.lost };
  const holds = got.back ? `, with ${n === 1 ? "its" : "their"} holds` : "";
  return { ok: true, message: `${n === 1 ? "It is" : `${plural(n, "card")} are`} back in your case${holds}.`, ...(got.lost.length && { lost: got.lost }) };
}
/** "Message Drew", whose hold could not be brought back. */
export async function writeToLostAction(entry: number, person: number): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let thread: number;
  try {
    const at = lostHold(user.id, toId(entry) ?? 0, toId(person) ?? 0);
    if (!at) throw new ValidationError("That hold is not there any more");
    thread = getOrCreateThread(person, user.id, { showId: at.show_id, wordless: true }).id;
  } catch (e) {
    return failure(e);
  }
  redirect(`/inbox/${thread}`);
}
