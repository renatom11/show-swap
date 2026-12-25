import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import ts from "typescript";
import { expect, it } from "vitest";
import { SCHEMA } from "./schema";

it("the Worker's schema makes the same tables, indexes and triggers without the comments", async () => {
  const { bare } = (await import(pathToFileURL("scripts/bare-sql.mjs").href)) as { bare: (source: string) => string };
  const code = ts.transpileModule(bare(readFileSync("src/lib/db/schema.ts", "utf8")), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const made = { exports: {} as { SCHEMA: string } };
  new Function("module", "exports", "require", code)(made, made.exports, createRequire(import.meta.url));
  const all = (sql: string) => {
    const db = new Database(":memory:");
    db.exec(sql);
    const rows = db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name").all() as { type: string; name: string; tbl_name: string; sql: string | null }[];
    const cols = rows.filter((r) => r.type === "table").map((r) => [r.name, db.prepare("SELECT * FROM pragma_table_xinfo(?)").all(r.name), db.prepare("SELECT * FROM pragma_foreign_key_list(?)").all(r.name)]);
    db.close();
    return { rows: rows.map((r) => ({ ...r, sql: r.sql?.replace(/--[^\n]*/g, "").replace(/\s+/g, " ").replace(/\s*([(),])\s*/g, "$1") })), cols };
  };
  expect(made.exports.SCHEMA).not.toContain("--");
  expect(made.exports.SCHEMA.length).toBeLessThan(SCHEMA.length * 0.7);
  const [now, before] = [all(made.exports.SCHEMA), all(SCHEMA)];
  expect(before.rows.length).toBeGreaterThan(100);
  expect(now).toEqual(before);
});
