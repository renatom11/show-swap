// The names of Pokemon that search has, for the shared screen. Fetched when somebody opens it with a Pokemon card, and never by a page.
import type { Names } from "@/lib/across/card";
import { EN, ES, FR } from "@/lib/search/data/species";
import { JA, KO, ZH_HANS, ZH_HANT } from "@/lib/search/data/species-asian";

let names: Names | null = null;
export const allNames = (): Names => (names ??= {
  en: EN.split("|"), es: ES.split("|"), fr: FR.split("|"), ja: JA.split("|"), ko: KO.split("|"), "zh-Hans": ZH_HANS.split("|"), "zh-Hant": ZH_HANT.split("|"),
});
