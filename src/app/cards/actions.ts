"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  INTENTS, LOCATIONS, ValidationError, addCardsToCase, addCardsToList, bulkDeleteCards, bulkSetIntent, createCard,
  createList, deleteCard, getShow, updateCard, type CardInput,
} from "@/lib/data";
import { plural } from "@/components/format";
import { oneOf, toId, toIds, type ActionResult } from "./_lib/options";
import { SIGNED_OUT, failure, parseMoney, str } from "./_lib/server";

function refresh() {
  revalidatePath("/cards", "layout");
  revalidatePath("/my-shows", "layout");
}

/** Intent, asking price and notes: the fields ShowSwap owns and an import never overwrites. */
export async function quickEditCard(
  cardId: number,
  patch: { intent: string; price: string; notes: string },
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    const id = toId(cardId);
    const intent = oneOf(patch?.intent, INTENTS);
    if (!id || !intent) throw new ValidationError("Pick what this card is for");
    updateCard(user.id, id, {
      intent,
      price_cents: parseMoney(patch.price, "Asking price"),
      notes: String(patch.notes ?? "").slice(0, 2000),
    });
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: "Saved" };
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

export async function bulkAddToShow(cardIds: number[], showId: number, location: string): Promise<ActionResult> {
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
    const r = addCardsToCase(user.id, id, ids, where);
    message = `Added ${plural(r.added, "card")} to your case${show ? ` for ${show.name}` : ""}`;
    if (r.alreadyInCase) message += `. ${plural(r.alreadyInCase, "card")} already in it.`;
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

export interface CardFormState {
  error?: string;
  /** What was typed, sent back with an error so the form can refill itself (React clears a form after its action runs). */
  values?: Record<string, string>;
}

const CARD_FIELDS = [
  "name", "category", "set_name", "card_number", "year", "variant", "condition", "grader", "grade", "cert_number",
  "quantity", "price", "market", "image_url", "notes", "intent",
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
    price_cents: parseMoney(form.get("price"), "Asking price"),
    market_cents: parseMoney(form.get("market"), "Market value"),
    image_url: image,
    notes: str(form.get("notes"), 2000),
    intent,
  };
}

/** Create when `cardId` is null, otherwise update. Bound from the card form. */
export async function saveCard(cardId: number | null, _prev: CardFormState, form: FormData): Promise<CardFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typed(form) };
  try {
    const input = readCard(form);
    if (cardId === null) createCard(user.id, input);
    else updateCard(user.id, toId(cardId) ?? 0, input);
  } catch (e) {
    return { error: failure(e).message, values: typed(form) };
  }
  refresh();
  redirect(cardId === null ? "/cards?saved=added" : "/cards?saved=updated");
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
