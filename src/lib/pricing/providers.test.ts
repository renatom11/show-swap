import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { choosePrinting, finishOf, numberKey, sameNumber, setKey } from "./cardtext";
import { CADE_JUNK, CADE_MATCHES, listing } from "./fixtures/ebay";
import { requestJson, setPricingFetch } from "./http";
import { marketLinks, type PriceableCard } from "./index";
import { alt } from "./providers/alt";
import { ebay, ebayQuery, medianOfListings, titleMatches } from "./providers/ebay";
import { tcgplayer } from "./providers/tcgplayer";
import { fakeNetwork, json, priceable } from "./testkit";

const snorlax = priceable({ name: "Snorlax", set_name: "Jungle", card_number: "11/64", year: 1999, variant: "Holo Unlimited", condition: "NM" });
const zard = priceable({ name: "Charizard", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo Unlimited", condition: "NM" });
const zard8: PriceableCard = { ...zard, condition: "", grader: "PSA", grade: "8" };
const cade = priceable({
  name: "Cade Cunningham", category: "Basketball", set_name: "Prizm", card_number: "282", year: 2021, variant: "Silver", grader: "PSA", grade: "10",
});

beforeEach(() => { vi.stubEnv("EBAY_CLIENT_ID", "id"); vi.stubEnv("EBAY_CLIENT_SECRET", "secret"); });
afterEach(() => { vi.unstubAllEnvs(); setPricingFetch(null); });

describe("relevance", () => {
  it("TCGplayer is for raw cards of games it carries, Alt for slabs, eBay for everything", () => {
    const cadeRaw = { ...cade, grader: "", grade: "" };
    const on = (c: PriceableCard) => [tcgplayer, ebay, alt].filter((p) => p.relevant(c)).map((p) => p.source);
    expect(on(snorlax)).toEqual(["tcgplayer", "ebay"]);
    expect(on(zard8)).toEqual(["ebay", "alt"]);
    expect(on(cade)).toEqual(["ebay", "alt"]);
    expect(on(cadeRaw)).toEqual(["ebay"]);
    expect(on(priceable({ name: "Nami", category: "One Piece Card Game" }))).toContain("tcgplayer");
    expect(on(priceable({ name: "Dark Magician", category: "Yu-Gi-Oh!" }))).toContain("tcgplayer");
  });
  it("is off without its keys; Alt is always link only", async () => {
    expect(ebay.enabled()).toBe(true);
    vi.stubEnv("EBAY_CLIENT_SECRET", "");
    expect(ebay.enabled()).toBe(false);
    expect(alt.enabled()).toBe(false);
    expect(await alt.quote(cade)).toBeNull();
  });
});

describe("reading card fields", () => {
  it("matches the many spellings of a set, and keeps different sets apart", () => {
    const same = (a: string, b: string) => expect(setKey(a)).toBe(setKey(b));
    same("SWSH07: Evolving Skies", "Evolving Skies");
    same("SV: Scarlet & Violet 151", "151");
    same("SV01: Scarlet & Violet Base Set", "Scarlet & Violet");
    same("EX Deoxys", "Deoxys");
    same("XY - Evolutions", "Evolutions");
    same("Limited Edition Alpha", "Alpha Edition");
    same("Pokemon Base Set", "Base Set");
    for (const other of ["Base Set 2", "Base Set (Shadowless)", "XY Base Set"]) expect(setKey(other)).not.toBe(setKey("Base Set"));
    expect(setKey("Pokemon Card 151")).not.toBe(setKey("151")); // the Japanese set
  });
  it("compares card numbers", () => {
    expect(numberKey("004/102")).toBe("4");
    expect(sameNumber("TG05/TG30", "TG5")).toBe(true);
    expect(sameNumber("LOB-001", "LOB-EN001")).toBe(true);
    expect(sameNumber("24", "OP01-024")).toBe(true);
    expect(sameNumber("OP02-024", "OP01-024")).toBe(false);
    expect(sameNumber("", "")).toBe(false);
  });
});

describe("choosing the printing", () => {
  const pick = (variant: string, keys: string[]) => choosePrinting(finishOf(priceable({ name: "x", variant })), keys);
  it("follows what the card says", () => {
    const wotc = ["1st-edition-holofoil", "unlimited-holofoil"];
    expect(pick("Holo 1st Edition", wotc)).toBe("1st-edition-holofoil");
    expect(pick("Holo Unlimited", wotc)).toBe("unlimited-holofoil");
    expect(pick("Holo", wotc)).toBe("unlimited-holofoil");
    const modern = ["normal", "holofoil", "reverse-holofoil"];
    expect(pick("Reverse Holofoil", modern)).toBe("reverse-holofoil");
    expect(pick("Holofoil", modern)).toBe("holofoil");
    expect(pick("Non-Holo", modern)).toBe("normal");
    expect(pick("", modern)).toBe("normal");
    expect(pick("Special Illustration Rare", ["holofoil"])).toBe("holofoil");
  });
  it("gives nothing rather than a different printing", () => {
    expect(pick("Holo 1st Edition", ["unlimited-holofoil"])).toBeNull();
    expect(pick("Unlimited", ["1st-edition-holofoil"])).toBeNull();
    expect(pick("Reverse Holo", ["normal", "holofoil"])).toBeNull();
    expect(pick("Holo", ["normal"])).toBeNull();
  });
});

describe("tcgplayer", () => {
  const quote = (c: Partial<PriceableCard> & { name: string }) => { fakeNetwork(); return tcgplayer.quote(priceable(c)); };

  it("uses the market price of the right printing, never the listing prices", async () => {
    expect(await quote(snorlax)).toMatchObject({ cents: 6210, basis: "Market price, Unlimited Holofoil" });
    expect(await quote({ ...snorlax, variant: "Holo 1st Edition" })).toMatchObject({ cents: 31050, basis: "Market price, 1st Edition Holofoil" });
    expect(await quote({ ...snorlax, card_number: "27/64", variant: "" })).toMatchObject({ cents: 800, basis: "Market price, Unlimited" });
  });
  it("prefers the price tied to a product id, and links to that product", async () => {
    expect(await quote({ name: "Furret", set_name: "SWSH03: Darkness Ablaze", card_number: "136/189", variant: "Reverse Holo" }))
      .toEqual({ cents: 40, basis: "Market price, Reverse Holofoil", url: "https://www.tcgplayer.com/product/219333" });
  });
  it("says when a played card's price is not adjusted for condition", async () => {
    expect((await quote({ ...snorlax, condition: "LP" }))?.basis).toBe("Market price, Unlimited Holofoil, not adjusted for LP");
  });
  it("falls back to TCGplayer's own list when TCGdex has no price", async () => {
    expect(await quote(zard)).toMatchObject({ cents: 42069, basis: "Market price, Holofoil", url: expect.stringContaining("/product/42382/") });
  });
  it("keeps Unlimited, Shadowless and 1st Edition Base Set apart", async () => {
    expect(await quote({ ...zard, variant: "Holo Shadowless" })).toMatchObject({ cents: 150000, basis: "Market price, Shadowless Holofoil" });
    expect(await quote({ ...zard, variant: "Holo 1st Edition Shadowless" })).toMatchObject({ cents: 900000, basis: "Market price, 1st Edition Holofoil" });
    expect(await quote({ ...zard, variant: "Holo 1st Edition" })).toMatchObject({ cents: 900000 });
  });
  it("reads alternate art versions, also when the name carries them", async () => {
    const alt = { set_name: "Evolving Skies", card_number: "215/203" };
    expect(await quote({ name: "Umbreon VMAX", variant: "Alternate Art Secret", ...alt })).toMatchObject({ cents: 141125 });
    expect(await quote({ name: "Umbreon VMAX (Alternate Art Secret)", variant: "Holofoil", ...alt })).toMatchObject({ cents: 141125 });
  });
  it("covers other games, with or without the set name", async () => {
    const op = { category: "One Piece", set_name: "Romance Dawn" };
    expect(await quote({ name: "Monkey.D.Luffy", card_number: "OP01-024", ...op })).toMatchObject({ cents: 143 });
    expect(await quote({ name: "Monkey D. Luffy", card_number: "OP01-024", ...op, set_name: "" })).toMatchObject({ cents: 143 });
    expect(await quote({ name: "Nami", card_number: "OP01-016", ...op })).toMatchObject({ cents: 300 });
    expect(await quote({ name: "Nami", card_number: "OP01-016", variant: "Parallel", ...op })).toMatchObject({ cents: 9000 });
    expect(await quote({ name: "Lightning Bolt", category: "Magic", set_name: "Unlimited" })).toMatchObject({ cents: 35000 });
  });
  it("gives nothing for a card it cannot identify with confidence", async () => {
    const none = async (c: Parameters<typeof quote>[0]) => expect(await quote(c)).toBeNull();
    await none({ ...zard, set_name: "" });
    await none({ ...zard, card_number: "5/102" });
    await none({ ...zard, variant: "Holo Unlimited Japanese" });
    await none({ ...zard, variant: "Holo German" });
    await none({ name: "リザードン", set_name: "Base Set", card_number: "4/102" });
    await none({ ...zard, variant: "Holo Error" });
    await none({ name: "Lugia VSTAR", set_name: "Silver Tempest", card_number: "139/195" }); // market price is null
    await none({ name: "Booster Pack", set_name: "Base Set", variant: "Sealed" });
  });
  it("does not call it a miss when one of its two services was down", async () => {
    fakeNetwork({ override: (u) => (u.host === "api.tcgdex.net" ? json({}, 500) : undefined) });
    expect(await tcgplayer.quote(zard)).toMatchObject({ cents: 42069 });
    await expect(tcgplayer.quote(snorlax)).rejects.toThrow("500");
  });
});

describe("ebay", () => {
  it("throws out junk and takes the median of the rest", () => {
    for (const l of CADE_MATCHES) expect(titleMatches(l.title, cade), l.title).toBe(true);
    expect(medianOfListings(CADE_JUNK, cade)).toBeNull();
    expect(medianOfListings([...CADE_JUNK, ...CADE_MATCHES, CADE_MATCHES[4]], cade)).toEqual({ cents: 34000, count: 5 });
    expect(medianOfListings(CADE_MATCHES.slice(0, 4), cade)).toEqual({ cents: 33000, count: 4 });
    expect(medianOfListings(CADE_MATCHES.slice(0, 3), cade)).toBeNull();
  });
  it.each([
    ["1999 Pokemon Base Set Charizard Holo 4/102 PSA 8 NM-MT", true],
    ["PSA 8 Charizard Base Set Unlimited #4 Holo Rare", true],
    ["Charizard Base Set Holo PSA 8", false], // no number
    ["1999 Pokemon Base Set Charizard Holo 4/102 PSA 8.5", false],
    ["1999 Pokemon Base Set Charizard 1st Edition 4/102 PSA 8", false],
    ["1999 Pokemon Base Set Shadowless Charizard 4/102 PSA 8", false],
    ["2000 Pokemon Base Set 2 Charizard 4/130 PSA 8", false],
    ["Pokemon Celebrations Classic Collection Charizard 4/102 PSA 8", false],
    ["Pokemon Japanese Base Set Charizard 4/102 PSA 8", false],
    ["Charizard 4/102 Base Set CGC 8 crossover to PSA 8", false],
    ["Charizard 4/102 Base Set BGS 8", false],
    ["Custom Charizard 4/102 Base Set PSA 8", false],
  ])("slab: %s -> %s", (title, ok) => expect(titleMatches(title, zard8)).toBe(ok));
  it.each([
    ["Charizard 4/102 Base Set Holo Rare Pokemon NM", true],
    ["Charizard 4/102 Base Set Holo Rare Pokemon Heavily Played HP", false],
    ["Charizard 4/102 Base Set Holo PSA 8", false],
    ["Charizard 4/102 Base Set Graded", false],
  ])("raw: %s -> %s", (title, ok) => expect(titleMatches(title, zard)).toBe(ok));
  it("does not mistake the grade for the card number, or a team for a colour", () => {
    const ten = priceable({ name: "Mewtwo", set_name: "Base Set", card_number: "10/102", grader: "PSA", grade: "10" });
    expect(titleMatches("Mewtwo Base Set Holo PSA 10", ten)).toBe(false);
    expect(titleMatches("Mewtwo Base Set Holo #10 PSA 10", ten)).toBe(true);
    const ohtani = priceable({ name: "Rafael Devers", category: "Baseball", set_name: "Topps Chrome", card_number: "25", year: 2018, grader: "PSA", grade: "10" });
    expect(titleMatches("2018 Topps Chrome Rafael Devers RC #25 Boston Red Sox PSA 10", ohtani)).toBe(true);
    expect(titleMatches("2018 Topps Chrome Rafael Devers RC #25 Red Refractor PSA 10", ohtani)).toBe(false);
  });
  it("asks for the card, its grade and the US site, and reuses its token", async () => {
    const net = fakeNetwork({ listings: CADE_MATCHES });
    expect(await ebay.quote(cade)).toEqual({
      cents: 34000, basis: "5 for sale now, the middle one asks this", url: "https://www.ebay.com/sch/i.html?_nkw=2021+Prizm+Cade+Cunningham+282+silver+PSA+10",
    });
    await ebay.quote(cade);
    expect(net.calls.map((c) => c.url.pathname)).toEqual(["/identity/v1/oauth2/token", ...Array(2).fill("/buy/browse/v1/item_summary/search")]);
    const { url, init } = net.calls[1];
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "2021 Prizm Cade Cunningham 282 silver PSA 10", limit: "100", category_ids: "261328", filter: "conditionIds:{2750}",
    });
    expect(init.headers).toMatchObject({ Authorization: "Bearer test-token", "X-EBAY-C-MARKETPLACE-ID": "EBAY_US" });
  });
  it("gets a new token once when the old one is refused", async () => {
    let searches = 0;
    fakeNetwork({ listings: CADE_MATCHES, override: (u) => (u.pathname.includes("search") && searches++ === 0 ? json({}, 401) : undefined) });
    expect(await ebay.quote(cade)).toMatchObject({ cents: 34000 });
  });
  it("keeps the query within eBay's 100 characters without losing name, number or grade", () => {
    const q = ebayQuery({ ...cade, set_name: "Panini National Treasures Basketball Collegiate First Off The Line Hobby Exclusive Edition", variant: "Gold Holo Patch Auto" });
    expect(q.length).toBeLessThanOrEqual(100);
    expect(q).toContain("Cade Cunningham 282");
    expect(q).toMatch(/PSA 10$/);
  });
  it("does not price a slab with an unknown grade, or a sealed box", async () => {
    const net = fakeNetwork({ listings: [listing("x", 1)] });
    expect(await ebay.quote({ ...cade, grade: "" })).toBeNull();
    expect(await ebay.quote(priceable({ name: "Booster Box", set_name: "Fossil", variant: "Sealed" }))).toBeNull();
    expect(net.calls).toHaveLength(0);
  });
});

describe("links", () => {
  it("always offers eBay sold listings, plus the source that fits the card", () => {
    expect(marketLinks(snorlax).map((l) => l.source)).toEqual(["tcgplayer", "ebay"]);
    expect(marketLinks(cade).map((l) => l.source)).toEqual(["ebay", "alt"]);
    const sold = new URL(marketLinks(cade)[0].url);
    expect(sold.origin + sold.pathname).toBe("https://www.ebay.com/sch/i.html");
    expect(Object.fromEntries(sold.searchParams)).toEqual({ _nkw: "2021 Prizm Cade Cunningham 282 silver PSA 10", LH_Sold: "1", LH_Complete: "1" });
    expect(marketLinks(cade)[1].url).toBe("https://alt.xyz/browse?query=2021+Prizm+Cade+Cunningham+282+PSA+10");
    expect(marketLinks(snorlax)[0].url).toBe("https://www.tcgplayer.com/search/pokemon/product?productLineName=pokemon&q=Snorlax+Jungle&view=grid");
  });
  it("asks eBay for what this very card sold for: number, company and grade of a slab, and no condition of a raw one", () => {
    const words = (c: Partial<PriceableCard> & { name: string }) => new URL(marketLinks(priceable({ category: "Pokemon", variant: "", condition: "", grader: "", grade: "", card_number: "", year: null, ...c })).find((l) => l.source === "ebay")!.url).searchParams.get("_nkw");
    const sport = (c: Partial<PriceableCard> & { name: string }) => words({ category: "Baseball", ...c });
    expect(words({ name: "Charizard", set_name: "Base Set", card_number: "4/102", variant: "Holo Unlimited", grader: "PSA", grade: "9" })).toBe("Base Set Charizard 4 PSA 9");
    expect(words({ name: "Accelgor", set_name: "White Flare", card_number: "094/086", variant: "Illustration Rare", condition: "NM" })).toBe("White Flare Accelgor 094");
    expect(words({ name: "Blanche", set_name: "Pokemon GO", card_number: "090/071", variant: "Japanese Hyper Rare", condition: "NM" })).toBe("Pokemon GO Blanche 090 japanese");
    expect(sport({ name: "Bob Gibson", set_name: "Topps", year: 1959, card_number: "514", grader: "PSA", grade: "5" })).toBe("1959 Topps Bob Gibson 514 PSA 5");
    expect(sport({ name: "Al Kaline", set_name: "1959 Topps", year: 1959, card_number: "360", condition: "VG" })).toBe("1959 Topps Al Kaline 360");
    expect(sport({ category: "Basketball", name: "Anthony Edwards", set_name: "Prizm", year: 2020, card_number: "258", variant: "Silver", grader: "CGC", grade: "10" })).toBe("2020 Prizm Anthony Edwards 258 silver CGC 10");
    expect(sport({ category: "Basketball", name: "Cade Cunningham", set_name: "National Treasures", year: 2021, card_number: "101", variant: "Rookie Patch Auto /99", grader: "BGS", grade: "9" })).toBe("2021 National Treasures Cade Cunningham 101 auto patch BGS 9");
    expect(words({ category: "One Piece", name: "Boa Hancock", set_name: "Romance Dawn", card_number: "OP01-078", variant: "Parallel", grader: "PSA", grade: "10" })).toBe("Romance Dawn Boa Hancock OP01-078 PSA 10 (alt,alternate,parallel)");
    // "-The" would leave out every title with that word.
    expect(words({ category: "One Piece", name: "Arlong", set_name: "Premium Booster -The Best-", card_number: "OP06-023", variant: "Full Art", condition: "NM" })).toBe("Premium Booster The Best Arlong OP06-023");
    expect(words({ category: "Magic", name: "Alexi's Cloak", set_name: "Prophecy", card_number: "29", variant: "Foil", condition: "MP" })).toBe("Prophecy Alexi's Cloak 29");
  });
  it("encodes whatever the vendor typed", () => {
    const odd = priceable({ name: `Mr. & "Ms." <b>é&x=1#?`, set_name: "Scarlet & Violet", card_number: "1/2" });
    for (const l of [...marketLinks(odd), ...marketLinks({ ...odd, grader: "PSA", grade: "10" })]) {
      expect(l.url).not.toMatch(/[\s"<>]|&x=1|#/);
      expect(new URL(l.url).protocol).toBe("https:");
    }
  });
});

describe("requestJson", () => {
  it("only talks to the listed hosts", async () => {
    const net = fakeNetwork();
    await expect(requestJson("https://example.com/")).rejects.toThrow("refusing");
    await expect(requestJson("http://tcgcsv.com/")).rejects.toThrow("refusing");
    expect(net.calls).toHaveLength(0);
  });
  it("times out even when the network ignores the abort signal", async () => {
    fakeNetwork({ timeoutMs: 20, override: () => new Promise<Response>(() => {}) });
    await expect(requestJson("https://tcgcsv.com/x")).rejects.toThrow("timed out");
  });
  it("spaces out requests to a host on the real network path", async () => {
    setPricingFetch(null);
    const at: number[] = [];
    vi.stubGlobal("fetch", async () => { at.push(performance.now()); return json({}); });
    await Promise.all(Array.from({ length: 3 }, () => requestJson("https://tcgcsv.com/x")));
    vi.unstubAllGlobals();
    expect(at).toHaveLength(3);
    expect(at[2] - at[0]).toBeGreaterThan(250); // two gaps of 150 ms, with room for timer rounding
  });
  it("leaves a failing host alone after five errors, and a 429 host at once", async () => {
    let net = fakeNetwork({ override: () => json({}, 503) });
    for (let i = 0; i < 8; i++) await requestJson("https://tcgcsv.com/x").catch(() => {});
    expect(net.calls).toHaveLength(5);
    net = fakeNetwork({ override: () => json({}, 429, { "retry-after": "30" }) });
    for (let i = 0; i < 3; i++) await requestJson("https://tcgcsv.com/x").catch(() => {});
    expect(net.calls).toHaveLength(1);
  });
});
