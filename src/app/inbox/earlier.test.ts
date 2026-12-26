// "Use an earlier answer": for people with a table, the last three answers they wrote at this show, under the empty box.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const at = vi.hoisted(() => ({ me: null as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/inbox", useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error("404"); } }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), requireUser: async () => at.me, getCurrentUser: async () => at.me }));
import { createShow, earlierAnswers, getOrCreateThread, getThread, helpingNow, joinHelp, myHelp, openHelp, registerForShow, sendMessage } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { showToday } from "@/lib/format";
import type { Thread, User } from "@/lib/types";
import ThreadPage from "./[threadId]/page";

let petra: User, ana: User, tom: User, show: number, other: number;
const LINE = "Use an earlier answer";
const open = (who: User, vendor = petra, at = show) => getOrCreateThread(who.id, vendor.id, { showId: at });
const page = async (me: User, t: Thread) => { at.me = me; return renderToStaticMarkup(await ThreadPage({ params: Promise.resolve({ threadId: String(t.id) }), searchParams: Promise.resolve({}) } as never)); };
const asked = (who: User, words = "How long does it take?") => { const t = open(who); sendMessage(who.id, t.id, words); return t; };
beforeEach(() => {
  freshDb();
  [petra, ana, tom] = ["Harborlight", "Ana", "Tom"].map((n) => makeUser(n));
  const org = makeUser("Org");
  [show, other] = ["Hall", "Other hall"].map((name) => createShow(org.id, { name, starts_on: showToday(null) }).id);
  for (const s of [show, other]) registerForShow(petra.id, s, "B1");
});

it("offers the answer to the first person when the second one asks, and has sent nothing by that", async () => {
  const a = asked(ana); sendMessage(petra.id, a.id, "40 business days.");
  const t = asked(tom), html = await page(petra, t);
  expect(html).toContain(LINE);
  // The line and the answers are plain buttons: only "Send" sends the form.
  const row = html.slice(html.indexOf("data-earlier"));
  expect(row).toMatch(/^[^>]*><button type="button" aria-expanded="false"/);
  expect(html.match(/type="submit"[^>]*>Send</g)).toHaveLength(1);
  expect(earlierAnswers(petra.id, t)).toEqual(["40 business days."]);
  expect(getThread(petra.id, t.id).messages).toHaveLength(1);
});
it("says the last three, each once, the last one first, and only from this show", () => {
  const t = asked(ana);
  for (const x of ["one", "two", "three", "two", "four"]) { sendMessage(petra.id, t.id, x); sendMessage(ana.id, t.id, "and?"); }
  const o = open(tom, petra, other); sendMessage(tom.id, o.id, "Hi"); sendMessage(petra.id, o.id, "elsewhere");
  expect(earlierAnswers(petra.id, t)).toEqual(["four", "two", "three"]);
  expect(earlierAnswers(petra.id, o)).toEqual(["elsewhere"]);
});
it("leaves out thanks and greetings, however many came after", () => {
  const t = asked(ana);
  for (const x of ["40 business days.", "Yes, slabs too.", "Thanks, see you!", "You’re welcome", "Have a great day!"]) { sendMessage(petra.id, t.id, x); sendMessage(ana.id, t.id, "and?"); }
  expect(earlierAnswers(petra.id, t)).toEqual(["Yes, slabs too.", "40 business days."]);
});
it("shows nothing new to a vendor who has not answered anybody yet, nor for what they wrote unasked", async () => {
  const t = asked(ana);
  expect(await page(petra, t)).not.toContain(LINE);
  const o = open(petra, tom); sendMessage(petra.id, o.id, "Are you coming?");
  const mine = getOrCreateThread(tom.id, petra.id, { showId: other }); sendMessage(petra.id, mine.id, "Your slab is ready.");
  expect(earlierAnswers(petra.id, t)).toEqual([]);
  expect(earlierAnswers(petra.id, mine)).toEqual([]);
});
it("shows nothing to people without a table, whoever wrote to them", async () => {
  const t = asked(ana); sendMessage(petra.id, t.id, "40 business days.");
  expect(await page(ana, t)).not.toContain(LINE);
  expect(earlierAnswers(ana.id, t)).toEqual([]);
  // Somebody writes to Tom, who has no table here.
  const o = open(ana, tom); sendMessage(ana.id, o.id, "Swap?"); sendMessage(tom.id, o.id, "Sure.");
  expect(earlierAnswers(tom.id, o)).toEqual([]);
});
it("never shows it to a helper", async () => {
  const t = asked(ana); sendMessage(petra.id, t.id, "40 business days.");
  openHelp(petra.id, show); joinHelp(tom.id, show, myHelp(petra.id, show)!.code!.code);
  expect(earlierAnswers(tom.id, t)).toEqual([]);
  expect(JSON.stringify(helpingNow(tom.id, show))).not.toContain("40 business days");
  await expect(page(tom, t)).rejects.toThrow("404");
});
