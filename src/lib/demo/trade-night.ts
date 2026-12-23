// Tonight's trade night at the demo show: twenty people with a few cards and a few wants, and Casey, Sam and one of the vendors among
// them (./seed.ts, piece "trade-night"). Who sits where is worked out when somebody looks (src/lib/data/trade-night-seat.ts).
import { DEMO_ROOM } from "@/lib/data/trade-night-seat";
import type { ImportedCard } from "@/lib/importers/types";
import type { Demo } from "./kit";

type Pick = [name: string, set: string, number: string, year: number, variant: string, condition: string];
interface Somebody { user: string; name: string; cards: Pick[]; wants: string[]; with?: string; guests?: number; category?: string }

const PEOPLE: Somebody[] = [
  { user: "malik", name: "Malik", wants: ["typhlosion neo genesis", "umbreon v"], cards: [
    ["Blastoise", "Base Set", "2/102", 1999, "Holo Unlimited", "LP"], ["Gengar", "Fossil", "5/62", 1999, "Holo Unlimited", "NM"], ["Dragonite", "Fossil", "4/62", 1999, "Holo Unlimited", "LP"]] },
  { user: "paloma", name: "Paloma", wants: ["feraligatr", "gengar fossil"], cards: [
    ["Alakazam", "Base Set", "1/102", 1999, "Holo Unlimited", "NM"], ["Espeon", "Neo Discovery", "1/75", 2001, "Holo Unlimited", "NM"], ["Sylveon VMAX", "Evolving Skies", "212/203", 2021, "Alternate Art", "NM"]] },
  { user: "tomasz", name: "Tomasz", with: "paloma", wants: ["dragonite fossil", "snorlax"], cards: [
    ["Ninetales", "Base Set", "12/102", 1999, "Holo Unlimited", "LP"], ["Rayquaza VMAX", "Evolving Skies", "218/203", 2021, "Alternate Art", "NM"]] },
  { user: "dee", name: "Dee", wants: ["ampharos", "lugia"], cards: [
    ["Gyarados", "Base Set", "6/102", 1999, "Holo Unlimited", "NM"], ["Scyther", "Jungle", "10/64", 1999, "Holo Unlimited", "NM"], ["Vaporeon", "Jungle", "12/64", 1999, "Holo Unlimited", "LP"]] },
  { user: "jonah", name: "Jonah", guests: 1, wants: ["lapras fossil", "scyther jungle"], cards: [
    ["Mewtwo", "Base Set", "10/102", 1999, "Holo Unlimited", "LP"], ["Snorlax", "Jungle", "11/64", 1999, "Holo Unlimited", "NM"]] },
  { user: "mei", name: "Mei", wants: ["rayquaza evolving skies", "blastoise base set"], cards: [
    ["Venusaur", "Base Set", "15/102", 1999, "Holo Unlimited", "NM"], ["Umbreon", "Neo Discovery", "13/75", 2001, "Holo Unlimited", "LP"], ["Giratina V", "Lost Origin", "186/196", 2022, "Alternate Art", "NM"]] },
  { user: "oscar", name: "Oscar", wants: ["jolteon jungle", "espeon"], cards: [
    ["Raichu", "Base Set", "14/102", 1999, "Holo Unlimited", "NM"], ["Flareon", "Jungle", "3/64", 1999, "Holo Unlimited", "NM"]] },
  { user: "lena", name: "Lena", wants: ["slowking", "vaporeon"], cards: [
    ["Zapdos", "Base Set", "16/102", 1999, "Holo Unlimited", "LP"], ["Pikachu", "Base Set", "58/102", 1999, "Unlimited", "NM"], ["Charizard ex", "151", "199/165", 2023, "Special Illustration Rare", "NM"]] },
  { user: "bigrob", name: "Big Rob", wants: ["hitmonchan base set", "charizard 151"], cards: [
    ["Chansey", "Base Set", "3/102", 1999, "Holo Unlimited", "NM"], ["Magneton", "Base Set", "9/102", 1999, "Holo Unlimited", "LP"], ["Machamp", "Base Set", "8/102", 1999, "1st Edition Holo", "NM"]] },
  { user: "yuki", name: "Yuki", wants: ["giratina", "umbreon neo discovery"], cards: [
    ["Mew ex", "151", "205/165", 2023, "Special Illustration Rare", "NM"], ["Leafeon V", "Evolving Skies", "167/203", 2021, "Alternate Art", "NM"], ["Beedrill", "Base Set", "17/102", 1999, "Unlimited", "NM"]] },
  { user: "farah", name: "Farah", wants: ["mew ex 151", "flareon jungle"], cards: [
    ["Dragonair", "Base Set", "18/102", 1999, "Unlimited", "NM"], ["Glaceon VMAX", "Evolving Skies", "209/203", 2021, "Alternate Art", "NM"], ["Pidgeotto", "Base Set", "22/102", 1999, "Unlimited", "LP"]] },
  { user: "northstar", name: "NorthStar", wants: ["glaceon", "leafeon"], cards: [
    ["Electabuzz", "Base Set", "20/102", 1999, "Unlimited", "NM"], ["Lugia V", "Silver Tempest", "186/195", 2022, "Alternate Art", "NM"]] },
  { user: "vince", name: "Vince", category: "Basketball", wants: ["luka doncic prizm", "victor wembanyama"], cards: [
    ["Cade Cunningham", "2021 Prizm", "282", 2021, "Silver", "NM"], ["Trae Young", "2018 Prizm", "78", 2018, "Silver", "NM"], ["Ja Morant", "2019 Prizm", "249", 2019, "", "NM"]] },
  { user: "tasha", name: "Tasha", category: "Basketball", wants: ["ja morant", "cade cunningham"], cards: [
    ["Luka Doncic", "2018 Prizm", "280", 2018, "", "NM"], ["Tyrese Haliburton", "2020 Prizm", "262", 2020, "Silver", "NM"]] },
  { user: "coachk", name: "Coach K", category: "Basketball", wants: ["haliburton", "trae young"], cards: [
    ["Victor Wembanyama", "2023 Prizm", "136", 2023, "", "NM"], ["Isiah Thomas", "1986 Fleer", "109", 1986, "", "EX"]] },
  { user: "drew", name: "Drew", category: "Baseball", wants: ["riley greene", "bobby witt"], cards: [
    ["Tarik Skubal", "2021 Topps Chrome", "71", 2021, "Refractor", "NM"], ["Miguel Cabrera", "2000 Topps Traded", "T40", 2000, "", "NM"]] },
  { user: "anneke", name: "Anneke", category: "Baseball", wants: ["miguel cabrera", "tarik skubal"], cards: [
    ["Riley Greene", "2022 Topps Chrome", "220", 2022, "Refractor", "NM"], ["Spencer Torkelson", "2022 Topps", "658", 2022, "", "NM"]] },
  { user: "gus", name: "Gus", category: "Baseball", wants: ["torkelson", "luka doncic"], cards: [
    ["Bobby Witt Jr.", "2022 Topps Chrome", "222", 2022, "", "NM"], ["Paul Skenes", "2024 Topps Chrome", "188", 2024, "Refractor", "NM"]] },
  { user: "ilse", name: "Ilse", category: "Magic", wants: ["sylvan library", "umbreon v"], cards: [
    ["Rhystic Study", "Prophecy", "45", 2000, "", "LP"], ["Force of Will", "Alliances", "28", 1996, "", "LP"]] },
  { user: "quinn", name: "Quinn", category: "Magic", wants: ["rhystic study", "typhlosion"], cards: [
    ["Sylvan Library", "Legends", "", 1994, "", "MP"], ["Cyclonic Rift", "Return to Ravnica", "35", 2012, "Foil", "NM"]] },
];

export function tradeNight(d: Demo): void {
  let night = 0;
  d.step(() => {
    d.db.prepare("INSERT OR IGNORE INTO trade_nights (show_id, day_no, starts, ends, place, tables, seats, demo, created_at) VALUES (?, 0, ?, ?, ?, ?, ?, 1, ?)")
      .run(d.live.id, 18 * 60, 20 * 60 + 30, DEMO_ROOM.place, DEMO_ROOM.tables, DEMO_ROOM.seats, new Date().toISOString());
    night = (d.db.prepare("SELECT id FROM trade_nights WHERE show_id = ? AND demo = 1").get(d.live.id) as { id: number } | undefined)?.id ?? 0;
  });
  if (!night) return;
  let n = 0;
  const join = (user: number, guests = 0) => {
    d.db.prepare("INSERT OR IGNORE INTO trade_night_people (night_id, user_id, name, code, guests, status, on_screen, stays, joined_at) SELECT ?, id, name, ?, ?, 'here', 1, 1, ? FROM users WHERE id = ?")
      .run(night, `2NGT${22 + n++}`, guests, new Date().toISOString(), user);
  };
  for (const p of PEOPLE) d.step(() => {
    const user = d.account(p.user, p.name, "");
    d.cards(user, "generic", p.cards.map(([name, set_name, card_number, year, variant, condition], i): ImportedCard => ({
      name, set_name, card_number, year, variant, condition, category: p.category ?? "Pokemon", grader: "", grade: "", cert_number: "", quantity: 1, market_cents: null, image_url: "", notes: "",
      intent: "for_trade", external_id: `night-${p.user}-${i}`, dedupe_key: `night:${p.user}:${i}`,
    })));
    for (const query of p.wants) d.want(p.user, { query });
    join(user, p.guests);
    if (p.with) d.db.prepare("UPDATE trade_night_people SET party = (SELECT id FROM trade_night_people WHERE night_id = ? AND user_id = ?) WHERE night_id = ? AND user_id IN (?, ?)").run(night, d.user(p.with), night, user, d.user(p.with));
  });
  for (const user of ["fan", "sam", "vintage"]) d.step(() => join(d.user(user)));
}
