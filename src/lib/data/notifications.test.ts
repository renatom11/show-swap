import { beforeEach, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { createShow, listNotifications, notify, pruneNotifications, todayIso } from "./index";
import { freshDb, makeUser } from "./testkit";

beforeEach(freshDb);

it("old alerts go: read ones first, and none about a show that is still to come", () => {
  const u = makeUser();
  const day = (n: number) => new Date(Date.parse(`${todayIso()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const soon = createShow(u.id, { name: "Spring Show", starts_on: day(20) });
  const over = createShow(u.id, { name: "Spring", starts_on: day(-300) });
  const add = (text: string, age: number, read: boolean, href = "/cards", dedupeKey?: string) => {
    notify(u.id, { kind: "want", text, href, dedupeKey });
    getDb().prepare("UPDATE notifications SET created_at = ?, read_at = ? WHERE id = (SELECT MAX(id) FROM notifications)")
      .run(new Date(Date.now() - age * 86_400_000).toISOString(), read ? "2026-01-01" : null);
  };
  add("new, read", 80, true);
  add("old, read", 100, true);
  add("old, unread", 100, false);
  add("very old, unread", 200, false);
  add("old, coming show", 200, true, `/shows/${soon.slug}/cards/4`);
  add("old, coming show, vendor", 200, true, `/my-shows/${soon.slug}`);
  add("old, coming show, by key", 200, true, "/wants#want-1", `want:1:show:${soon.id}:more:9`);
  add("old, past show", 200, false, `/shows/${over.slug}/cards/4`, `want:1:show:${over.id}:card:9`);
  expect(pruneNotifications()).toBe(3);
  expect(listNotifications(u.id).map((n) => n.text).sort()).toEqual(["new, read", "old, coming show", "old, coming show, by key", "old, coming show, vendor", "old, unread"]);
  expect(pruneNotifications()).toBe(0);
});

it("an alert about a show that was taken down or deleted stays, without a link to a page that is not there", () => {
  const u = makeUser(), [up, down, gone] = ["Up", "Down", "Gone"].map((name) => createShow(u.id, { name, starts_on: todayIso() }).slug);
  const hrefs = [`/shows/${up}/cards/4`, `/shows/${down}`, `/my-shows/${down}#line`, `/shows/${gone}/vendors/3`, `/my-shows/${up}`, "/shows", "/reservations", ""];
  for (const href of hrefs) notify(u.id, { kind: "show", text: href || "none", href });
  getDb().prepare("UPDATE shows SET removed_at = 'x' WHERE slug = ?").run(down);
  getDb().prepare("DELETE FROM shows WHERE slug = ?").run(gone);
  expect(listNotifications(u.id).reverse().map((n) => n.href)).toEqual([hrefs[0], "", "", "", hrefs[4], "/shows", "/reservations", ""]);
});
