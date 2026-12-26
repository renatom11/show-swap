// "Give my cards to a vendor for the day": Casey has no table, so Vintage Vault shows one slab for them at A12. Both can open it and give it back, and Casey has
// more cards to try the whole way in with. Written straight: nobody wants an alert because the demo has grown. Added rows: the card, its search
// row, the entry in the case and the record.
import { cardTitle, nowIso } from "@/lib/format";
import { getRegistration, saveImport } from "@/lib/data";
import { nextEntry } from "@/lib/data/case-out";
import { touchShown } from "@/lib/data/shown";
import type { Card } from "@/lib/types";
import type { Demo } from "./kit";

export function shownForCasey(d: Demo): void {
  d.step(() => {
    const fan = d.user("fan"), vintage = d.user("vintage"), reg = getRegistration(vintage, d.live.id);
    if (!reg || reg.removed_at || d.has("SELECT 1 FROM lent_cards WHERE owner_id = ?", fan)) return;
    const [id] = saveImport(fan, "manual", [{
      name: "Nidoqueen", category: "Pokemon", set_name: "Jungle", card_number: "7/64", year: 1999, variant: "Holo Unlimited", condition: "", grader: "PSA", grade: "8", cert_number: "51830417", quantity: 1,
      market_cents: 6500, image_url: "", notes: "", external_id: "", dedupe_key: "demo:lent:nidoqueen",
    }]).cardIds;
    d.db.prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE id = ?").run(id);
    const card = d.db.prepare("SELECT * FROM cards WHERE id = ?").get(id) as Card, now = nowIso();
    const lent = Number(d.db.prepare("INSERT INTO lent_cards (show_id, owner_id, vendor_id, card_id, title, booth, at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(d.live.id, fan, vintage, id, cardTitle(card), reg.booth, now).lastInsertRowid);
    const entry = Number(d.db.prepare("INSERT INTO show_cards (id, show_vendor_id, card_id, location, added_at, updated_at, lent) VALUES (?, ?, ?, 'on_floor', ?, ?, ?)").run(nextEntry(), reg.id, id, now, now, lent).lastInsertRowid);
    d.db.prepare("UPDATE lent_cards SET show_card_id = ? WHERE id = ?").run(entry, lent);
    touchShown(id);
  });
}
