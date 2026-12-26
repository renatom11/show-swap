// Where the organizer's word to everybody stands (judge 10, B3), and that nothing here promises to warn of danger.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { FEW_RING, MAX_WORDS, NOT_AN_ALARM } from "@/lib/word";

const root = join(process.cwd(), "src"), read = (p: string) => readFileSync(join(root, p), "utf8");
const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => f.replaceAll("\\", "/"));

it("every page of a show that visitors open brings the word along, so that a tap on a link is enough", () => {
  const own = /^(?:edit|sign|slips|post|trail\/poster|lots\/page|new)\b/;
  const pages = files.filter((f) => /^app\/shows\/\[slug\]\/.*page\.tsx$/.test(f) && !own.test(f.slice("app/shows/[slug]/".length)));
  expect(pages.length).toBeGreaterThan(30);
  expect(pages.filter((p) => !/export default withWord\(/.test(read(p)))).toEqual([]);
  for (const p of ["page", "search/page", "shows/page", "wants/page", "sets/page", "reservations/page", "alerts/page", "inbox/page"]) expect(read(`app/${p}.tsx`), p).toMatch(/export default withWord\(/);
});
it("every page behind the table brings it too: My case and what it leads to is opened with a tap all day", () => {
  const pages = files.filter((f) => /^app\/(?:my-shows\/\[slug\]|handover|eyes)\/.*page\.tsx$/.test(f));
  expect(pages.length).toBeGreaterThan(25);
  expect(pages.filter((p) => !/export default withWordAlong\(/.test(read(p)))).toEqual([]);
});
it("the called number and “You are next” stand above it, and it stands above the page", () => {
  const layout = read("app/layout.tsx"), at = (s: string) => { const i = layout.indexOf(s); expect(i, s).toBeGreaterThan(0); return i; };
  expect(at("<LineStrip")).toBeLessThan(at("<WordLine"));
  expect(at("<WordLine")).toBeLessThan(at("<main"));
  const show = read("app/shows/[slug]/layout.tsx");
  expect(show.indexOf("<MeetLine")).toBeLessThan(show.indexOf("<WordLine"));
});
it("it asks for nothing by itself, and nothing on the pages rings for it: only a phone whose owner ticked that (src/lib/data/word-ring.ts)", () => {
  for (const f of files.filter((f) => /(?:^|\/)word\/|lib\/word\.ts$|data\/word\.ts$/.test(f))) expect(read(f), f).not.toMatch(/fetch\(|setInterval|poll\(|vibrate|Audio\(|ringHold|notify\(/);
});
it("the form always says what it is not for, and the help page that it is no alarm", () => {
  expect(NOT_AN_ALARM).toBe("Not for emergencies. Many people will not see this, or see it late. Use the hall’s alarm and loudspeakers, and call 911.");
  expect(read("app/shows/[slug]/edit/tables/Words.tsx")).toContain('<p className="text-sm font-bold" data-not-alarm>{NOT_AN_ALARM}</p>');
  expect(read("app/shows/[slug]/help/Problem.tsx")).toContain("Not everything is written here. ShowSwap is not an alarm.");
});
it("no sentence promises to warn of danger, and none about this word says that everybody has been told", () => {
  const no = /\b(?:we|showswap) (?:will |can |’ll )?(?:warn|alert|alarm)s? (?:you|everybody|everyone)\b|\beverybody (?:has been|is|was|will be) (?:warned|alerted)\b|\byou will (?:hear|be told|be warned) (?:if|when) (?:there is|it is) (?:danger|an emergency|a fire)\b/i;
  expect(files.filter((f) => no.test(read(f).replace(/^\s*(?:\/\/|\*).*$/gm, "")))).toEqual([]);
  for (const f of ["app/shows/[slug]/edit/tables/Words.tsx", "app/shows/[slug]/edit/tables/actions.ts", "components/word/WordLine.tsx", "lib/word.ts"]) expect(read(f).replace(/^\s*(?:\/\/|\/?\*).*$/gm, ""), f).not.toMatch(/everybody (?:has|have|was|is) (?:been )?(?:told|read)/i);
});

// ---- on a phone whose owner asked for it (judge 12, B1)
it("4. the tick is off, and that it is no alarm stands beside it wherever it is, behind no tap", () => {
  const tick = read("components/ring/WordTick.tsx");
  expect(tick).toMatch(/Also when the organizer writes to everybody\s*<\/label>\s*<p>At most \{MAX_WORDS\} a day\. It can come late or not at all\. <b>It is not an alarm:<\/b> watch for flashing lights and the EXIT signs\.<\/p>/);
  expect(MAX_WORDS).toBe(4);
  expect(tick).not.toMatch(/<details|title=|sr-only|hidden/);
  // Nowhere else is it ticked, and in both places it is outside of what opens with a tap.
  expect(files.filter((f) => /<WordTick\b/.test(read(f))).sort()).toEqual(["app/shows/[slug]/help/Problem.tsx", "components/ring/RingSwitch.tsx"]);
  const alerts = read("components/ring/RingSwitch.tsx"), help = read("app/shows/[slug]/help/Problem.tsx");
  expect(alerts.indexOf("<WordTick")).toBeLessThan(alerts.indexOf("<details"));
  expect(help).not.toContain("<details");
  expect(help.indexOf("You do not hear or speak?")).toBeLessThan(help.indexOf("<WordTick"));
  expect(read("lib/db/schema.ts")).toMatch(/words +INTEGER NOT NULL DEFAULT 0,/);
});
it("“I cannot hear you” on “Show it” does not switch it on", () => {
  expect(files.filter((f) => /ringWordsToo|ringWords\(/.test(read(f))).sort()).toEqual(["app/shows/[slug]/live/route.ts", "components/ring/WordTick.tsx", "components/ring/phone.ts", "lib/data/word-ring.ts"]);
});
it("over “Send” it says that a few phones ring, and nothing more", () => {
  expect(FEW_RING).toBe("A few phones ring.");
  const form = read("app/shows/[slug]/edit/tables/Words.tsx");
  expect(form.indexOf("{NOT_AN_ALARM}")).toBeLessThan(form.indexOf("{FEW_RING}"));
  expect(form.indexOf("{FEW_RING}")).toBeLessThan(form.indexOf(">Send<"));
});
it("“Your turn” stands above the words that stay, and only a phone with the tick has those", () => {
  const stays = read("components/word/WordStays.tsx"), bar = read("components/line/LineBar.tsx");
  expect(stays).toMatch(/fixed inset-x-0 top-\[calc\(var\(--top-h\)\+var\(--call-h,0px\)\)\] z-20/);
  expect(bar).toContain("sticky top-(--top-h) z-30");
  expect(read("components/word/WordLine.tsx")).toMatch(/stays = useWordRings\(\) && !calm[\s\S]*\{stays && <WordStays /);
});
