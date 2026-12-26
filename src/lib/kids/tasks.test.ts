import { expect, it } from "vitest";
import { TASKS } from "./tasks";

/** Words that a parent with little English, reading aloud to a child of 7, did not know. */
const HARD = /\b(graded?|grades|handled|well-loved|printing|printed|numbered)\b/i;
const lines = TASKS.flatMap((t) => [...t.levels.map((l) => (typeof t.say === "function" ? t.say(l) : t.say)), t.what, t.fact, t.check?.ask ?? ""].map((s) => [t.key, s] as const));

it("a hunt asks in easy words and short sentences, and says what a slab is", () => {
  for (const [key, s] of lines) {
    if (key !== "first") expect(s, key).not.toMatch(HARD);
    if (/\bslabs?\b/i.test(s)) expect(s, key).toMatch(/such a case a slab/);
    for (const one of s.split(/(?<=[.!?]) /)) expect(one.split(" ").length, `${key}: ${one}`).toBeLessThanOrEqual(17);
  }
  for (const t of TASKS.filter((x) => x.group === "slab" || x.key === "grownup" || x.key === "before")) for (const l of t.levels) expect(typeof t.say === "function" ? t.say(l) : t.say, t.key).toContain("hard plastic case");
});
