import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import pkg from "../../../package.json";

it("the last step of cf:build says what is left, and stops above 3,040 KiB with the heaviest parts", async () => {
  const { verdict } = (await import(pathToFileURL("scripts/worker-size.mjs").href)) as { verdict(kib: number, heaviest?: () => [string, number][]): { ok: boolean; text: string } };
  expect(pkg.scripts["cf:build"]).toMatch(/&& node scripts\/worker-size\.mjs$/);
  expect(verdict(2900)).toMatchObject({ ok: true, text: expect.stringContaining("140 KiB left") });
  expect(verdict(3040).ok).toBe(true);
  const over = verdict(3050, () => [["src/lib/big.ts", 200.4], ["src/lib/less.ts", 60]]);
  expect(over.ok).toBe(false);
  expect(over.text).toContain("10 KiB too many");
  expect(over.text).toContain("about 200 KiB  src/lib/big.ts\n  about 60 KiB  src/lib/less.ts");
});
