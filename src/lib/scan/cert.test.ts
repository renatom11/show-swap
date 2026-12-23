import { describe, expect, it } from "vitest";
import { AWAY_MS, Steady, matchCode, matchTyped, normCert, readCode, type RawCode } from "./cert";

const psa = { id: 1, cert: "48123456", grader: "PSA" }, bgs = { id: 2, cert: "0012 345 678", grader: "BGS" }, cgc = { id: 3, cert: "4012345-001", grader: "CGC" };
const twin = { id: 4, cert: "48123456", grader: "SGC" }, tag = { id: 5, cert: "TAG B1234567", grader: "TAG" }, none = { id: 6, cert: "", grader: "PSA" };
const mine = [psa, bgs, cgc, tag, none];
const ids = (text: string, cards: (typeof psa)[] = mine) => { const m = matchCode(cards, readCode(text)); return [m.cards.map((c) => c.id), m.sure]; };

describe("cert numbers", () => {
  it("are the same however they were written down", () => {
    for (const s of ["48123456", " 48-123-456 ", "PSA 48123456", "PSA48123456", "48123456.0", "Cert #48123456", "0048123456", "PSA cert no. 48123456"]) expect(normCert(s), s).toBe("48123456");
    expect(normCert("b1234567")).toBe("B1234567");
    for (const s of ["", " ", "n/a", "-", "0"]) expect(normCert(s).length, s).toBeLessThan(5);
  });
});

describe("what a code says", () => {
  it("bare digits, with or without spaces and a zero in front", () => {
    for (const s of ["48123456", "0048123456", "48 123 456"]) expect(ids(s)).toEqual([[1], true]);
    expect(ids("0012345678")).toEqual([[2], true]);
    expect(ids("4012345001")).toEqual([[3], true]);
    expect(ids("B1234567")).toEqual([[5], true]);
  });
  it("an address with the number somewhere in it", () => {
    for (const s of ["https://www.psacard.com/cert/48123456", "https://www.psacard.com/cert/48123456/psa", "http://psacard.com/cert/48123456?utm_source=qr2024", "www.psacard.com/cert/48123456", "PSACARD.COM/CERT/48123456"]) expect(ids(s), s).toEqual([[1], true]);
    expect(readCode("https://www.cgccards.com/certlookup/4012345001/")).toMatchObject({ certs: ["4012345001"], grader: "CGC", plain: true });
    expect(ids("https://www.beckett.com/x?item_type=BGS&item_id=0012345678")).toEqual([[2], true]);
  });
  it("is unsure when the address is nobody's we know, or of another company than the card's", () => {
    expect(ids("https://qr.example/x/48123456")).toEqual([[1], false]);
    expect(ids("https://www.cgccards.com/certlookup/48123456")).toEqual([[1], false]);
    expect(readCode("https://psacard.com.evil.example/cert/48123456").grader).toBe("");
  });
  it("the same number from two companies is a question, unless the address answers it", () => {
    expect(ids("48123456", [psa, twin])).toEqual([[1, 4], false]);
    expect(ids("https://www.psacard.com/cert/48123456", [psa, twin])).toEqual([[1], true]);
  });
  it("a longer row of digits may hold the number, and that is never certain", () => {
    expect(ids("0000117065481234560012")).toEqual([[1], false]);
    expect(ids("0000117065999999990012")).toEqual([[], false]);
  });
  it("is nothing for what cannot be one", () => {
    for (const s of ["", "hello", "1234", "https://showswap.test/shows/motor-city-card-show", "http://", "WIFI:S:hall;P:guest;;"]) expect(readCode(s).certs, s).toEqual([]);
  });
  it("a card without a number never matches", () => { expect(ids("0")).toEqual([[], false]); });
});

describe("typing", () => {
  it("finds by the last digits, or all of them", () => {
    expect(matchTyped(mine, "3456").map((c) => c.id)).toEqual([1]);
    expect(matchTyped(mine, "5 678").map((c) => c.id)).toEqual([2]);
    expect(matchTyped(mine, "-001").map((c) => c.id)).toEqual([3]);
    expect(matchTyped(mine, "0048123456").map((c) => c.id)).toEqual([1]);
    for (const s of ["", "56", "9999"]) expect(matchTyped(mine, s)).toEqual([]);
  });
});

describe("from pictures to one event per slab", () => {
  const itf = (text: string): RawCode => ({ text, format: "itf" }), c128 = (text: string): RawCode => ({ text, format: "code_128" });
  /** One picture every 100 ms. */
  const film = (pictures: RawCode[][], s = new Steady<typeof psa>(), from = 0) => pictures.flatMap((p, i) => { const e = s.next(p, mine, from + i * 100); return e ? [[i, e.match.cards[0]?.id ?? e.reading.certs[0]]] : []; });
  const times = <T,>(n: number, x: T) => Array.from({ length: n }, () => x);

  it("tells a slab once for as long as it is in sight, and again when it comes back", () => {
    const s = new Steady<typeof psa>();
    expect(film(times(30, [c128("48123456")]), s)).toEqual([[0, 1]]);
    expect(film([[c128("48123456")]], s, 2900 + AWAY_MS - 100)).toEqual([]);
    expect(film([[c128("48123456")]], s, 9000)).toEqual([[0, 1]]);
  });
  it("wants two pictures for a code without a check digit", () => { expect(film(times(5, [itf("48123456")]))).toEqual([[1, 1]]); });
  it("the bar code and the QR code of one slab are one", () => {
    expect(film([[c128("48123456")], [{ text: "https://www.psacard.com/cert/48123456", format: "qr_code" }], [c128("48123456")]])).toEqual([[0, 1]]);
  });
  it("does not stop for one odd reading, and asks about a number that stays", () => {
    expect(film([[c128("77777777")], [], [c128("77777778")], []])).toEqual([]);
    expect(film(times(12, [c128("77777777")]))).toEqual([[7, "77777777"]]);
    expect(film(times(12, [itf("77777777")]))).toEqual([]);
    expect(film(times(20, [itf("77777777")]))).toEqual([[15, "77777777"]]);
  });
  it("half a number is not a new one", () => {
    expect(film(times(40, [itf("481234")]))).toEqual([]);
    expect(film([[itf("77777712")], ...times(20, [itf("777777")])])).toEqual([[20, "777777"]].slice(1));
  });
});
