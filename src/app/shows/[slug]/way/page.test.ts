// The way to one booth in words: without an account, from the entrance or from the booth somebody types, and nothing where there is no map.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch() {}, push() {} }), usePathname: () => "/", notFound: () => { throw new Error("not found"); } }));
vi.mock("next/form", () => ({ default: (p: { children: unknown }) => p.children }));

import { createShow, registerForShow, saveShowMap, todayIso } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { EMPTY_MAP, addRows } from "@/lib/floormap";
import type { Show, User } from "@/lib/types";
import Page from "./page";

let organizer: User, show: Show;
const read = async (to: string, from?: string) =>
  renderToStaticMarkup(await Page({ params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({ to, ...(from === undefined ? {} : { from }) }) })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
beforeEach(() => {
  freshDb();
  organizer = makeUser("Organizer");
  show = createShow(organizer.id, { name: "Hall", starts_on: todayIso() });
  registerForShow(makeUser("Vault").id, show.id, "B2");
});
const draw = () => saveShowMap(organizer.id, show.id, {
  ...addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" }), landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }],
});

describe("how to walk there", () => {
  it("promises no way where there is no map", async () => {
    const page = await read("B2");
    expect(page).toContain("No floor map for this show");
    expect(page).not.toMatch(/Turn|steps/);
  });
  it("says it from the entrance, then from where somebody stands", async () => {
    draw();
    const door = await read("B2"), stands = await read("B2", "c5");
    expect(door).toMatch(/To booth B2 Vault .*About \d+ steps/);
    expect(door).not.toContain("You are at");
    expect(stands).toContain("You are at C5.");
    expect(stands).not.toBe(door);
    expect(await read("B2", "B2")).toContain("This is the table.");
  });
  it("says so when the booth they typed is not on the map", async () => {
    draw();
    expect(await read("B2", "Z99")).toContain("There is no booth “Z99” on the map. This is the way from the entrance:");
    expect(await read("Z99")).toContain("That booth is not on the map");
  });
});
