// Two signs on the floor map that need no colour: nobody at a table, and the next stop.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FloorMap } from "@/lib/floormap";
import { FloorMapView, type FloorMapViewProps, type MapVendor } from "./FloorMapView";

const map: FloorMap = { cols: 4, rows: 1, landmarks: [], booths: ["A1", "A2", "A3", "A4"].map((label, x) => ({ label, x, y: 0 })) };
const away = { about: "12:30", until: 9e12 }, who = (id: number, gone = false): MapVendor => ({ id, name: `Vendor ${id}`, cards: 3, ...(gone && { away }) });
const vendors = { A1: [who(1)], A2: [who(2, true)], A3: [who(3), who(4, true)] };
const draw = (o: Partial<FloorMapViewProps> = {}) => renderToStaticMarkup(createElement(FloorMapView, { map, vendors, base: "/shows/x", ...o }));
const booth = (html: string, label: string) => new RegExp(`<g[^>]*data-booth="${label}"[^>]*>.*?</g>`).exec(html)![0];
const key = (html: string) => [...html.matchAll(/<\/span>([^<]+)<\/li>/g)].map((m) => m[1]);

describe("the signs on the floor map", () => {
  it("draws a table nobody is at as a dashed outline with nothing in it but its number", () => {
    const b = booth(draw(), "A2");
    expect(b).toContain("stroke-dasharray");
    expect(b).toContain("fill-transparent");
    expect([...b.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(["A2"]);
    expect(b).toContain("nobody there now");
    // Somebody else is still there.
    for (const l of ["A1", "A3"]) expect(booth(draw(), l)).not.toContain("stroke-dasharray");
  });
  it("draws the next stop in the yellow of the walk, with an edge thicker than any other", () => {
    const html = draw({ next: "A1", initial: "A3" }), edge = (l: string) => Number(/stroke-width="([\d.]+)"/.exec(booth(html, l))![1]);
    expect(booth(html, "A1")).toContain("fill-[#ffe23d]");
    expect(edge("A1")).toBeGreaterThan(edge("A3"));
    expect(edge("A1")).toBeGreaterThan(edge("A2"));
    // Away and next: both signs.
    expect(booth(draw({ next: "A2" }), "A2")).toMatch(/fill-\[#ffe23d\].*stroke-dasharray/);
  });
  it("draws a turn before the next stop, and in the way of no other sign", () => {
    const html = draw({ next: "A1", turn: { booth: "A3", says: "It is your turn at A3. Go there first" } });
    expect([booth(html, "A3").includes("fill-[#ffe23d] stroke-"), booth(html, "A1").includes("fill-[#ffe23d] stroke-")]).toEqual([true, false]);
    expect(key(html)).toEqual(["Case on ShowSwap", "Nobody there now", "Your turn, first", "After that on your walk", "No case posted"]);
    expect(key(draw({ next: "A1", turn: { booth: "", says: "x" } }))).toEqual(["Case on ShowSwap", "Nobody there now", "After that on your walk", "No case posted"]);
  });
  it("names a sign in the key only when it is on the map", () => {
    expect(key(draw({ vendors: { A1: [who(1)] } }))).toEqual(["Case on ShowSwap", "No case posted"]);
    expect(key(draw({ next: "Z9" }))).toEqual(["Case on ShowSwap", "Nobody there now", "No case posted"]);
    expect(key(draw({ next: "A1" }))).toEqual(["Case on ShowSwap", "Nobody there now", "Next on your walk", "No case posted"]);
  });
  it("does not lay the words about the booth it was opened with over the map", () => {
    const html = draw({ initial: "A1" });
    expect(html).toContain("Booth A1");
    expect(html).not.toContain("sticky");
  });
  it("leaves the map of a card search as it is", () => {
    const html = draw({ matches: { A2: 1 } });
    expect(html).not.toContain("stroke-dasharray");
    expect(key(html)).toEqual(["Has matching cards", "Other booths"]);
  });
});
