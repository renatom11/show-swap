// "Send your list along": Priya, who comes to the later show, cannot make it to this one, and Casey keeps an eye open for a card of theirs. It
// is at a table Casey walks to anyway. Written rows: 4 for the list and a few for the want.
import { carryAlong, getAlong, sendAlong } from "@/lib/data";
import type { Demo } from "./kit";

export function sentAlong(d: Demo): void {
  const show = d.live.id, query = "enlightened strike";
  d.want("priya", { query, show_id: show });
  d.step(() => {
    const priya = d.user("priya"), want = d.db.prepare("SELECT id FROM wants WHERE user_id = ? AND query = ? AND paused = 0").get(priya, query) as { id: number } | undefined;
    if (!want) return;
    const list = sendAlong(priya, show, [want.id]);
    carryAlong(d.user("fan"), show, getAlong(priya, show).sent.find((l) => l.id === list)?.code ?? "");
  });
}
