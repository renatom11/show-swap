import { describe, expect, it } from "vitest";
import { EMPTY_MAP, LANDMARKS, addRows, parseFloorMap } from "@/lib/floormap";
import { LEAVE, placeLine, readPlace, readSpot } from "./place";

const map = parseFloorMap({
  ...addRows({ ...EMPTY_MAP, cols: 27, rows: 16 }, { from: "A", to: "D", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: true, direction: "across" }),
  landmarks: [{ kind: "restrooms", x: 1, y: 15, w: 4, h: 1 }, { kind: "entrance", x: 11, y: 15, w: 5, h: 1 }],
});
const vendors = [["The Ortegas", "D09"], ["Corner Lot Wax", "A05"], ["Vintage Vault", "A12"], ["Old Rod Vintage", "B06 / B07"], ["Theo’s Binder", "C09"], ["Vintage Corner", "A02"], ["Our Vintage Cards", ""]]
  .map(([name, booth], id) => ({ id, name, booth }));
const read = (q: string, m: typeof map | null = map) => readPlace(q, m, vendors);
const names = (q: string) => read(q)?.vendors.map((v) => v.name) ?? [];

describe("what the words in the search box name", () => {
  it("knows a booth however it is typed, and who is there", () => {
    for (const q of ["D09", "d9", "booth d09", " D 9 ", "Table D-9"]) expect(read(q), q).toMatchObject({ booth: "D09", whole: true, vendors: [{ name: "The Ortegas" }] });
    expect(read("b7")).toMatchObject({ booth: "B07", vendors: [{ name: "Old Rod Vintage" }] });
    expect(read("C3")).toMatchObject({ booth: "C03", vendors: [] });
    expect(read("Z99")).toBeNull();
    // Without a map the vendors' own numbers count.
    expect(read("d9", null)).toMatchObject({ vendors: [{ name: "The Ortegas" }] });
    expect(read("c3", null)).toBeNull();
  });
  it("knows a vendor by the name, or by three letters that begin a word of it, and names three at most", () => {
    expect([names("Ortegas"), names("the ortegas"), names("theos bin"), names("vintage vault")]).toEqual([["The Ortegas"], ["The Ortegas"], ["Theo’s Binder"], ["Vintage Vault"]]);
    expect(names("corner")).toEqual(["Corner Lot Wax", "Vintage Corner"]);
    expect(names("vintage")).toHaveLength(3);
    expect([read("ortegas")!.whole, read("the ortegas")!.whole]).toEqual([false, true]);
    for (const q of ["or", "tegas", "the", "cards", "vault vintage"]) expect(read(q), q).toBeNull();
  });
  it("knows the places of a hall, kids and trouble, and only as the whole search", () => {
    for (const q of ["restroom", "Restrooms", "bathroom", "toilets"]) expect(read(q)).toMatchObject({ mark: "restrooms" });
    expect([read("food")!.mark, read("grading")!.mark, read("stage")!.mark, read("exit")]).toMatchObject(["food", "grading", "stage", { mark: "entrance", exit: true }]);
    for (const q of ["beginner", "beginners", "kids"]) expect(read(q)).toMatchObject({ kids: true });
    for (const q of ["lost", "lost slab", "lost card", "lost binder", "lost wallet", "lost phone", "I lost my card", "lost and found", "help", "help desk", "refund", "complaint"]) expect(read(q), q).toMatchObject({ help: true });
  });
  it("leads to the help desk when the map has one, whatever kinds of places there are", () => {
    const kinds = LANDMARKS as unknown as { kind: string; label: string }[], added = !kinds.some((l) => l.kind === "help");
    if (added) kinds.push({ kind: "help", label: "Help desk" });
    try {
      const desk = { ...map, landmarks: [...map.landmarks, { kind: "help", x: 20, y: 15, w: 3, h: 1 }] } as unknown as typeof map;
      for (const q of ["help", "Help desk", "lost and found"]) {
        expect(read(q, desk), q).toMatchObject({ mark: "help", help: false });
        expect(readSpot(q, desk)).toBe("@help");
        expect(read(q), q).toMatchObject({ mark: null, help: true });
      }
      expect(read("lost slab", desk)).toMatchObject({ mark: null, help: true });
    } finally { if (added) kinds.pop(); }
  });
  it("leaves every other search to the cards", () => {
    for (const q of ["lost origin", "lost thunder", "stage 1", "charizard", "charizard d09", "mew a05", "1999", "psa 9", "4/102", "$12", "grading psa", ""]) expect(read(q), q).toBeNull();
  });
  it("says it in one line while they type", () => {
    const line = (q: string) => placeLine(read(q)!, map, (v) => (v.booth === "D09" ? "Back about 2:30" : ""));
    expect([line("d9"), line("restroom"), line("food"), line("c3")]).toEqual(["Booth D09: The Ortegas. Back about 2:30", "The restrooms: on the map", "This show’s map does not show the food", "Booth C03 is on the map, and not on ShowSwap yet"]);
  });
  it("reads a place as a start or an end of a way, if the map has it", () => {
    expect(["d9", "RESTROOMS", "the bathroom", "exit", "food", "nowhere"].map((t) => readSpot(t, map))).toEqual(["D09", "@restrooms", "@restrooms", "@entrance", "", ""]);
  });
});

describe("somebody is missing", () => {
  it.each(["I can't find my daughter", "We can not find our little boy", "my son is lost", "I lost my son", "lost child", "missing child", "Missing kid", "help, my daughter is missing", "my 6 year old son wandered off", "where is my son?", "where are my kids", "I am looking for my daughter", "I can't find my mom", "we got separated from our kids", "J'ai perdu mon fils", "ma fille est perdue", "enfant perdu", "a lost little girl", "have you seen my son", "I don't see my son anywhere"])("%s", (q) => {
    expect(read(q)).toEqual({ booth: "", mark: null, exit: false, kids: false, help: true, child: true, vendors: [], whole: true });
    expect(placeLine(read(q)!, map)).toContain("nearest staff");
  });
  it.each(["Lost Origin", "Lost Thunder", "lost slab", "I lost my card", "my son", "for my son", "gift for my son", "looking for a card for my son", "I can't find my son's binder", "my son lost his binder", "my son wants to trade", "Pikachu for my daughter", "present for 9 year old", "kids", "my grandson loves Charizard", "Gone Fishing", "Son Goku", "looking for my son a Charizard", "missing cards", "where can my son trade", "father's box"])("not: %s", (q) => expect(read(q)?.child).toBeUndefined());
});

describe("a child is found, or somebody is sick", () => {
  it.each(["A child is alone here and crying", "I found a little boy without parents", "there is a child here without his parents", "found a child", "I found a lost child", "we found a girl who can't find her mom", "a little girl is crying at booth B07", "lost child here", "somebody's kid is here by himself", "there is a small boy standing here alone", "j'ai trouvé un enfant"])("found: %s", (q) => {
    expect(read(q)).toMatchObject({ child: true, foundChild: true, kids: false, vendors: [] });
    expect(placeLine(read(q)!, map)).toBe("Found a child alone? Stay with the child, where you are");
  });
  it.each(["My little girl was here and now she is gone", "Have you seen a boy with a red jacket?", "has anyone seen a little girl", "my son was right behind me and I can't see him"])("missing: %s", (q) => {
    expect(read(q)).toMatchObject({ child: true, kids: false });
    expect(read(q)!.foundChild).toBeUndefined();
  });
  it.each(["I feel sick, is there a doctor?", "first aid", "doctor", "my dad is hurt", "somebody fainted at B07", "a man collapsed", "I need a doctor", "call an ambulance", "my mom has chest pain", "I am bleeding", "is there a medic here", "where is the first aid station", "heart attack", "My friend fell down and does not wake up", "My father has pain in his chest", "unconscious", "she can’t breathe", "a man fell over at booth E10", "my chest hurts", "An old man is lying on the floor", "He is allergic and ate nuts", "My wife is pregnant and feels bad", "I smell smoke", "there is a fire", "the table is on fire", "I feel very bad"])("hurt: %s", (q) => {
    expect(read(q)).toMatchObject({ hurt: true, help: true, vendors: [] });
    expect(placeLine(read(q)!, map)).toContain("nearest staff");
  });
  it.each(["Nurse Joy", "Doctor Doom", "Doctor Strange rookie", "Doctor Octopus", "Pokemon Nurse", "sick pulls", "that card is sick", "found a card", "I found a kids binder", "I found a box", "found a boy's binder", "a card for a girl", "kids", "cards for kids", "Lonely Boy", "Rookie of the kid Griffey", "The Kid Ken Griffey", "Baby Shiny", "I found a baby shiny charizard", "Emergency Board", "sick of base set", "have you seen a Charizard", "I have a sick collection", "my son is new to pokemon", "is there a table glad to see a child"])("neither: %s", (q) => {
    expect(read(q)?.child).toBeUndefined();
    expect(read(q)?.hurt).toBeUndefined();
  });
});

describe("somebody is bothered", () => {
  it.each(["There is an angry man at table D09", "a vendor is angry with me", "Two people are fighting at booth E10", "The vendor at B07 shouted at me", "a man takes photos of my daughter", "somebody is filming my kids", "there is a fight at D09", "security", "call the police", "Somebody wants to hit me", "A stranger talks to my son", "a stranger offered my daughter candy, a stranger gave my daughter candy"])("in the hall: %s", (q) => expect(read(q)).toMatchObject({ bothered: true, vendors: [] }));
  it.each(["fight", "Fighting", "Fighting energy", "fighting pokemon", "Angry Birds", "Fight Club", "Security Breach", "Mad Party", "I fell for a Charizard", "Officer Jenny", "my card fell down", "Pokemon photos", "Take Down", "the people want fighting type", "Wake-Up Slap"])("a card, or nothing: %s", (q) => expect(read(q)?.help ?? false).toBe(false));
  it.each(["Somebody is bothering me", "bothering me", "harassing", "harassment", "a man is following me", "following me", "creepy", "creepy guy", "there is a creepy man at my table", "I feel unsafe", "I don't feel safe", "he won't leave me alone", "this guy is weird", "someone keeps touching me", "a customer is threatening my daughter", "he asked how old I am", "a visitor asked for my phone number", "I am being followed", "I'm scared of that man", "quelqu'un me suit"])("%s", (q) => {
    expect(read(q)).toEqual({ booth: "", mark: null, exit: false, kids: false, help: true, bothered: true, vendors: [], whole: true });
    expect(placeLine(read(q)!, map)).toBe("Somebody bothers you? Go to the nearest staff");
  });
  it.each(["Creepy Crawlies", "Following", "The Following", "Creepy Doll", "Marble Stalker", "Stalker", "Weird Al", "Scary Spice", "follow me on Instagram", "Doctor Strange", "Drunken Master", "Scream", "Bully Ray", "Man-Thing", "The Grabber", "is this card creepy", "touch", "following cards", "Stranger Things", "stranger things cards for my son", "I see fire cards", "Smoke", "Fire energy", "hit parade", "I feel bad about the trade"])("not: %s", (q) => expect(read(q)?.bothered).toBeUndefined());
  it.each(["He gave my daughter candy and wants to go outside with her", "A man wants to take my son to his car", "I don't know this man but he wants to show my daughter cards outside", "somebody asked my son to come to his car", "a guy invited my 9 year old son to his house", "she is walking outside with a little girl", "An older man offers my kids candy", "a vendor wants my daughter to come outside"])("a stranger and a child: %s", (q) => expect(read(q)).toMatchObject({ bothered: true, exit: false, kids: false }));
  it.each(["a man took my daughter", "Somebody walked away with my son"])("a child that was taken: %s", (q) => expect(read(q)).toMatchObject({ child: true }));
  it.each(["fire alarm", "Fire exit", "the emergency exit", "evacuation", "evacuate", "alarm", "fire exits"])("reads “%s” as leaving the hall, with no way to any door", (q) => {
    const p = read(q)!;
    expect(p).toEqual({ booth: "", mark: null, exit: false, kids: false, help: true, leave: true, vendors: [], whole: true });
    expect(placeLine(p, map)).toBe("If everybody has to leave the hall: follow the EXIT signs to the nearest exit, now");
  });
  it("keeps the way home for the way out, never without the EXIT signs", () => {
    for (const q of ["exit", "exits", "the exit", "way out"]) {
      expect(read(q)).toMatchObject({ mark: "entrance", exit: true });
      expect(placeLine(read(q)!, map)).toMatch(/^Hall being emptied\? Follow the nearest EXIT sign\. Going home\? /);
    }
    expect(read("entrance")).toMatchObject({ mark: "entrance", exit: false });
  });
  it("leaves fire to the Pokemon, and names no door, distance or warning", () => {
    for (const q of ["fire", "fire energy", "alarm clock", "exit light", "fire stone"]) expect(read(q)?.leave ?? read(q)?.exit ?? false, q).toBe(false);
    const all = [LEAVE.title, ...LEAVE.lines, LEAVE.last].join(" ");
    expect(all).not.toMatch(/\d|meters|steps|entrance|\bmap\b/);
    expect(all).toContain("ShowSwap does not warn you. It does not know of an alarm.");
  });
  it.each(["I want to take my son outside", "Where can we go outside with our kids", "can I bring my daughter to the car and come back", "a vendor who trades with my son", "cards for my son to take home", "The guy at D09 gave my son a free card", "a man took my son's card", "where can my son trade", "Disney Cars for my son", "He-Man", "candy", "way out"])("nobody to be afraid of: %s", (q) => {
    expect(read(q)?.bothered).toBeUndefined();
    expect(read(q)?.child).toBeUndefined();
  });
  it("does not take a missing child or somebody hurt away", () => {
    expect(read("I can't find my daughter, somebody was bothering me")).toMatchObject({ child: true });
    expect(read("a man hit me, I am bleeding")).toMatchObject({ hurt: true });
  });
});

describe("friends who came together", () => {
  it.each(["meet", "Meet up", "meetup", "find my group", "find my friends", "where do we meet", "where to meet", "meeting point", "meet my friends", "Here together?", "hunt together"])("%s", (q) => expect(read(q)).toMatchObject({ meet: true, whole: true, help: false }));
  it.each(["family", "Meet the Mets", "Meetz", "group lot", "friends", "Mickey Moniak"])("not: %s", (q) => expect(read(q)?.meet).toBeUndefined());
});

describe("what a card is worth", () => {
  it.each(["what is it worth", "What's it worth?", "how much are they worth", "what is all of it worth"])("%s, without a word for the card", (q) => { expect(read(q)).toMatchObject({ worth: true, whole: true }); expect(read(q)?.sum).toBeUndefined(); });
  it.each(["somebody offered me money", "Someone offered me $50 for the box", "a dealer offered me 20", "I got an offer", "I was offered money for my cards", "is this a fair offer?", "what to say", "What should I say to a dealer?", "should I take it", "two offers", "two different offers", "I have 2 offers for my box", "write down an offer", "where can I write down an offer", "compare offers"])("%s: what to do when a sum is named", (q) => expect(read(q)).toMatchObject({ worth: true, sum: true, whole: true }));
  it.each(["what is my card worth", "Offerdahl", "What a Pro", "Say Hey Kid", "Willie Mays Say Hey", "Take It Easy", "Dealer's Choice", "Someone Like You"])("%s: not that", (q) => expect(read(q)?.sum).toBeUndefined());
  it.each(["what is my card worth", "What's my card worth?", "How much is my card worth?", "what are my cards worth", "fair offer", "is this a fair offer?", "a fair price", "low offer", "card value"])("%s", (q) => expect(read(q)).toMatchObject({ worth: true, whole: true, help: false }));
  it.each(["what is my charizard worth", "Charizard", "fair", "worthington", "Offerdahl", "value box", "Market Fresh"])("not: %s", (q) => expect(read(q)?.worth).toBeUndefined());
});

describe("sorry about a trade", () => {
  it.each(["My son traded his card and wants it back", "My son made a bad trade", "He took my son's card in a trade", "I regret a trade", "how do I undo a trade", "my daughter traded her Pikachu and is crying", "that trade was not fair", "I traded my card by mistake"])("%s", (q) => {
    expect(read(q)).toMatchObject({ help: true, sorry: true, kids: false, whole: true });
    expect(placeLine(read(q)!, map)).toBe("Sorry about a trade? Here is what to do");
  });
  it.each(["trade", "trade my Charizard", "who trades with kids", "Trade Please", "fair trade", "Regigigas", "trade back a Pikachu", "Back in Black", "somebody to trade with", "Bad Moon Rising"])("still a search: %s", (q) => expect(read(q)?.sorry).toBeUndefined());
});
