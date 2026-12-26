// A deck pasted as its game writes it: its basic lands and energies are left out, and no card of another game is "Here" or a stop of the walk.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { basicOf, deckOf } from "@/lib/wants/deck";
import { readWants } from "@/lib/wants/paste";
import type { Show, User } from "@/lib/types";
import { addCardsToCase, createCard, createShow, createWant, createWants, deleteWant, getWalk, listNotifications, listSlips, listWants, plainWants, registerForShow, searchShow, updateWant } from ".";
import { freshDb, makeUser } from "./testkit";

const ARENA = "About\nName Mardu Fetch\n\nDeck\n4 Lightning Bolt (M11) 149\n2 Forest Bear (ICE) 5\n18 Swamp (ANA) 3\n12 Island (ANA) 2\n1 Plains\n\nSideboard\n1 Snow-Covered Mountain (KHM) 283\n1 Lightning Bolt (M11) 149";
const LIVE = "Pokémon: 2\n3 Mew ex MEW 151\n4 Charizard ex OBF 125\n\nTrainer: 1\n4 Iono PAL 185\n\nEnergy: 2\n8 Basic {R} Energy SVE 2\n2 Fire Energy SVE 10\n1 Double Turbo Energy BRS 151\n\nTotal Cards: 60";
const PIECE = "1xOP01-001\n4xOP04-044\n4x Nami OP01-016\n10x DON!! cards";
const read = (t: string) => { const r = readWants(t); return { wants: r.wants.map((w) => `${w.copies} ${w.query}${w.game ? ` | ${w.game}` : ""}`), basics: r.basics.map((w) => `${w.copies} ${w.query}`), game: r.game, basic: r.basic, lines: r.lines, skipped: r.skipped }; };

describe("what a list says of itself", () => {
  it("an Arena export", () => {
    expect(read(ARENA)).toEqual({ wants: ["5 Lightning Bolt (M11) 149 | magic", "2 Forest Bear (ICE) 5 | magic"], basics: ["18 Swamp (ANA) 3", "12 Island (ANA) 2", "1 Plains", "1 Snow-Covered Mountain (KHM) 283"], game: "magic", basic: "land", lines: 3, skipped: [] });
  });
  it("a Pokemon TCG Live list", () => {
    const r = read(LIVE);
    expect([r.game, r.basic, r.skipped, r.lines]).toEqual(["pokemon", "energy", [], 4]);
    expect(r.basics).toHaveLength(2);
    expect(r.wants).toEqual(["3 Mew ex MEW 151 | pokemon", "4 Charizard ex OBF 125 | pokemon", "4 Iono PAL 185 | pokemon", "1 Double Turbo Energy BRS 151 | pokemon"]);
  });
  it("a One Piece list", () => {
    expect(read(PIECE)).toMatchObject({ wants: ["1 OP01-001 | one piece", "4 OP04-044 | one piece", "4 Nami OP01-016 | one piece"], basics: ["10 DON!! cards"], game: "one piece", basic: "don" });
  });
  it("a deck of names alone is known by its lands", () => expect(read("4 Counterspell\n4 Brainstorm\n17 Islands\nSideboard\n2 Pyroblast")).toMatchObject({ game: "magic", basics: ["17 Islands"] }));
  it("what somebody writes themselves, or for several customers, stays open", () => {
    for (const t of ["Island (Alpha)\nSwamp full art\nBlack Lotus", "Swamp\nIsland", "Lugia 9/111\nCounterspell (MMQ) 69", "2x Pikachu 58/102\n1x Zoro OP01-025\n3x Griffey 1989 Upper Deck #1", "Dana:\n2 Zoro OP01-025\nTheo:\n1 Counterspell (MMQ) 69\n2 Lugia"]) expect(read(t), t).toMatchObject({ game: "", basics: [], basic: null });
    expect(read("18 Island")).toMatchObject({ wants: ["18 Island | magic"], basics: [], game: "magic" });
    expect(read("Deck\n4 Counterspell (MMQ) 69\n4 Brainstorm (MMQ) 61\n1 Island (Alpha)\n2 Pikachu 58/102")).toMatchObject({ wants: ["4 Counterspell (MMQ) 69 | magic", "4 Brainstorm (MMQ) 61 | magic", "1 Island (Alpha) | magic", "2 Pikachu 58/102"], basics: [] });
  });
  it("what is a basic land or energy, and what is not", () => {
    expect(["Swamp (ANA) 3", "Swamp", "Wastes (OGW) 183a", "Island (UNF) 236 *F*", "Snow-Covered Forest", "Basic {W} Energy SVE 3", "Water Energy SMEnergy 3", "Fire Energy Energy 2"].map(basicOf)).toEqual(["land", "land", "land", "land", "land", "energy", "energy", "energy"]);
    expect(["Island (Alpha)", "Swamp full art", "Forest Bear (ICE) 5", "Island of Wak-Wak", "Mountain's Edge", "Double Turbo Energy BRS 151", "Swampert ex 64/264", "Plainswalker"].map(basicOf)).toEqual(Array(8).fill(null));
    expect(deckOf(["4 Zoro OP01-025", "4 Counterspell (MMQ) 69"], ["Deck"]).game).toBe("");
  });
});

describe("at the show", () => {
  let theo: User, show: Show;
  const names = () => Object.fromEntries(listWants(theo.id).map((w) => [w.query, w.matches.map((m) => m.name).sort()]));
  const paste = (text: string, back = false) => { const r = readWants(text); return createWants(theo.id, [...r.wants, ...(back ? r.basics : [])].map((w) => ({ query: w.query, copies: w.copies, game: w.game })), "higher"); };
  const table = (name: string, cards: [name: string, category: string, more?: object][]) => {
    const u = makeUser(name);
    registerForShow(u.id, show.id, name);
    addCardsToCase(u.id, show.id, cards.map(([n, category, more]) => createCard(u.id, { name: n, category, intent: "for_sale", ...more }).id));
    return u;
  };
  beforeEach(() => {
    freshDb(); theo = makeUser("Theo"); show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) });
    table("H13", [["Swampert", "Pokemon", { card_number: "064/264" }], ["Lightning Boltund", "Pokemon"], ["Iono", "Pokemon", { set_name: "Paldea Evolved", card_number: "185/193" }]]);
    table("G08", [["Marlynn // Treasure Island", "Flesh and Blood"], ["Opt", "Flesh and Blood"]]);
    table("A20", [["Lightning Bolt", "Magic", { set_name: "Magic 2011", card_number: "149" }], ["Island Sanctuary", "Magic"], ["Opt", "Magic"], ["Optimus Prime", "Magic"], ["Opt", ""]]);
  });
  it("Theo's deck: no Swampert, no Treasure Island, and the walk is the Magic table alone", () => {
    paste(ARENA + "\n4 Opt (ELD) 59", true);
    expect(names()).toMatchObject({ "Swamp (ANA) 3": [], "Island (ANA) 2": [], "Lightning Bolt (M11) 149": ["Lightning Bolt"], "Opt (ELD) 59": ["Opt", "Opt"] });
    expect(getWalk(theo.id, show.id).stops.map((s) => s.vendor_name)).toEqual(["A20"]);
  });
  it("a basic land that is put back is a card with that name, and a new Swampert rings nobody", () => {
    paste("Deck\n4 Lightning Bolt (M11) 149\n18 Swamp (ANA) 3\n18 Island", true);
    const n = listNotifications(theo.id).length;
    table("C01", [["Swampert ex", "Pokemon"], ["Swamp Mosquito", "Magic"]]);
    expect(listNotifications(theo.id)).toHaveLength(n);
    table("C02", [["Swamp", "Magic", { set_name: "Arena League" }], ["Island (Full Art)", "Magic"], ["Snow-Covered Island", "Magic"]]);
    expect(names()).toMatchObject({ "Swamp (ANA) 3": ["Swamp"], Island: ["Island (Full Art)"] });
  });
  it("lines saved before this have their words whole, and what is typed still begins a word", () => {
    createWant(theo.id, { query: "Swamp (ANA) 3" }); createWant(theo.id, { query: "Swamp" }); createWant(theo.id, { query: "Light Bolt" });
    expect(names()).toEqual({ "Swamp (ANA) 3": [], Swamp: [], "Light Bolt": ["Lightning Bolt", "Lightning Boltund"] });
    paste("Deck\n4 Opt (ELD) 59\n18 Swamp (ANA) 3", true);
    expect(plainWants(theo.id).find((w) => w.query === "Swamp (ANA) 3")).toMatchObject({ game: "magic", copies: 18 });
  });
  it("an old want for a basic land is a Magic card with that name, and nothing else: no stop, no alert (THEO-10)", () => {
    table("E04", [["Forest Guardian", "Pokemon"], ["Forest of Vitality", "Pokemon"], ["Treasure Island", "Magic"], ["Forest", "Pokemon"], ["Island Cave", "Pokemon"]]);
    for (const query of ["Island", "forest", "6 Forest", "Snow-Covered Forest", "Forests"]) createWant(theo.id, { query });
    for (const query of ["forest vitality", "Forest Guardian", "Treasure Island"]) createWant(theo.id, { query });
    expect(names()).toEqual({ Island: [], forest: [], "6 Forest": [], "Snow-Covered Forest": [], Forests: [], "forest vitality": ["Forest of Vitality"], "Forest Guardian": ["Forest Guardian"], "Treasure Island": ["Marlynn // Treasure Island", "Treasure Island"] });
    for (const w of plainWants(theo.id).slice()) if (!/^(?:island|6 forest|snow.*|forests?)$/i.test(w.query)) deleteWant(theo.id, w.id);
    expect(getWalk(theo.id, show.id).stops).toEqual([]);
    const n = listNotifications(theo.id).length;
    table("B07", [["Forest Seal Stone", "Pokemon"], ["Island Sanctuary", "Magic"]]);
    expect(listNotifications(theo.id)).toHaveLength(n);
    // The words of a search are what they were: its question is no want.
    expect(searchShow(show.id, { q: "forest" }).map((e) => e.name).sort()).toEqual(["Forest", "Forest Guardian", "Forest Seal Stone", "Forest of Vitality"]);
    table("B08", [["Island (Full Art)", "Magic"], ["Snow-Covered Forest", "Magic"], ["Forest", "Magic"]]);
    expect(listNotifications(theo.id).length).toBeGreaterThan(n);
    expect(names()).toEqual({ Island: ["Island (Full Art)"], forest: ["Forest"], "6 Forest": ["Forest"], "Snow-Covered Forest": ["Snow-Covered Forest"], Forests: ["Forest"] });
  });
  it("Theo's mixed lists: the lands are left out, whatever else is in it, and can be put back", () => {
    const mixed = readWants("Zoro\nBedlam (USG)\nAsh Blossom\n6 Forest\nDark Magician\nElsa"), pieces = readWants("4 Counterspell (MMQ)\n18 Island\nLuffy OP05-119\n4x Nami OP01-016");
    expect([mixed.wants.map((w) => w.query), mixed.basics.map((w) => [w.query, w.copies, w.game]), mixed.basic]).toEqual([["Zoro", "Bedlam (USG)", "Ash Blossom", "Dark Magician", "Elsa"], [["Forest", 6, "magic"]], "land"]);
    expect([pieces.wants.length, pieces.basics.map((w) => [w.query, w.copies])]).toEqual([3, [["Island", 18]]]);
    expect(readWants("Mew\nForest").basics).toHaveLength(1);
    expect(readWants("6 Forest").wants).toHaveLength(1);
    expect(readWants("6 Forest\n4 Island").basics).toEqual([]);
  });
  it("a Pokemon list and a One Piece list find theirs", () => {
    table("B10", [["Nami", "One Piece", { card_number: "OP01-016" }], ["Charizard ex", "Pokemon", { set_name: "Obsidian Flames", card_number: "125/197" }]]);
    paste(LIVE); paste(PIECE);
    expect(names()).toMatchObject({ "Iono PAL 185": ["Iono"], "Charizard ex OBF 125": ["Charizard ex"], "Nami OP01-016": ["Nami"] });
  });
  it("another card written in its place is of any game again", () => {
    paste("Deck\n4 Opt (ELD) 59\n2 Island");
    const [w] = plainWants(theo.id);
    expect(updateWant(theo.id, w.id, { query: w.query, copies: 2 }).game).toBe("magic");
    expect(updateWant(theo.id, w.id, { query: "Opt" }).game).toBe("");
    expect(listSlips(["Swamp (ANA) 3"])).toEqual({});
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM wants WHERE game NOT IN ('','magic')").get()).toEqual({ n: 0 });
  });
});
