// The hall the home page shows while no show is open: made-up tables, real card names, and it says that it is an example.
import { addRows, type FloorMap } from "@/lib/floormap";
import { buildScene, type SceneRow } from "./build";
import type { Scene } from "./scene";

type Line = [name: string, set: string, number: string, year: number, variant: string, grade: string, where?: "behind" | "pc"];
const TABLES: [booth: string, vendor: string, category: string, cards: Line[]][] = [
  ["A03", "The Long Box", "Baseball", [["Ken Griffey Jr.", "Upper Deck", "1", 1989, "", "PSA 9"], ["Roberto Clemente", "1965 Topps", "160", 1965, "", "PSA 5", "behind"], ["Derek Jeter", "SP", "279", 1993, "Foil", "SGC 7"]]],
  ["A14", "Second Edition", "Pokemon", [["Charizard", "Base Set", "4/102", 1999, "Holo Unlimited", "PSA 8", "behind"], ["Blastoise", "Base Set", "2/102", 1999, "Holo Unlimited", ""], ["Umbreon", "Neo Discovery", "13/75", 2001, "Holo", "PSA 8"]]],
  ["B06", "Quarter Court", "Basketball", [["Luka Doncic", "Prizm", "280", 2018, "Silver", "PSA 10", "behind"], ["Cade Cunningham", "Prizm", "282", 2021, "Silver", ""], ["Caitlin Clark", "Prizm WNBA", "22", 2024, "Silver", "PSA 9"]]],
  ["B12", "Untapped", "Magic", [["Sylvan Library", "Legends", "", 1994, "", ""], ["Mox Sapphire", "Unlimited", "", 1993, "", "BGS 7", "pc"], ["Rhystic Study", "Prophecy", "45", 2000, "", ""]]],
  ["C02", "Fresh Pulls", "Pokemon", [["Umbreon VMAX", "Evolving Skies", "215/203", 2021, "Alternate Art", "PSA 10", "behind"], ["Charizard ex", "151", "199/165", 2023, "Special Illustration Rare", ""], ["Giratina V", "Lost Origin", "186/196", 2022, "Alternate Art", ""]]],
  ["C15", "Fourth and Inches", "Football", [["Barry Sanders", "Score", "257", 1989, "", "PSA 9"], ["Justin Jefferson", "Select", "46", 2020, "Silver", "PSA 10", "behind"], ["Walter Payton", "1976 Topps", "148", 1976, "", "PSA 6", "pc"]]],
  ["D05", "Blue Line", "Hockey", [["Wayne Gretzky", "O-Pee-Chee", "18", 1979, "", "PSA 5", "pc"], ["Connor Bedard", "Upper Deck Series 2", "451", 2023, "Young Guns", "PSA 10", "behind"]]],
  ["D11", "Shadow Realm Singles", "Yu-Gi-Oh", [["Dark Magician", "Legend of Blue Eyes", "LOB-005", 2002, "Ultra Rare", "PSA 7"], ["Mirror Force", "Metal Raiders", "MRD-138", 2002, "Ultra Rare", "", "behind"]]],
  ["E08", "The Binder", "Pokemon", [["Lugia", "Neo Genesis", "9/111", 2000, "Holo 1st Edition", "BGS 9", "pc"], ["Charizard", "Base Set 2", "4/130", 2000, "Holo", "", "behind"], ["Gengar", "Fossil", "5/62", 1999, "Holo", "PSA 9"]]],
  ["F03", "Sea Kings", "One Piece", [["Nami", "Romance Dawn", "OP01-016", 2022, "Alternate Art", ""], ["Roronoa Zoro", "Romance Dawn", "OP01-025", 2022, "Alternate Art", "PSA 10", "behind"]]],
  ["F13", "Extra Time", "Soccer", [["Lamine Yamal", "Topps Chrome UEFA", "64", 2024, "Refractor", ""], ["Jude Bellingham", "Topps Chrome", "33", 2021, "Refractor", "PSA 10", "behind"]]],
];

function hall(): FloorMap {
  const front: FloorMap = { cols: 19, rows: 12, booths: [], landmarks: [{ kind: "stage", x: 7, y: 0, w: 5, h: 1 }] };
  const map = addRows(front, { from: "A", to: "F", perRow: 16, aisleEvery: 2, gapEvery: 8, twoDigits: true, direction: "across" });
  return { ...map, landmarks: [...map.landmarks, { kind: "food", x: 1, y: map.rows - 1, w: 3, h: 1 }, { kind: "entrance", x: 7, y: map.rows - 1, w: 5, h: 1 }] };
}

let made: Scene | undefined;
export function exampleScene(): Scene {
  return (made ??= buildScene({
    show: null, map: hall(), complete: true,
    rows: TABLES.flatMap(([booth, vendor, category, cards]) => cards.map(([name, set_name, card_number, year, variant, slab, where]): SceneRow => {
      const [grader = "", grade = ""] = slab ? slab.split(" ") : [];
      return { booth, vendor, category, name, set_name, card_number, year, variant, grader, grade, hidden: where !== undefined, pc: where === "pc", id: 0 };
    })),
  })!);
}
