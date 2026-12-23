import { describe, expect, it } from "vitest";
import { layerPath, perforated, stampArt, starPath } from ".";

const card = { name: "Lugia", set_name: "Neo Genesis", card_number: "9/111", year: 2000, variant: "Holo", grader: "BGS", grade: "8.5" };

describe("stamp art", () => {
  it("is the same for the same card, however its details are cased", () => {
    expect(stampArt(card)).toEqual(stampArt({ ...card, name: " LUGIA " }));
  });
  it("differs between cards", () => {
    const all = Array.from({ length: 300 }, (_, i) => JSON.stringify(stampArt({ ...card, card_number: String(i) })));
    expect(new Set(all).size).toBe(300);
  });
  it("draws string art that reaches every pin, and closed outlines", () => {
    for (let i = 0; i < 300; i++) {
      const art = stampArt({ ...card, card_number: String(i) });
      for (const l of art.layers) {
        if (l.shape.kind === "string") expect(l.shape.skip * 2).toBeLessThan(l.turns);
        expect(layerPath(l)).toMatch(/^M[^N]*$/);
      }
      expect(starPath(art.star)).toMatch(/^M[^NM]*z$/);
    }
    expect(perforated(100, 124, 16, 20)).toMatch(/^M0 0l.*z$/);
  });
});
