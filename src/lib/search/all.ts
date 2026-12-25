// Everything at once, for the server and for the page that must work without signal. Import it for its effect.
import { EN, FR, DE, ES, IT } from "@/lib/search/data/species";
import { JA, KO, ZH_HANS, ZH_HANT } from "@/lib/search/data/species-asian";
import { KNOWN, OTHER } from "@/lib/search/data/real-words";
import { wordFilter } from "./filter";
import { addAsian, addSpecies, addTypes, addWords } from "./names";
import { typesOf } from "./data/pokemon-types";

addTypes(typesOf);
addSpecies(EN, [FR, DE, ES, IT]);
addAsian(EN, [JA, KO, ZH_HANT, ZH_HANS]);
addWords(wordFilter(KNOWN), wordFilter(OTHER));
