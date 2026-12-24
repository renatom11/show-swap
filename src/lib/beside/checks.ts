// What to look at with a raw card next to one in a slab. A small table by hand, and every line is a question about the two cards in front of
// somebody, not a fact about how a card has to look. README ("Next to one in a slab") names the lines that lean on knowledge about cards.
//
// NOT HERE, and not to be added: anything that can harm a card (tearing, bending, wetting, weighing in the open), anything that needs the slab
// opened, a light held against somebody's slab, and thickness or feel, which nobody can compare through plastic.
import { norm } from "@/lib/pricing/cardtext";
import { gameKey, isSport, placeOfSet } from "@/lib/boxes/sets";
import type { Card } from "@/lib/types";
import type { Tier } from "./match";

interface Check { look: string; ask: string; /** The last kind of match it still says something for. */ upTo: Tier }
const BACK: Check = { look: "The back", ask: "Turn both over. Are the colors the same, and is the edge equally wide?", upTo: 3 };
const PAPER: Check = { look: "The back", ask: "Turn both over. Is the bare paper the same white or grey, and the print equally strong?", upTo: 3 };
const LETTERS: Check = { look: "The lettering", ask: "Are the small letters the same shape, and as thin and sharp on both?", upTo: 3 };
const DOTS: Check = { look: "The print, if you have a loupe", ask: "Look at the same colour on both. Are the tiny dots alike?", upTo: 3 };
const CORNERS: Check = { look: "Corners and size", ask: "Are the corners rounded alike? Held level, are the two cards the same height?", upTo: 3 };
const SHINE: Check = { look: "The shine", ask: "Tilt both. Is it the same pattern, and does it cover the same parts?", upTo: 2 };
const PICTURE: Check = { look: "The picture", ask: "Is it cut off at the same places, with the same colors?", upTo: 1 };

const STAMP: Check = { look: "The print run", ask: "Is there a 1st Edition stamp near the picture on both, or on neither?", upTo: 3 };
const SHADOW: Check = { look: "The print run", ask: "A 1st Edition stamp, a shadow along the right side of the picture frame: do both have it, or neither?", upTo: 3 };
/** The first years' sets that came in one print run only. */
const ONE_RUN = /^pokemon:(base set 2|legendary collection|southern islands|expedition|aquapolis|skyridge|.*promos)$/;
const SMALL_PRINT: Check = { look: "The bottom line", ask: "Are the years and names in the small print the same on both?", upTo: 3 };
const GREEN_DOT: Check = { look: "The green dot on the back, with a loupe", ask: "Is the pattern of tiny dots in it the same on both?", upTo: 3 };
const FOIL_MARK: Check = { look: "The small foil mark at the bottom right", ask: "Is it the same shape on both, and does it shine the same way?", upTo: 3 };
const LOGO: Check = { look: "Logos and name plate", ask: "Are they in the same place, with the same edges and the same shine?", upTo: 2 };

/** Three to five, the most telling first. */
export function checksFor(card: Pick<Card, "category" | "set_name" | "year" | "variant">, tier: Tier): { look: string; ask: string }[] {
  const game = gameKey(card.category), place = placeOfSet(card);
  const shiny = /\b(holo|foil|refractor|prizm|rainbow|gold|secret|art|chrome|shiny)\b/.test(norm(card.variant).replace(/\bnon (holo|foil)\b/g, "")) ? [SHINE] : [];
  const list =
    game === "pokemon" || place.key.startsWith("pokemon:") ? (place.era === "wotc" ? [BACK, ...(place.key === "pokemon:base set" ? [SHADOW] : ONE_RUN.test(place.key) ? [] : [STAMP]), ...shiny, SMALL_PRINT, LETTERS, PICTURE, CORNERS] : [BACK, ...shiny, LETTERS, PICTURE, CORNERS, DOTS])
    : /^(magic|mtg)\b/.test(game) ? [BACK, GREEN_DOT, ...shiny, LETTERS, PICTURE, CORNERS]
    : /^(yu ?gi ?oh|ygo)\b/.test(game) ? [FOIL_MARK, BACK, ...shiny, LETTERS, PICTURE, CORNERS]
    : isSport(card.category) ? [PAPER, ...shiny, LOGO, LETTERS, CORNERS, PICTURE, DOTS]
    : [BACK, ...shiny, LETTERS, PICTURE, CORNERS, DOTS];
  return list.filter((c) => tier <= c.upTo).slice(0, 5).map(({ look, ask }) => ({ look, ask }));
}
/** Something on it that no other card can say anything about. */
export const ownPart = (c: Pick<Card, "name" | "variant">): boolean => /\b(auto(graph(ed)?)?s?|signed|signature|patch|relic|jersey|memorabilia)\b/.test(norm(`${c.name} ${c.variant}`));
