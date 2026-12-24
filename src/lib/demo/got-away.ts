// Cards that got away at the show that is over (./past-day), for the attendee; and one of them that several people came close to, for
// the vendor. Its dates move with that show: rollPastDay covers holds, walks and what was sold.
import type { Show } from "@/lib/types";
import { type Demo, Missing } from "./kit";
import { PAST_SHOW } from "./past-day";

export function gotAwayThere(d: Demo): void {
  d.step(() => {
    const show = d.db.prepare("SELECT * FROM shows WHERE organizer_id = ? AND name = ?").get(d.user("organizer"), PAST_SHOW.name) as Show | undefined;
    if (!show) throw new Missing("the past show");
    const fan = d.user("fan");
    const at = (hours: number) => new Date(Date.parse(`${show.starts_on}T15:00:00Z`) + hours * 3600_000).toISOString();
    const entry = (vendor: string, name: string, variant: string) => d.untouched(d.at(show, vendor, name, variant).id);
    const saved = (who: number, card: number, hours: number) => d.db.prepare("INSERT OR IGNORE INTO walk_cards (user_id, show_card_id, saved_at) VALUES (?, ?, ?)").run(who, card, at(hours));
    d.db.prepare("INSERT INTO reservations (show_card_id, requester_id, status, created_at, updated_at) VALUES (?, ?, 'cancelled', ?, ?)")
      .run(entry("modern", "Gardevoir ex", "Special Illustration Rare"), fan, at(1), at(5));
    const sold = entry("vintage", "Wigglytuff", "Reverse Holo"), ledian = entry("vintage", "Ledian", "Holo");
    d.db.prepare("UPDATE show_cards SET status = 'sold', updated_at = ? WHERE id = ? AND status = 'available'").run(at(3), sold);
    saved(fan, sold, -20);
    ["fan", "sam", "jo", "marcus"].forEach((who, i) => saved(d.user(who), ledian, -18 + i));
  });
}
