// Test helpers (not used by the app).
import { resetDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import type { User } from "@/lib/types";
import { createUser } from "./accounts";

/** Fresh in-memory database. Call in beforeEach. */
export function freshDb(): void {
  process.env.SHOWSWAP_DB = ":memory:";
  resetDb();
}

let n = 0;
export function makeUser(name = "User"): User {
  n += 1;
  return createUser({ email: `u${n}-${Date.now()}@example.com`, name, password: "password1" });
}

export function imported(over: Partial<ImportedCard> & { name: string }): ImportedCard {
  return {
    category: "Pokemon", set_name: "", card_number: "", year: null, variant: "", condition: "", grader: "", grade: "",
    cert_number: "", quantity: 1, price_cents: null, market_cents: null, image_url: "", notes: "", external_id: "",
    dedupe_key: over.name.toLowerCase(),
    ...over,
  };
}
