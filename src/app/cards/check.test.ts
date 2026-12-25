import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const at = vi.hoisted(() => ({ me: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`to ${to}`); } }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), getCurrentUser: async () => at.me }));
vi.mock("@/lib/tap", () => ({ tapId: async () => "" }));
vi.mock("../_lib/prices", () => ({ refreshPricesLater: () => {} }));
import { Input, Notice } from "@/components/ui";
import { getMyCard, listMyCards, saveImport } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import type { User } from "@/lib/types";
import { saveCard } from "./actions";
import { cardErrors } from "./_lib/check";

let omar: User;
beforeEach(() => { freshDb(); at.me = omar = makeUser("Omar"); });
const form = (more: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ name: "Jordan", intent: "for_trade", quantity: "1", ...more })) f.set(k, v); return f; };

it("refuses a grade that does not exist and a card of which there is none, beside their fields, and keeps what was typed", async () => {
  const r = await saveCard(null, {}, form({ grader: "PSA", grade: "12", quantity: "0" }));
  expect(r).toMatchObject({ error: "Not saved. Look at the grade and the quantity", errors: { grade: "There is no PSA 12. Grades go from 1 to 10", quantity: "Say 1 or more" }, values: { grade: "12", quantity: "0", name: "Jordan" } });
  expect(listMyCards(omar.id)).toEqual([]);
  await expect(saveCard(null, {}, form({ grader: "PSA", grade: "10" }))).rejects.toThrow("to /cards?saved=added");
});
it("knows the grades there are", () => {
  const wrong = (grader: string, grade: string) => Boolean(cardErrors({ grader, grade, quantity: 1 }).grade);
  for (const [g, n] of [["PSA", "10"], ["BGS", "9.5"], ["PSA", "Authentic"], ["SGC", "84"], ["", ""], ["BGS", "10 Black Label"], ["PSA", "1.5"], ["CGC", "Pristine 10"]]) expect([g, n, wrong(g, n)]).toEqual([g, n, false]);
  for (const [g, n] of [["PSA", "12"], ["PSA", "0"], ["", "11"], ["SGC", "101"], ["BGS", "95"], ["PSA", "PSA 12"]]) expect([g, n, wrong(g, n)]).toEqual([g, n, true]);
});
it("does not stop somebody who changes something else about a card that came like that", async () => {
  const [id] = saveImport(omar.id, "generic", [imported({ name: "Odd", grader: "PSA", grade: "12", quantity: 0 })]).cardIds;
  await expect(saveCard(id, {}, form({ grader: "PSA", grade: "12", quantity: "0", notes: "Ask me" }))).rejects.toThrow("to /cards?saved=updated");
  expect(getMyCard(omar.id, id).notes).toBe("Ask me");
  expect((await saveCard(id, {}, form({ grader: "PSA", grade: "13", quantity: "0" }))).errors).toEqual({ grade: "There is no PSA 13. Grades go from 1 to 10" });
});
it("gives an error and a success a sign each, not only a color", () => {
  const html = (e: unknown, p: object, ...c: string[]) => renderToStaticMarkup(createElement(e as never, p as never, ...c));
  expect(html(Notice, { tone: "success" }, "Saved")).toContain("<svg");
  // "!" comes from globals.css, for everything that is an alert in one of the two ways an error is drawn.
  expect(html(Notice, { tone: "error" }, "No")).toMatch(/role="alert" class="[^"]*bg-sold-bg/);
  expect(html(Input, { label: "Grade", error: "No" })).toContain("data-wrong");
});
