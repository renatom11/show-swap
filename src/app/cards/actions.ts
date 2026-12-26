"use server";

import { saying } from "@/lib/data";
import { sameAnswer } from "@/lib/same-day";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { tapId } from "@/lib/tap";
import {
  INTENTS, LOCATIONS, ValidationError, addCardsToList, bulkDeleteCards, bulkSetIntent, createCard,
  cardIdsInCase, counted, createList, deleteCard, getShow, listMyCards, aboutGone, fileListsOf, lookAgain, looksRight, markGone, putBack, notSold, once, oneFewer, oneMore, openEntry, sellMine, unsell, noticesForCards, settleNotes, updateCard, whyNothingChecked, wentOf, withoutValue, type CardInput, type NoValue, getMyCard,
} from "@/lib/data";
import type { Card } from "@/lib/types";
import { refreshPrices } from "@/lib/pricing";
import { addUnlessMissing } from "../_lib/missing";
import { TICK_OFF } from "@/lib/tables/none";
import { refreshPricesLater } from "../_lib/prices";
import { plural } from "@/components/format";
import { cardErrors, type CardErrors } from "./_lib/check";
import { MAX_COUNT, oneOf, toId, toIds, type ActionResult } from "./_lib/options";
import { SIGNED_OUT, failure, str } from "./_lib/server";
import { askedToo, holdEffect } from "@/app/my-shows/_lib/holdWords";
import { holdsForIds } from "@/app/my-shows/_lib/holds";

function refresh() {
  revalidatePath("/cards", "layout");
  revalidatePath("/my-shows", "layout");
}

/** Intent and notes: the fields ShowSwap owns and an import never overwrites. There is no price to set. */
export async function quickEditCard(
  cardId: number,
  /** Only the quantity: what the file could not say. */
  patch: { intent: string; notes: string; quantity?: number } | { quantity: number },
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    const id = toId(cardId);
    const said = patch && "intent" in patch ? patch : null, intent = said && oneOf(said.intent, INTENTS), quantity = patch?.quantity;
    if (!id || (!intent && (said || quantity === undefined))) throw new ValidationError("Pick what this card is for");
    if (quantity !== undefined && !(Number.isInteger(quantity) && quantity >= 0 && quantity <= MAX_COUNT)) throw new ValidationError("Type how many you have, 1 or more");
    if (said && intent) updateCard(user.id, id, { intent, notes: String(said.notes ?? "").slice(0, 2000) });
    if (quantity !== undefined) counted(user.id, id, quantity);
    looksRight(user.id, [id]);
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: "Saved" };
}

/** "One fewer, not sold here", or its Undo. `saw`: how many the page said. */
export async function oneFewerAction(cardId: number, saw: number, undo = false): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const id = toId(cardId) ?? 0, n = toId(saw) ?? 0, left = undo === true ? n + 1 : n - 1;
  try {
    (undo === true ? oneMore : oneFewer)(user.id, id, n);
  } catch (e) {
    return failure(e);
  }
  refresh();
  revalidatePath("/shows", "layout");
  return { ok: true, message: `${left === 1 ? "1 copy" : `${left.toLocaleString("en-US")} copies`} now`, ...(undo !== true && { fewer: { id, n: left } }) };
}

/** Notes that came from a file and were public at once: they stay so, or only the vendor sees them from now on. */
export async function settleNotesAction(stay: boolean): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    settleNotes(user.id, stay === true);
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: stay === true ? "Buyers can go on reading them." : "Only you see them now." };
}

export async function bulkIntent(cardIds: number[], intent: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let n: number;
  try {
    const value = oneOf(intent, INTENTS);
    if (!value) throw new ValidationError("Pick what these cards are for");
    n = bulkSetIntent(user.id, toIds(cardIds ?? []), value);
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: `Updated ${plural(n, "card")}` };
}

/** `list` is an existing list id, or a name for a new list. */
export async function bulkAddToList(cardIds: number[], list: { id?: number; newName?: string }): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let message: string;
  try {
    const ids = toIds(cardIds ?? []);
    if (!ids.length) throw new ValidationError("Select some cards first");
    const listId = toId(list?.id);
    if (listId) {
      const added = addCardsToList(user.id, listId, ids);
      message = added === ids.length ? `Added ${plural(added, "card")} to the list` : `Added ${plural(added, "card")}. The rest were already in the list.`;
    } else {
      const created = createList(user.id, String(list?.newName ?? ""), ids);
      message = `Made the list “${created.name}” with ${plural(ids.length, "card")}`;
    }
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message };
}

export async function bulkAddToShow(cardIds: number[], showId: number, location: string, /** To the question that came first. */ same?: unknown): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let message: string;
  try {
    const ids = toIds(cardIds ?? []);
    const id = toId(showId);
    const where = oneOf(location, LOCATIONS);
    if (!ids.length) throw new ValidationError("Select some cards first");
    if (!id || !where) throw new ValidationError("Pick a show and where the cards will be");
    const show = getShow(id);
    const r = saying(sameAnswer(same), () => addUnlessMissing(user.id, id, ids, where));
    refreshPricesLater(ids);
    message = `Added ${plural(r.added, "card")} to your case${show ? ` for ${show.name}` : ""}`;
    if (r.alreadyInCase) message += `. ${plural(r.alreadyInCase, "card")} already in it.`;
    if (r.skippedSold) message += `${message.endsWith(".") ? "" : "."} ${plural(r.skippedSold, "card")} left out: sold, traded or with somebody else.`;
    if (r.stay) message += `${message.endsWith(".") ? "" : "."} ${plural(r.stay, "card")} ${r.stay === 1 ? "stays" : "stay"} at your other show.`;
    if (r.tickOff) message += `${message.endsWith(".") ? "" : "."} ${TICK_OFF}`;
    if (r.notices.length) message += `. ${plural(r.notices.length, "slab")} left out: there is a notice about ${r.notices.length === 1 ? "it. Open the card" : "them. Open each card"} to read it.`;
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message };
}

export async function bulkDelete(cardIds: number[]): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let n: number;
  try {
    n = bulkDeleteCards(user.id, toIds(cardIds ?? []));
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: `Deleted ${plural(n, "card")}` };
}

/**
 * The "Refresh market values" button: check the sources now for the vendor's cards (those in their case for
 * `showId`, or the whole collection) and say what happened. Unlike the background refresh this one is awaited.
 */
export async function refreshMarketValues(showId?: number): Promise<ActionResult & { none?: NoValue[] }> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let message: string, ids: number[];
  try {
    const show = toId(showId);
    ids = show ? cardIdsInCase(user.id, show) : listMyCards(user.id, { limit: 2000 }).map((c) => c.id);
    if (!ids.length) return { ok: true, message: "No cards to check yet." };
    // Anything checked within the hour is left alone, so tapping twice does not ask the sources twice.
    const missed = new Set<number>(), r = await refreshPrices(ids, { maxAgeHours: 1, retry: true, missed });
    if (!r.checked && !r.failed) return { ok: true, message: whyNothingChecked(ids), none: withoutValue(user.id, ids) };
    message = `${plural(r.checked, "card")} checked, ${r.updated.toLocaleString("en-US")} updated`;
    if (missed.size) {
      const got = r.checked - missed.size;
      message = `${got > 0 ? `${plural(got, "card")} checked, ${r.updated.toLocaleString("en-US")} updated. ` : ""}No answer from the price sites about ${plural(missed.size, "card")}. Wait a minute and tap again`;
    } else if (r.failed) message += `, ${r.failed.toLocaleString("en-US")} could not be reached`;
  } catch (e) {
    console.error("market value refresh failed", e);
    return { ok: false, message: "Could not reach the price sources just now. The values you see are the last ones we saved." };
  }
  refresh();
  return { ok: true, message: `${message}.`, none: withoutValue(user.id, ids) };
}

export interface CardFormState {
  error?: string;
  /** What is wrong, by its field. */
  errors?: CardErrors;
  /** What was typed, sent back with an error so the form can refill itself (React clears a form after its action runs). */
  values?: Record<string, string>;
}

const CARD_FIELDS = [
  "name", "category", "set_name", "card_number", "year", "variant", "condition", "grader", "grade", "cert_number",
  "quantity", "image_url", "notes", "intent",
] as const;
function typed(form: FormData): Record<string, string> {
  return Object.fromEntries(CARD_FIELDS.map((k) => [k, str(form.get(k), 2000)]));
}

function readCard(form: FormData): CardInput {
  const yearRaw = str(form.get("year"), 10);
  const qtyRaw = str(form.get("quantity"), 10);
  if (yearRaw && !/^\d{4}$/.test(yearRaw)) throw new ValidationError("Year: use four digits, like 1999");
  if (qtyRaw && !/^\d{1,6}$/.test(qtyRaw)) throw new ValidationError("Quantity must be a whole number");
  const image = str(form.get("image_url"), 1000);
  if (image && !/^https?:\/\//i.test(image)) throw new ValidationError("Photo link must start with http:// or https://");
  const intent = oneOf(form.get("intent"), INTENTS);
  if (!intent) throw new ValidationError("Pick what this card is for");
  return {
    name: str(form.get("name"), 200),
    category: str(form.get("category"), 80),
    set_name: str(form.get("set_name"), 200),
    card_number: str(form.get("card_number"), 40),
    year: yearRaw ? Number(yearRaw) : null,
    variant: str(form.get("variant"), 120),
    condition: str(form.get("condition"), 80),
    grader: str(form.get("grader"), 20),
    grade: str(form.get("grade"), 20),
    cert_number: str(form.get("cert_number"), 40),
    quantity: qtyRaw ? Number(qtyRaw) : 1,
    image_url: image,
    notes: str(form.get("notes"), 2000),
    intent,
  };
}

/** Create when `cardId` is null, otherwise update. Bound from the card form. */
export async function saveCard(cardId: number | null, _prev: CardFormState, form: FormData): Promise<CardFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typed(form) };
  let card: Card;
  try {
    const input: Partial<CardInput> & Pick<CardInput, "name"> = readCard(form), before = cardId === null ? null : getMyCard(user.id, toId(cardId) ?? 0);
    const errors = cardErrors({ grader: input.grader ?? "", grade: input.grade ?? "", quantity: input.quantity ?? 1 }, before && { grader: before.grader, grade: before.grade, quantity: before.quantity });
    if (errors.grade || errors.quantity) return { error: `Not saved. Look at the ${[errors.grade && "grade", errors.quantity && "quantity"].filter(Boolean).join(" and the ")}`, errors, values: typed(form) };
    // The form always says how many. Unchanged on a card that is marked traded, that is no word that it is theirs again: "I still have it" is.
    if (cardId !== null && input.quantity === 1 && wentOf(user.id, [cardId]).get(cardId)?.as === "traded") delete input.quantity;
    card = cardId === null ? once(user.id, await tapId(), () => createCard(user.id, input)) : updateCard(user.id, toId(cardId) ?? 0, input);
    looksRight(user.id, [card.id]);
    // New details can change what the sources say the card goes for.
    refreshPricesLater([card.id], true);
  } catch (e) {
    return { error: failure(e).message, values: typed(form) };
  }
  refresh();
  // It was read off a slab at a show: back to the scanner, with the new card on it.
  const scan = str(form.get("scan"), 100);
  if (cardId === null && /^[a-z0-9-]+$/.test(scan)) redirect(`/my-shows/${scan}/scan?added=${card.id}`);
  // Somebody says that this very slab went missing: its page has the notice.
  if (noticesForCards(user.id, [card.id]).size) redirect(`/cards/${card.id}`);
  const from = str(form.get("case"), 200);
  if (cardId !== null && /^[a-z0-9-]+$/.test(from)) redirect(`/my-shows/${from}#card-${card.id}`);
  redirect(cardId === null ? "/cards?saved=added" : "/cards?saved=updated");
}

/** What has to be answered before a card in a case, or one somebody has on hold, is marked sold from My cards. */
export interface SoldAsk { question: string; effect: string; who: { id: number; name: string }[] }
/** "Sold it" in My cards. `sure`: the question was answered, with the hold of whoever took it when it was one of them. */
export async function soldItAction(cardId: number, n: number, saw: number, sure = false, hold?: number): Promise<ActionResult & { ask?: SoldAsk }> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const id = toId(cardId) ?? 0, many = toId(n) ?? 0;
  try {
    const at = sure === true ? null : openEntry(user.id, id);
    if (at) {
      const holds = holdsForIds(user.id, [at.show_card_id]), who = holds.flatMap((h) => h.holders ?? []).filter((h) => many === 1 || (h.n ?? 1) > 1).slice(0, 4);
      return { ok: false, message: "", ask: {
        question: who.length ? (many > 1 ? "Who took them?" : "Who took it?") : `${many > 1 ? "They are" : "It is"} in your case at ${at.show}. Mark ${many > 1 ? `${many} of them` : "it"} sold there too?`,
        effect: who.length ? askedToo(holds) : holdEffect(holds, "sold"), who,
      } };
    }
    sellMine(user.id, id, many, toId(saw) ?? 0, toId(hold));
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: many > 1 ? `${many} marked sold` : "Marked sold", sold: { id, n: many } };
}
export async function undoSoldAction(cardId: number, n: number): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    unsell(user.id, toId(cardId) ?? 0, toId(n) ?? 1);
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: "Not sold after all. It counts again" };
}

const promised = (names: string[]) => `${names.length === 1 ? "1 is" : `${names.length.toLocaleString("en-US")} are`} promised to somebody: ${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${(names.length - 5).toLocaleString("en-US")} more` : ""}. Answer that first.`;
/** "Mark as", "Sold or gone". Without `sure` it only says what that would be about. */
export async function goneAction(cardIds: number[], sure = false): Promise<ActionResult & { ask?: { question: string; left: string; n: number } }> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let gone: number[];
  try {
    const picked = toIds(cardIds ?? []), about = aboutGone(user.id, picked), n = about.ids.length, left = about.promised.length ? promised(about.promised) : "";
    if (!n) throw new ValidationError(left || "Those are marked sold or traded already");
    if (sure !== true) return { ok: false, message: "", ask: {
      question: `${plural(n, "card")}${about.cases.map((c, i) => `${i ? " and" : ","} ${n === 1 ? "" : `${c.n.toLocaleString("en-US")}${i ? "" : " of them"} `}in your case at ${c.show}`).join("")}. Visitors will not find ${n === 1 ? "it" : "them"} any more.`,
      left, n,
    } };
    gone = markGone(user.id, picked);
  } catch (e) {
    return failure(e);
  }
  refresh();
  revalidatePath("/shows", "layout");
  return { ok: true, message: `${plural(gone.length, "card")} marked sold or gone.`, gone };
}
const settled = async (cardIds: number[], how: (userId: number, ids: number[]) => number, says: (n: number) => string): Promise<ActionResult> => {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    const n = how(user.id, toIds(cardIds ?? []));
    refresh();
    revalidatePath("/shows", "layout");
    return { ok: true, message: `${plural(n, "card")} ${says(n)}.` };
  } catch (e) {
    return failure(e);
  }
};
export async function putBackAction(cardIds: number[]): Promise<ActionResult> {
  return settled(cardIds, putBack, (n) => (n === 1 ? "is back as it was" : "are back as they were"));
}
/** Cards with a cell that the import could not read: what was saved is right. */
export async function looksRightAction(cardIds: number[]): Promise<ActionResult> {
  const user = await getCurrentUser(), on = user ? fileListsOf(user.id).look : null, looked = toIds(cardIds ?? []).filter((id) => on?.has(id));
  const r = await settled(cardIds, looksRight, () => "settled");
  return r.ok && looked.length ? { ...r, looked } : r;
}
export async function lookAgainAction(cardIds: number[]): Promise<ActionResult> {
  return settled(cardIds, lookAgain, (n) => (n === 1 ? "is on the list again" : "are on the list again"));
}

/** It was marked sold in a case that is gone: the card counts again. */
export async function notSoldAction(cardId: number, _prev: CardFormState, _form: FormData): Promise<CardFormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    notSold(user.id, toId(cardId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  return {};
}

export async function removeCard(cardId: number, _prev: CardFormState, _form: FormData): Promise<CardFormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    deleteCard(user.id, toId(cardId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  redirect("/cards?saved=deleted");
}
