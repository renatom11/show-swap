// "Two binders": Casey and Dee, in two browsers, find a swap that is about even. Casey looks for Dee's Gyarados already, and Dee for
// Casey's Ampharos. Dee also wants the Lapras now, and the Gyarados comes with a value, as from an app. No session is left open: people
// start their own, and what the demo's accounts swap goes back after a quarter of an hour (src/lib/data/binders.ts).
import type { Demo } from "./kit";

export function twoBinders(d: Demo): void {
  d.want("dee", { query: "lapras fossil" });
  d.step(() => {
    d.db.prepare("UPDATE cards SET market_cents = 4200, source = 'collectr' WHERE id = ? AND market_cents IS NULL").run(d.own("dee", "Gyarados", "Base Set"));
  });
}
