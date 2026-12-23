// Which set comes before which in a box. Release order, because that is how set boxes are filed; the year alone would leave five sets of
// 2024 in no order. English Pokemon sets are listed here; everything else goes by the year on the card and then by name.
import { isGame, norm, setKey } from "@/lib/pricing/cardtext";
import { pokemonSetKey } from "@/lib/sets/identify";
import type { PriceableCard } from "@/lib/pricing/types";

export interface Era { key: string; name: string; sets: string }
/** Newest last. "2024:A;B" are the sets of that year in order. An era's promos follow its last set. */
export const ERAS: readonly Era[] = [
  { key: "wotc", name: "Base Set to Skyridge", sets: "1999:Base Set;Jungle;Fossil|2000:Base Set 2;Team Rocket;Gym Heroes;Gym Challenge;Neo Genesis|2001:Neo Discovery;Southern Islands;Neo Revelation|2002:Neo Destiny;Legendary Collection;Expedition Base Set|2003:Aquapolis;Skyridge;Wizards Black Star Promos" },
  { key: "ex", name: "EX era", sets: "2003:Ruby & Sapphire;Sandstorm;Dragon|2004:Team Magma vs Team Aqua;Hidden Legends;FireRed & LeafGreen;POP Series 1;Team Rocket Returns|2005:Deoxys;Emerald;POP Series 2;Unseen Forces;Delta Species|2006:Legend Maker;POP Series 3;Holon Phantoms;POP Series 4;Crystal Guardians;Dragon Frontiers|2007:Power Keepers;POP Series 5;Nintendo Black Star Promos" },
  { key: "dp", name: "Diamond & Pearl to HGSS", sets: "2007:Diamond & Pearl;Mysterious Treasures;Secret Wonders|2008:Great Encounters;Majestic Dawn;Legends Awakened;Stormfront|2009:Platinum;Rising Rivals;Supreme Victors;Arceus|2010:HeartGold & SoulSilver;Unleashed;Undaunted;Triumphant|2011:Call of Legends;DP Black Star Promos;HGSS Black Star Promos" },
  { key: "bw", name: "Black & White", sets: "2011:Black & White;Emerging Powers;Noble Victories|2012:Next Destinies;Dark Explorers;Dragons Exalted;Dragon Vault;Boundaries Crossed|2013:Plasma Storm;Plasma Freeze;Plasma Blast;Legendary Treasures;BW Black Star Promos" },
  { key: "xy", name: "XY", sets: "2014:XY;Flashfire;Furious Fists;Phantom Forces|2015:Primal Clash;Double Crisis;Roaring Skies;Ancient Origins;BREAKthrough|2016:BREAKpoint;Generations;Fates Collide;Steam Siege;Evolutions;XY Black Star Promos" },
  { key: "sm", name: "Sun & Moon", sets: "2017:Sun & Moon;Guardians Rising;Burning Shadows;Shining Legends;Crimson Invasion|2018:Ultra Prism;Forbidden Light;Celestial Storm;Dragon Majesty;Lost Thunder|2019:Team Up;Detective Pikachu;Unbroken Bonds;Unified Minds;Hidden Fates;Cosmic Eclipse;SM Black Star Promos" },
  { key: "swsh", name: "Sword & Shield", sets: "2020:Sword & Shield;Rebel Clash;Darkness Ablaze;Champion's Path;Vivid Voltage|2021:Shining Fates;Battle Styles;Chilling Reign;Evolving Skies;Celebrations;Celebrations Classic Collection;Fusion Strike|2022:Brilliant Stars;Astral Radiance;Pokemon GO;Lost Origin;Silver Tempest|2023:Crown Zenith;SWSH Black Star Promos" },
  { key: "sv", name: "Scarlet & Violet", sets: "2023:Scarlet & Violet;Paldea Evolved;Obsidian Flames;151;Paradox Rift|2024:Paldean Fates;Temporal Forces;Twilight Masquerade;Shrouded Fable;Stellar Crown;Surging Sparks|2025:Prismatic Evolutions;Journey Together;Destined Rivals;Black Bolt;White Flare;SVP Black Star Promos" },
  { key: "me", name: "Mega Evolution", sets: "2025:Mega Evolution;Phantasmal Flames|2026:Ascended Heroes;Perfect Order;Chaos Rising;Pitch Black;30th Celebration;Delta Reign;MEP Black Star Promos" },
];

interface Known { year: number; at: number; era: string }
let table: Map<string, Known> | null = null;
function known(key: string): Known | undefined {
  if (!table) {
    table = new Map();
    let at = 0;
    for (const e of ERAS) for (const part of e.sets.split("|")) {
      const [year, names] = part.split(":");
      for (const name of names.split(";")) table.set(bare(pokemonSetKey(name)), { year: Number(year), at: ++at, era: e.key });
    }
  }
  return table.get(key);
}

/** The gallery of a set is filed behind it, not as a set of its own: its letters put it there. */
const bare = (key: string) => key.replace(/^(wizards|nintendo|dp|hgss|bw|xy|sm|swsh|svp|sv|mep) (black star )?promos$/, "$1 promos").replace(/^sv promos$/, "svp promos").replace(/(?<=.) (trainer gallery|galarian gallery|shiny vault|radiant collection)$/, "");

/** "pokemon" for every way to write it, "basketball" for "Basketball Cards". "" when the card does not say. */
export function gameKey(category: string): string {
  const g = norm(category).replace(/ (tcg|ccg|trading card game|cards?)$/, "");
  return /^(pokemon|pkmn)\b/.test(g) ? "pokemon" : g;
}
/** Sports, wrestling, films: filed by surname and by year. */
export const isSport = (category: string) => category.trim() !== "" && !isGame({ category } as PriceableCard);

export interface SetPlace {
  /** The same for every way to write the set. */
  key: string;
  year: number | null;
  /** Its place among the sets that are listed here; 0 when it is not. */
  at: number;
  era: string;
  promo: boolean;
}
/** A sports set is a new one every year, so its year is part of which set it is. */
export function placeOfSet(card: { category: string; set_name: string; year: number | null }): SetPlace {
  const game = gameKey(card.category);
  if (game === "pokemon" || (game === "" && known(bare(pokemonSetKey(card.set_name))))) {
    const key = bare(pokemonSetKey(card.set_name));
    const k = known(key);
    const year = k?.year ?? card.year ?? null;
    return { key: `pokemon:${key}`, year, at: k?.at ?? 0, era: k?.era ?? (key ? eraOfYear(year, key) : ""), promo: / promos?$/.test(key) };
  }
  const key = setKey(card.set_name);
  const written = Number(/\b(18|19|20)\d\d\b/.exec(card.set_name)?.[0] ?? 0) || null;
  const year = card.year ?? written;
  return { key: `${game}:${isSport(card.category) ? `${year ?? ""}:` : ""}${key}`, year, at: 0, era: "", promo: / promos?$/.test(key) };
}
function eraOfYear(year: number | null, key: string): string {
  if (year === null) return "";
  if (year >= 2025 && /^(mega|inferno)\b/.test(key)) return "me";
  const from: [number, string][] = [[2026, "me"], [2023, "sv"], [2020, "swsh"], [2017, "sm"], [2014, "xy"], [2011, "bw"], [2007, "dp"], [2003, "ex"], [0, "wotc"]];
  return from.find(([y]) => year >= y)![1];
}
