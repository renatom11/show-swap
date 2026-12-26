// What the page of a card says of its value and its shape before anybody opens anything, and the same two numbers in the copy of the show on a phone.
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example" }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); },
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import { MarketLine } from "@/components/told/MarketLine";
import { valuesOf } from "@/components/told/Notebook";
import { addCardsToCase, createShow, forgetPocket, getCase, marketValues, pocketUpdate, registerForShow, saveImport, updateCard, getCard, type MarketValue } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { unpack, type PocketUpdate } from "@/lib/pocket/format";
import { farApart } from "@/lib/pricing/types";
import { copyOf } from "@/lib/told/from";
import type { Show, User } from "@/lib/types";

let vendor: User, fan: User, show: Show, table: number;
async function draw(node: ReactNode): Promise<string> {
  const failed: unknown[] = [], stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "");
}
const text = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ([.,:])/g, "$1");
/** What stands in one element of the page, by its mark. */
const part = (page: string, mark: string) => text(new RegExp(`<(\\w+)[^>]*${mark}[^>]*>([^]*?)</\\1>`).exec(page)?.[2] ?? "").trim();
const open = async (id: number) => draw(await (CardPage as (p: unknown) => Promise<ReactNode>)({ params: Promise.resolve({ slug: show.slug, showCardId: String(id) }), searchParams: Promise.resolve({}) }));
/** A card in the case with a number in the vendor's file, and one from eBay when there is one. */
function put(name: string, over: Partial<Parameters<typeof imported>[0]>, file: number | null, ebay?: number): { id: number; at: number } {
  const [id] = saveImport(vendor.id, "collectr", [imported({ category: "Basketball", set_name: "Prizm", market_cents: file, dedupe_key: name, ...over, name })]).cardIds;
  addCardsToCase(vendor.id, show.id, [id]);
  if (ebay) {
    const c = getCard(id)!, low = (s: string) => s.trim().toLowerCase(), key = JSON.stringify([low(c.name), low(c.category), low(c.set_name), low(c.card_number), c.year, low(c.variant), low(c.condition), low(c.grader), low(c.grade)]), now = new Date().toISOString();
    getDb().prepare("INSERT INTO card_price_checks (card_id, source, outcome, lookup_key, checked_at) VALUES (?, 'ebay', 'hit', ?, ?)").run(id, key, now);
    getDb().prepare("INSERT INTO card_prices (card_id, source, cents, basis, url, fetched_at) VALUES (?, 'ebay', ?, 'Median of 11 current listings', '', ?)").run(id, ebay, now);
  }
  return { id, at: getCase(table).find((e) => e.id === id)!.show_card_id };
}
const line = (value: MarketValue, sales?: string) => draw(createElement(MarketLine, { what: " for the PSA 10 on this page", value, sales })).then((p) => text(p).trim());

beforeEach(() => {
  freshDb();
  [vendor, fan] = [makeUser("Hoops"), makeUser("Tanya")];
  asks.who = fan;
  show = createShow(makeUser("Org").id, { name: "Motor City", starts_on: showToday(null) });
  table = registerForShow(vendor.id, show.id, "C03").id;
});

it("two numbers more than double apart both stand at the top of the card's page, and one alone is not made more of", async () => {
  const cade = put("Cade Cunningham", { grader: "PSA", grade: "10" }, 32_000, 9_200), near = put("Jalen Duren", { grader: "PSA", grade: "10" }, 12_000, 9_200);
  expect(marketValues([cade.id, near.id])).toEqual({ [cade.id]: { cents: 9_200, source: "ebay", apart: { cents: 32_000, source: "import" } }, [near.id]: { cents: 9_200, source: "ebay" } });
  const page = await open(cade.at);
  expect(part(page, "data-apart")).toBe("The vendor’s own file, which nobody has checked, says $320");
  expect(await open(near.at)).not.toContain("data-apart");
  expect(page).not.toMatch(/\bfair\b|too much/i);
  // Twice is not more than twice, and the other way round counts too.
  const q = (...cents: number[]) => farApart(cents.map((c, i) => ({ cents: c, source: i ? "import" as const : "ebay" as const })))?.cents;
  expect([q(100, 200), q(100, 201), q(100, 50), q(100, 49), q(100), q(), q(100, 300, 20)]).toEqual([undefined, 201, undefined, 49, undefined, undefined, 20]);
});

it("next to what they were told: who gives the number, and where the last sales are when only their own file does", async () => {
  expect(await line({ cents: 9_000, source: "import" }, "https://www.ebay.com/x")).toBe("Only the vendor’s own file gives a number for the PSA 10 on this page: $90. Nobody has checked it. Look up recent sales on eBay (opens in a new tab)");
  expect(await line({ cents: 9_000, source: "import", from: "collectr 2026-06-01" })).toBe("Only the vendor’s own file gives a number for the PSA 10 on this page: $90 (Collectr, Jun 1, 2026). Nobody has checked it.");
  expect(await line({ cents: 9_200, source: "ebay", apart: { cents: 32_000, source: "import" } }, "https://www.ebay.com/x")).toMatch(/^Sellers on eBay ask \$92 for the PSA 10 on this page\. That is asking, not sold\. The vendor’s own file, which nobody has checked, says \$320\. Look up recent sales/);
  expect(await line({ cents: 9_200, source: "ebay" }, "https://www.ebay.com/x")).toBe("Sellers on eBay ask $92 for the PSA 10 on this page. That is asking, not sold.");
});

it("the copy of the show on a phone has both numbers too, and puts the independent one first", () => {
  put("Cade Cunningham", { grader: "PSA", grade: "10" }, 32_000, 9_200); put("Cooper Flagg", { grader: "PSA", grade: "9" }, 9_000);
  forgetPocket();
  const { cards } = unpack((JSON.parse(pocketUpdate(show.slug, null)!.body!) as PocketUpdate).parts), value = (n: string) => cards.find((c) => c.name === n)!.value;
  expect(value("Cade Cunningham")).toMatchObject({ cents: 9_200, source: "ebay", apart: { cents: 32_000, source: "import" } });
  expect(value("Cooper Flagg")).toMatchObject({ cents: 9_000, source: "import" });
  expect(value("Cooper Flagg")).not.toHaveProperty("apart");
  const [cade] = cards.filter((c) => c.name === "Cade Cunningham"), as = (v: MarketValue) => ({ ...copyOf(cade), value: v });
  expect(valuesOf([as({ cents: 1, source: "import" }), as({ cents: 2, source: "ebay" })])).toMatchObject([{ label: "PSA 10", value: { cents: 2 } }]);
});

it("the shape of a raw card is the vendor's word, and says so until they wrote more. A slab's grade stands alone", async () => {
  const raw = put("Kevin Garnett", { condition: "LP" }, null), slab = put("Grant Hill", { grader: "PSA", grade: "8" }, null);
  expect(part(await open(raw.at), "data-condition")).toBe("Condition LP, given by the vendor. Not described further: ask.");
  expect(await open(slab.at)).not.toContain("data-condition");
  updateCard(vendor.id, raw.id, { notes: "Small crease, bottom left" });
  expect(part(await open(raw.at), "data-condition")).toBe("Condition LP, given by the vendor.");
  asks.who = vendor;
  updateCard(vendor.id, raw.id, { notes: "" });
  expect(part(await open(raw.at), "data-condition")).toBe("Condition LP, given by the vendor.");
});
