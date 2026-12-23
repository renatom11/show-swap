import { expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { freshDb } from "@/lib/data/testkit";

it("fails in tests what Cloudflare's SQLite refuses", () => {
  freshDb();
  const union = (n: number) => Array(n).fill("SELECT id FROM users").join(" UNION ");
  expect(getDb().prepare(union(5)).all()).toEqual([]);
  expect(() => getDb().prepare(union(6)).all()).toThrow("compound SELECT");
  expect(() => getDb().prepare(`SELECT id FROM users WHERE id IN (${Array(101).fill("?").join(",")})`).all(...Array(101).fill(1))).toThrow("too many SQL variables");
  expect(() => getDb().prepare("SELECT id FROM users WHERE name LIKE ?").all("x".repeat(51))).toThrow("LIKE");
});
