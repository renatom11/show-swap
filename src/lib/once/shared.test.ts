import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { importOf, SHARED } from "./shared";
import type { Once } from "./take";

const LIB = path.resolve(__dirname, "..");
const files = Object.keys(SHARED);

describe("the modules that are in the Worker once", () => {
  let lib: Record<string, unknown>;
  beforeAll(async () => {
    await import("./put");
    lib = (globalThis as unknown as { showswapOnce: Once }).showswapOnce.lib;
  });

  it.each(files)("hands on every export of %s, and nothing else under its name", async (file) => {
    const real = (await import(path.join(LIB, file))) as Record<string, unknown>;
    for (const [name, value] of Object.entries(real)) expect(lib[name] === value, name).toBe(true);
  });

  it("leaves no other way from a page to the data layer", () => {
    const own = ["data", "demo", "once"].map((dir) => path.join(LIB, dir) + path.sep);
    const all = fs.readdirSync(path.dirname(LIB), { recursive: true, encoding: "utf8" }).map((f) => path.join(path.dirname(LIB), f));
    const wrong: string[] = [];
    for (const file of all) {
      if (!/\.tsx?$/.test(file) || /\.test\.|testkit/.test(file) || own.some((dir) => file.startsWith(dir))) continue;
      const text = fs.readFileSync(file, "utf8");
      for (const [, what, from] of text.matchAll(/^(?:import|export)\s+(type\b)?[^;"]*?"([^"]+)";?/gm)) {
        const to = from.startsWith(".") ? path.resolve(path.dirname(file), from) : from.replace(/^@\/lib(?=\/)/, LIB);
        if (what || !(to + path.sep).startsWith(path.join(LIB, "data") + path.sep)) continue;
        if (!files.some((f) => importOf(f) === from)) wrong.push(`${path.relative(LIB, file)}: ${from}`);
      }
    }
    expect(wrong, 'import it from "@/lib/data", or add it to ./shared.ts and ./put.ts').toEqual([]);
  });
});
