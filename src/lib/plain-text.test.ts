import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { text } from "@/app/_lib/form";
import { str } from "@/app/cards/_lib/server";
import { formText } from "@/app/reservations/_lib/forms";
import { clean } from "./importers/normalize";
import { plainText } from "./plain-text";

const form = (v: string) => { const f = new FormData(); f.set("a", v); return f; };
describe("what a person types", () => {
  const NASTY = "\u202eCharizard\u202c\u0007\u200b VMAX\u2066\ufeff\u0085";
  it("loses what nobody can see, whichever way it comes in", () => {
    for (const got of [plainText(NASTY), text(form(NASTY), "a"), str(form(NASTY).get("a")), formText(form(NASTY), "a"), clean(NASTY)]) expect(got).toBe("Charizard VMAX");
  });
  it("keeps line breaks, accents, other scripts and emoji that are put together", () => {
    for (const s of ["one\ntwo\tthree", "Flabébé δ", "ピカチュウ", "שלום", "👨‍👩‍👧 ❤️"]) expect(plainText(s)).toBe(s);
    expect(formText(form("a\r\nb"), "a")).toBe("a\nb");
  });
  it("is read from a form in no other way, but for a password", () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []));
    const raw = files(join(process.cwd(), "src/app")).flatMap((f) => {
      const code = readFileSync(f, "utf8");
      if (!/["']use server["']/.test(code)) return [];
      // Compared with words of ours, read as a number, or one of a list: nothing they typed. The rest is in the list below, for the same reason.
      return [...code.matchAll(/(\w+\()?\b(?:form|formData)\.get\((["'][\w-]+["'])\)( [!=]==)?/g)].filter((m) => !m[3] && !/^(str|id|oneOf|toId|parseId|ids)\($/.test(m[1] ?? "")).map((m) => m[2].slice(1, -1));
    });
    expect([...new Set(raw)].sort()).toEqual(["again", "all", "back", "kids", "level", "op", "password", "plan", "preview", "show"]);
  });
});
