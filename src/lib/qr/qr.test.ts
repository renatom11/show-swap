import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { QUIET_ZONE, encodeQr, qrPath } from ".";

const draw = (text: string) => encodeQr(text).map((row) => row.map((on) => (on ? "#" : ".")).join("") + "\n").join("");

// Expected matrices come from an independent encoder (the npm package `qrcode` 1.5, bytes mode, level M), not from this one.
describe("encodeQr", () => {
  it("draws a version 1 code module for module", () => {
    expect(draw("é")).toBe(`#######...###.#######
#.....#.#.#.#.#.....#
#.###.#..####.#.###.#
#.###.#...#.#.#.###.#
#.###.#.#.###.#.###.#
#.....#...##..#.....#
#######.#.#.#.#######
.....................
#.#.#.#...#.#...#..#.
.####..#####.#.#.####
#.###.#..#.#.###.##..
.#.....#.#####.###..#
##...##.#..#.###..#.#
........##....#...##.
#######..##.#...#..#.
#.....#..##...#...###
#.###.#.###.#.#.#.#.#
#.###.#..#.#.#.#.#.#.
#.###.#.####.###.##.#
#.....#..#.###.###.#.
#######.####.###.####
`);
  });
  it.each([
    ["https://showswap.test/shows/motor-city-card-show/vendors/1", 33, "f1e3d1c172286de6af6c2cb6b7cd8f10c678e238bf6b48228df22e0e472de6b3"],
    // Version 8: several blocks and the version information areas.
    ["x".repeat(150), 49, "287188f41fbda30c1daf13f6c8b63bef7270b621406e24d50246ef4e8bec0821"],
    // Version 22: a 16-bit length and blocks of two sizes.
    [`https://a.test/${"b".repeat(700)}`, 105, "263c14c9365855944252b04686f43a71e959fdd0c261cee2a7dc986e3805cdb6"],
  ])("matches the reference for %s", (text, size, sha256) => {
    expect(encodeQr(text)).toHaveLength(size);
    expect(createHash("sha256").update(draw(text)).digest("hex")).toBe(sha256);
  });
  it("holds up to 2,331 bytes", () => {
    expect(encodeQr("a".repeat(2331))).toHaveLength(177);
    expect(() => encodeQr("a".repeat(2332))).toThrow(RangeError);
  });
});

it("turns the matrix into one path inside the quiet zone", () => {
  const d = qrPath([[true, true, false], [false, false, true]]);
  expect(d).toBe(`M${QUIET_ZONE} ${QUIET_ZONE}h2v1h-2zM${QUIET_ZONE + 2} ${QUIET_ZONE + 1}h1v1h-1z`);
});
