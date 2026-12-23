import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, cleanPhoto } from "./photo";
import { ascii, chunk, comment, exif, fakeJpeg, fakeWebp, vp8, vp8x } from "./testkit";

const words = (b: Uint8Array) => Buffer.from(b).toString("latin1");

describe("pictures from strangers", () => {
  it("keeps a clean JPEG as it is, and reads its size", () => {
    const p = cleanPhoto(fakeJpeg());
    expect(p).toMatchObject({ type: "image/jpeg", width: 900, height: 1200 });
    expect(p.bytes).toEqual(fakeJpeg());
  });
  it("drops place, phone, comments and whatever hides behind the end of a JPEG", () => {
    const p = cleanPhoto(fakeJpeg({ extra: [...exif, ...comment], after: ascii("<script>SecretTail") }));
    expect(p.bytes).toEqual(fakeJpeg());
    expect(words(p.bytes)).not.toMatch(/Secret|GPS|Exif/);
  });
  it("does the same for WebP, with the header made right again", () => {
    const p = cleanPhoto(fakeWebp([...vp8x(0x0c, 900, 1200), ...vp8(900, 1200), ...chunk("EXIF", ascii("SecretPlace")), ...chunk("XMP ", ascii("Secret")), ...chunk("ABCD", ascii("Secret"))], ascii("Secret")));
    expect(p).toMatchObject({ type: "image/webp", width: 900, height: 1200 });
    expect(p.bytes).toEqual(fakeWebp([...vp8x(0, 900, 1200), ...vp8(900, 1200)]));
    expect(cleanPhoto(p.bytes).bytes).toEqual(p.bytes);
  });
  it.each([
    ["nothing", new Uint8Array()], ["a web page", new Uint8Array(ascii("<!doctype html><script>alert(1)</script>"))], ["a PNG", new Uint8Array([0x89, ...ascii("PNG\r\n\x1a\n"), ...Array(40).fill(0)])],
    ["an SVG", new Uint8Array(ascii('<svg xmlns="http://www.w3.org/2000/svg"/>'))], ["only the start of a JPEG", new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], ["a JPEG cut short", fakeJpeg().slice(0, -8)],
    ["a page dressed as a JPEG", new Uint8Array([0xff, 0xd8, 0xff, ...ascii("<html>")])], ["an empty WebP", fakeWebp([])], ["a WebP that says it is longer than it is", fakeWebp().slice(0, -4)],
    ["a WebP whose parts disagree", fakeWebp([...vp8x(0, 90, 120), ...vp8(900, 1200)])], ["a moving WebP", fakeWebp([...vp8x(0x02, 900, 1200), ...vp8(900, 1200)])],
    ["one that is too heavy", fakeJpeg({ pad: MAX_PHOTO_BYTES })], ["one that is too wide", fakeJpeg({ w: 4000 })], ["a dot", fakeJpeg({ w: 1, h: 1 })],
  ])("refuses %s", (_, bytes) => {
    expect(() => cleanPhoto(bytes)).toThrow(/picture/i);
  });
});
