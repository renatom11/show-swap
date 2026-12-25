// Pointing a phone at a slab: everything the scanning screens compare a cert number with. The comparing itself is src/lib/scan/cert.ts and
// runs on the phone, so that it takes no signal. ShowSwap knows a slab only by the number somebody typed or imported. It asks no grading
// company and says nothing about whether a slab is genuine.
import { nameAt } from "./old-names";
import { getDb } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import { cardTitle, type Clock } from "@/lib/format";
import { normCert, type HasCert } from "@/lib/scan/cert";
import type { Card, CardLocation, ShowCardStatus } from "@/lib/types";
import { getCase } from "./case";
import { updateCard } from "./cards";
import { NotAllowedError, ValidationError } from "./errors";
import { HANDED, MARKED_GONE } from "./handed";
import { tablesAt } from "./handshake";
import { lotTags } from "./lot-guard";
import { caseValues, marketValues, type MarketValue } from "./market";
import { packList, type PackCard, type PackItem, type PackList, type PackState } from "./pack";
import { getShow } from "./shows";
import { assertActive } from "./standing";
import { chunks, placeholders } from "./util";

/** One of the vendor's own cards, with what a tap on it needs. A row of the packing list, but for every card with a cert number. */
export interface ScanCard extends PackCard, HasCert, Pick<PackItem, "reasons" | "promised" | "askers" | "waiting" | "back" | "open_trade" | "last_call" | "copies" | "aside" | "went"> {
  /** Null: not in the case for this show. */
  show_card_id: number | null;
  location: CardLocation;
  status: ShowCardStatus;
  state: PackState;
  group: PackItem["group"] | "suggest";
  lot: { lot_id: number; name: string } | null;
  /** Sold or traded at another show, and it was the only one. */
  elsewhere: boolean;
  /** Who is standing at the table with this card on their list. */
  here: string;
}
/** A graded card without a cert number: the slab nobody recognises may be this one. */
export interface NoCert { card_id: number; title: string; grader: string; grade: string }
export interface ScanDesk { cards: ScanCard[]; noCert: NoCert[]; read_at: string; show_vendor_id: number }

/** Vendor only. Every card of theirs with a cert number, and how it stands at this show. */
export function scanDesk(userId: number, showId: number, at?: Clock, read?: PackList): ScanDesk {
  // packList checks that they are a vendor here. The packing page has read it already.
  const list = read ?? packList(userId, showId, at);
  const all = getCase(list.show_vendor_id);
  const inCase = new Map(all.map((e) => [e.id, e]));
  const packed = new Map(list.items.map((i) => [i.card_id, i]));
  const hunted = new Map(list.suggestions.map((s) => [s.card_id, s.reasons]));
  const lots = lotTags(all.map((e) => e.show_card_id));
  const here = new Map<number, string[]>();
  if (list.phase !== "past") for (const t of tablesAt(userId, showId, at)) for (const c of t.case_cards) if (c.show_card_id !== null) here.set(c.show_card_id, [...(here.get(c.show_card_id) ?? []), t.other_name]);

  const graded = getDb()
    .prepare(`SELECT c.* FROM cards c WHERE c.owner_id = ? AND (c.cert_number <> '' OR c.grader <> '') AND NOT ${HANDED("c")} ORDER BY c.name COLLATE NOCASE, c.id`)
    .all(userId) as Card[];
  const known = graded.filter((c) => normCert(c.cert_number));
  const loose = known.filter((c) => !inCase.has(c.id)).map((c) => c.id);
  const sold = new Set(
    chunks(loose).flatMap(
      (part) =>
        getDb()
          .prepare(
            `SELECT c.id FROM cards c WHERE c.quantity <= 1 AND c.id IN (${placeholders(part.length)})
             AND ${MARKED_GONE("c")}`,
          )
          .all(...part) as { id: number }[],
    ).map((r) => r.id),
  );
  const values = { ...marketValues(loose), ...caseValues(list.show_vendor_id, all.map((e) => ({ card_id: e.id }))) };
  return {
    cards: known.map((c): ScanCard => {
      const e = inCase.get(c.id);
      const i = packed.get(c.id);
      const who = e ? here.get(e.show_card_id) : undefined;
      return {
        card_id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant,
        condition: c.condition, grader: c.grader, grade: c.grade, image_url: c.image_url, intent: c.intent, value: (values[c.id] as MarketValue | undefined) ?? null,
        cert: c.cert_number, show_card_id: e?.show_card_id ?? null, location: e?.location ?? "off_site", status: e?.status ?? "available",
        state: i?.state ?? "todo", group: i?.group ?? (e ? "rest" : "suggest"), reasons: i?.reasons ?? hunted.get(c.id) ?? [], promised: i?.promised ?? [],
        askers: i?.askers ?? 0, waiting: i?.waiting ?? 0, back: i?.back ?? false, open_trade: i?.open_trade ?? false, last_call: i?.last_call ?? false,
        lot: e ? (lots.get(e.show_card_id) ?? null) : null, elsewhere: sold.has(c.id), here: who?.join(" and ") ?? "",
        ...(i?.copies && { copies: i.copies, aside: i.aside }), ...(i?.went && { went: i.went }),
      };
    }),
    noCert: graded.filter((c) => !normCert(c.cert_number)).map((c) => ({ card_id: c.id, title: cardTitle(c), grader: c.grader, grade: c.grade })),
    read_at: list.read_at, show_vendor_id: list.show_vendor_id,
  };
}

/** Owner only. "It is this one": give a card that had no cert number the one on the slab. A number that is there is never replaced. */
export function setCert(userId: number, cardId: number, cert: string): Card {
  assertActive(userId);
  const text = cert.trim().slice(0, 40);
  const n = normCert(text);
  if (n.length < 5) throw new ValidationError("That is not a cert number");
  const mine = getDb().prepare("SELECT id, name, grader, cert_number FROM cards WHERE owner_id = ? AND (id = ? OR cert_number <> '')").all(userId, cardId) as Pick<Card, "id" | "name" | "grader" | "cert_number">[];
  const card = mine.find((c) => c.id === cardId);
  if (!card) throw new NotAllowedError("That card is not yours");
  if (normCert(card.cert_number) === n) return updateCard(userId, cardId, {});
  if (normCert(card.cert_number)) throw new ValidationError(`${card.name} already has cert ${card.cert_number}`);
  const other = mine.find((c) => c.id !== cardId && normCert(c.cert_number) === n && c.grader.toUpperCase() === card.grader.toUpperCase());
  if (other) throw new ValidationError(`Your ${other.name} already has that cert number`);
  return updateCard(userId, cardId, { cert_number: text });
}

/** A slab in somebody's case at a show. Public, like the card's page, which shows the cert number too. */
export interface ShowSlab extends HasCert {
  show_card_id: number; name: string; set_name: string; year: number | null; variant: string; condition: string; grade: string; status: ShowCardStatus; location: CardLocation; vendor_id: number; vendor_name: string; booth: string;
}
/** Every slab with a cert number at a show, for a phone that has no copy of it. Cases that were taken down are not in it, nor cards shown for a collector: their page does not say the number either. */
export function slabsAtShow(showId: number): ShowSlab[] {
  if (!getShow(showId)) return [];
  return (getDb()
    .prepare(
      `SELECT sc.id AS show_card_id, c.cert_number AS cert, c.grader AS grader, c.grade AS grade, c.name AS name, c.set_name AS set_name,
              c.year AS year, c.variant AS variant, c.condition AS condition,
              sc.status AS status, sc.location AS location, u.id AS vendor_id, u.name AS vendor_name, ${CARD_BOOTH} AS booth
       FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id JOIN users u ON u.id = sv.user_id
       WHERE sv.show_id = ? AND sv.removed_at = '' AND sc.lent = 0 AND c.cert_number <> '' ORDER BY sc.id`,
    )
    .all(showId) as ShowSlab[]).map((s) => ({ ...s, vendor_name: nameAt(showId, s.vendor_id, s.vendor_name) }));
}
