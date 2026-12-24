// "Next to one in a slab" may never cast a shadow on a table, and keeps nothing of what somebody saw.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const SRC = join(process.cwd(), "src"), read = (f: string) => readFileSync(join(SRC, f), "utf8");
const under = (dir: string): string[] => readdirSync(join(SRC, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? under(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [`${dir}/${e.name}`] : []));
const PAGE = "app/shows/[slug]/beside/page.tsx", OURS = [PAGE, "lib/beside/match.ts", "lib/beside/checks.ts", "lib/data/beside.ts"];

it("never speaks of fakes, and says what it does not say", () => {
  for (const f of OURS) expect(read(f), f).not.toMatch(/\bfakes?\b|counterfeit|forger|scam/i);
  expect(read(PAGE)).toMatch(/It does not say whether a card is genuine\. For money that matters, have it graded\./);
});
it("is offered on somebody's own card and in the list of ways into a show: never beside a vendor's card, a case, a trade or a message", () => {
  const files = [...under("app"), ...under("components")].filter((f) => /\/beside\b/.test(read(f)) && f !== PAGE);
  expect(files.sort()).toEqual(["app/cards/[id]/page.tsx", "app/shows/[slug]/_components/WaysIn.tsx"]);
});
it("keeps and sends nothing: no script, no action, no route, no statement that writes", () => {
  expect(under("app/shows/[slug]/beside")).toEqual([PAGE]);
  for (const f of OURS) expect(read(f), f).not.toMatch(/["']use (client|server)["']|localStorage|sessionStorage|\bfetch\(|\b(INSERT|UPDATE|DELETE)\b/);
});
