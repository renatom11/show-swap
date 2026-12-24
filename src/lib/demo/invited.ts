// "What this hall is missing": people coming to the later show want modern Pokémon cards that no table there has listed, and its organizer has
// asked Paldea Pulls, who showed hundreds at the other one. What is wanted was in the demo already: this adds one invitation and its alert.
import { inviteVendor } from "@/lib/data";
import type { Demo } from "./kit";

export function invited(d: Demo): void {
  d.step(() => {
    const reg = d.db.prepare("SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?").get(d.live.id, d.user("modern")) as { id: number } | undefined;
    if (!reg) return;
    inviteVendor(d.user("organizer"), d.upcoming.id, "pokemon:new", reg.id);
    // On Cloudflare most tables arrive after this. The page counts again when it is opened, and finds their vendors.
    d.db.prepare("DELETE FROM hall_gaps WHERE show_id = ?").run(d.upcoming.id);
  });
}
