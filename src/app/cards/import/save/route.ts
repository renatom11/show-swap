import { revalidatePath } from "next/cache";
import { INTENTS, SALES_SAID, asMeant, boughtToo, settleBought, dropBoxesAsCards, readLines, SOURCES, addCardsToList, countsIn, fileListsOf, noneLeft, noteFile, noteSalesSaid, notInFile, createList, fillSame, getRegistration, getShow, meantForCase, noteWaiting, listLists, listMyShows, noTableYet, noteLines, noteSeen, rowsByKey, updateCard, noticesForCards, myDigBoxes, sameCards, saveDigBox, saveImport, sawMissing, settled } from "@/lib/data";
import { addUnlessMissing } from "@/app/_lib/missing";
import { MIXED, boxOfLine, saysPrice, saysWords, withoutPrice } from "@/lib/dig/boxes";
import { refreshPricesLater } from "@/app/_lib/prices";
import { showPhase } from "@/lib/format";
import { namesPrice } from "@/lib/sell/kinds";
import { oneOf, toId } from "../../_lib/options";
import { failure } from "../../_lib/server";
import { importerLabel, json, lineOf, parse, readCards, readImportRequest, readSheet } from "../importing";
import type { ImportSaved } from "../types";

/** More than anybody types. */
const MOST_IDS = 300;
const MOST_COUNTED = 30;
/** Step 3 of the import: parse the same file again and save it. */
export async function POST(request: Request): Promise<Response> {
  const req = await readImportRequest(request);
  if (req instanceof Response) return req;
  // The preview told the browser which format it read; saving must use the same one.
  const source = oneOf(req.body.source, SOURCES);
  if (!source || source === "manual") return json({ error: "Start the import again: we lost track of the file format." }, 400);
  const sales = oneOf(req.body.sales, SALES_SAID) ?? undefined, defaultIntent = oneOf(req.body.defaultIntent, INTENTS) ?? "for_sale";

  const result = parse(req.csv, source, req.answers);
  if (result instanceof Response) return result;
  const sheet = readSheet(req, result, false), known = sheet ? [...sheet.known] : [], stays = known.filter(([, k]) => !k.gone);
  if (result.cards.length === 0 && !stays.length) return json({ error: "There are no cards in that file to save." }, 400);

  // The show they come from, when they have a table there: the same tap puts the cards in its case.
  const show = getShow(toId(req.body.show) ?? 0), reg = show && getRegistration(req.user.id, show.id), typed = req.body.typed === true;
  let saved, filled = 0, notHere = { count: 0, part: false }, look = 0, count: ImportSaved["count"] = { n: 0, cards: [] }, mine: number[] = [];
  try {
    // A note in a file can be meant for nobody else ("at PSA, back jan"). Buyers read it when the vendor says so.
    const { owned, all, keyed: whole, zeros } = readCards(req.user.id, result, req.typed), some = all.map((c) => c.quantity > 0), inFile = whole.filter((_, i) => some[i]);
    let cards = all.filter((_, i) => some[i]).map((c) => (!c.notes || req.body.showNotes === true && !namesPrice(c.notes) ? c : { ...c, notes: "", file_note: c.notes }));
    const before = new Set([...owned.values()].map((r) => r.id)), here: number[] = [];
    const found = sameCards(req.user.id, result.source, owned, inFile, req.typed), bought = boughtToo(req.user.id, owned, req.typed ? [] : inFile, found.rows.values()), yes = req.answers.same === "same";
    const { rows: twins, waits: open } = settled(found, bought.asks.size && !found.asks.size ? undefined : req.answers.same), waits = open || (bought.asks.size > 0 && !yes && req.answers.same !== "add"), keyed = yes ? asMeant(inFile, bought) : inFile;
    if (yes) cards = asMeant(cards, bought, (_, i) => inFile[i].dedupe_key);
    // A card of theirs changed, or one more came in, since they looked: the page asks, and so does this.
    if (waits) return json({ error: "Some of these may be cards that you have here already. Go back, read it again, and say whether they are." }, 409);
    // What an earlier file knew says nothing about this one.
    if (sales === undefined && !req.typed && [...countsIn(req.user.id, result.source, owned, keyed).values()].some((c) => c.asks)) return json({ error: "Copies were sold at your table. Go back, read the file again, and say whether they are already taken off in it." }, 409);
    here.push(...twins.values(), ...stays.map(([, k]) => k.id));
    for (const [at, k] of stays) if (sheet!.sheet.counts.has(at) && k.says !== k.have) updateCard(req.user.id, k.id, { quantity: k.says });
    filled = fillSame(req.user.id, keyed, twins) + (sheet ? readLines(req.user.id, sheet.old) : 0);
    if (sheet) dropBoxesAsCards(req.user.id, sheet.sheet.boxes);
    cards = cards.filter((_, i) => !twins.has(keyed[i].dedupe_key));
    noteSeen(req.user.id);
    saved = saveImport(req.user.id, result.source, cards.map((c) => (c.intent ? c : { ...c, intent: defaultIntent })), result.marketFrom, req.typed, sales ?? "");
    settleBought(req.user.id, bought, yes);
    if (sheet) {
      const rows = rowsByKey(req.user.id, result.source);
      noteLines(req.user.id, known.flatMap(([at, k]) => { const words = sheet.sheet.words.get(at); return words ? [[words, k.id] as const] : []; }));
      noteLines(req.user.id, whole.flatMap((c, i) => { const id = twins.get(c.dedupe_key) ?? rows.get(c.dedupe_key)?.id, words = sheet.sheet.words.get(lineOf(result.cards[i])); return id && words ? [[words, id] as const] : []; }));
    }
    if (sales !== undefined && !req.typed) noteSalesSaid(req.user.id, sales);
    if (req.body.zero === true) noneLeft(req.user.id, zeros.map((z) => ({ id: z.id, left: z.promised })), true);
    // Only noted down for whoever asks for it: nothing is marked, deleted or taken off a show here.
    const { rows, part } = notInFile(owned, whole, here);
    look = noteFile(req.user.id, result.source, [...saved.cardIds, ...here], typed ? [] : rows.map((r) => r.id), saved.doubts);
    const words = fileListsOf(req.user.id).look, ask = [...saved.sales].filter(([id]) => words.has(id));
    look -= ask.length;
    count = { n: ask.length, cards: ask.slice(0, MOST_COUNTED).map(([id, c]) => ({ id, ...c })) };
    if (!typed) notHere = { count: rows.length, part };
    // Every card on a line that was typed. Of a file only what is new: the rest was in My cards, where they left it.
    if (reg || req.body.sell === true) mine = meantForCase(req.user.id, typed ? [...saved.cardIds, ...here] : saved.cardIds.filter((id) => !before.has(id)));
  } catch (e) {
    return json({ error: failure(e).message }, 400);
  }

  // Look the cards up on the price sources once the vendor has their answer.
  refreshPricesLater(saved.cardIds, true);

  let put: ImportSaved["put"], putError: string | undefined, same: ImportSaved["same"];
  if (show && mine.length) {
    try {
      if (req.body.put === true) put = addUnlessMissing(req.user.id, show.id, mine, "on_floor");
    } catch (e) {
      ({ message: putError, same } = failure(e));
    }
    if (typed && !put) noteWaiting(req.user.id, show.id, mine);
  }

  const missing = [...noticesForCards(req.user.id, saved.cardIds).values()];
  sawMissing(req.user.id, missing.map((n) => n.id));
  const out: ImportSaved = { missing, created: saved.created, updated: saved.updated, filled, notInFile: notHere, look, count, ...((mine.length <= MOST_IDS || (same && mine.length <= 2000)) && { ids: mine }), ...(same && { same }), put, putError, sourceLabel: result.app ?? importerLabel(result.source), list: null,
    noTable: listMyShows(req.user.id).flatMap((s) => { const cards = showPhase(s) === "past" ? 0 : noTableYet(req.user.id, s.show_vendor_id); return cards ? [{ slug: s.slug, name: s.name, cards }] : []; }),
    leftOut: saved.leftOut.map((l) => ({ id: l.handover_id, title: l.title, where: l.show_name, copies: l.copies })) };
  if (req.typed) Object.assign(out, putBoxes(req.user.id, req.body.boxes));
  const listId = toId(req.body.listId);
  const newList = typeof req.body.newListName === "string" ? req.body.newListName.trim() : "";
  try {
    const lists = listId || newList ? listLists(req.user.id) : [];
    // A "new" list with the name of one the vendor already has means that list: do not make a twin.
    const target = listId ? lists.find((l) => l.id === listId) : lists.find((l) => l.name.toLowerCase() === newList.toLowerCase());
    if (listId && !target) {
      out.listError = "That list no longer exists.";
    } else if (target) {
      out.list = { id: target.id, name: target.name, added: addCardsToList(req.user.id, target.id, saved.cardIds) };
    } else if (newList) {
      const list = createList(req.user.id, newList, saved.cardIds);
      out.list = { id: list.id, name: list.name, added: saved.cardIds.length };
    }
  } catch (e) {
    out.listError = failure(e).message;
  }
  revalidatePath("/cards", "layout");
  revalidatePath("/my-shows", "layout");
  if (put) revalidatePath("/shows", "layout");
  return json(out);
}

/** "4 monster boxes" on a list of theirs is a box to dig through, and no card. One of that name that is there already stays as it is, and one they say is
 *  the same stays with the name and the words they chose. The line is kept with its box, so the same list brings nothing twice. */
function putBoxes(userId: number, said: unknown): Pick<ImportSaved, "boxes" | "boxError"> {
  const boxes: string[] = [];
  try {
    for (const b of (Array.isArray(said) ? said : []).slice(0, 20) as Record<string, unknown>[]) {
      const name = typeof b?.name === "string" && !saysPrice(b.name) ? b.name.trim() : "", says = typeof b?.says === "string" ? withoutPrice(b.says.slice(0, 2_000)) : "";
      const line = typeof b?.line === "string" ? b.line.slice(0, 120).trim() : "", had = myDigBoxes(userId), is = (b?.same ?? null) as Record<string, unknown> | null;
      const same = is && had.find((h) => h.key === is.key), here = same ?? boxOfLine(had, { name, says, line });
      let box = here;
      if (same) box = saveDigBox(userId, { ...same, name: (typeof is.name === "string" && !saysPrice(is.name) && is.name.trim()) || same.name, says: (typeof is.says === "string" && withoutPrice(is.says.slice(0, 2_000))) || same.says, lines: [...(same.lines ?? []), line] });
      else if (!here) box = saveDigBox(userId, { key: `l${crypto.randomUUID().slice(0, 12)}`, name, kind: b?.kind === "binder" ? "binder" : "box", says: says || MIXED, sort: "", lines: [line] });
      boxes.push(box!.name || saysWords(box!.says));
    }
  } catch (e) {
    return { boxes, boxError: failure(e).message };
  }
  return { boxes };
}
