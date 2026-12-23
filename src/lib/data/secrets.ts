import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";

/** A random key of this site's own, made the first time it is asked for. Never sent anywhere. */
export function appSecret(name: string): string {
  const db = getDb();
  const read = () => (db.prepare("SELECT value FROM app_secrets WHERE name = ?").get(name) as { value: string } | undefined)?.value;
  const have = read();
  if (have) return have;
  db.prepare("INSERT OR IGNORE INTO app_secrets (name, value) VALUES (?, ?)").run(name, randomBytes(32).toString("hex"));
  return read()!;
}
