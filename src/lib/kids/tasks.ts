// What there is to spot. A task is only as good as what the data says of a card, so nothing here is about what a picture shows: names, kinds of
// Pokemon, sets, years, numbers, slabs, and colors where a card or the Pokedex names one.
//
// THE FACTS. A child believes them, and so does the grown-up. Each has to be true whatever card was found. Names, kinds and what grows into
// what come from PokeAPI's tables; the other lines are common knowledge that was read over but not looked up one by one. When in doubt, leave it out.
//
// THE WORDS. A parent with little English reads them out to a child of 7: short sentences, words of every day, and nothing only collectors say ("slab",
// "graded") unless the same line says what it is. tasks.test.ts keeps a list of words that were too hard.
import { norm } from "@/lib/pricing/cardtext";
import type { Level } from "./types";
import { speciesIn, speciesOf } from "./species";

export interface HuntItem { id: number; name: string; category: string; set_name: string; card_number: string; year: number | null; variant: string; grader: string; grade: string }
interface Seen {
  c: HuntItem;
  /** "pokemon", "hockey", "one piece". */
  game: string; sport: boolean;
  /** 0 when it shows none. */
  species: number; type: string; animal: string; from: number;
  /** An ordinary-looking one: not in other colors, not from another region. */
  plain: boolean;
  grade: number | null;
  /** 18 of "18/102". Null when the number is not of that kind. */
  no: number | null; of: number | null;
  words: string; variant: string;
}
export type Group = "see" | "color" | "letter" | "slab" | "number" | "old" | "words" | "other";
interface Task {
  key: string; group: Group; levels: readonly Level[];
  say: string | ((level: Level) => string);
  what: string; fact: string;
  sign?: string;
  check?: { ask: string; min: number; max: number };
  /** How much fun it is, 1 to 3. The dull ones are for when there is nothing else. */
  fun: number;
  /** With more of the table than this it is no hunt. */
  most?: number;
  fits: (s: Seen) => boolean;
}
/** A task a table has answers for. */
export interface Offer { task: Omit<Task, "fits">; /** How many cards, or pairs, fit. */ n: number; /** Of all cards on the table. */ share: number; answers: { id: number; name: string }[] }

const SPORTS: Record<string, string> = { basketball: "basketball", nba: "basketball", wnba: "basketball", baseball: "baseball", mlb: "baseball", football: "football", nfl: "football", hockey: "hockey", nhl: "hockey", soccer: "soccer", racing: "racing", "formula 1": "racing" };
const SECRET_SHADES = /\b(shiny|shining|gold|radiant|delta|secret|rainbow|hyper|crystal|tera|black|alolan|galarian|hisuian|paldean|ditto)\b/;

const seenBefore = new WeakMap<HuntItem, Seen>();
export function look(c: HuntItem): Seen {
  let s = seenBefore.get(c);
  if (s) return s;
  const cat = norm(c.category), game = /pokemon|pkmn/.test(cat) ? "pokemon" : SPORTS[cat] ?? cat.replace(/^yugioh$/, "yu gi oh");
  const id = game === "pokemon" ? speciesIn(c.name) : 0, sp = id ? speciesOf(id) : null;
  const words = norm(c.name), variant = norm(c.variant), n = /^#?0*(\d{1,3})(?:\s*\/\s*0*(\d{1,3}))?$/.exec(c.card_number.trim());
  const plain = !SECRET_SHADES.test(`${words} ${variant} ${norm(c.set_name)}`);
  s = {
    c, game, sport: Object.values(SPORTS).includes(game), species: id, type: sp?.type ?? ".", animal: sp?.animal ?? ".", from: sp?.from ?? 0, plain,
    grade: c.grader && /^\d+(\.\d)?$/.test(c.grade) ? Number(c.grade) : null, no: n && Number(n[1]) > 0 ? Number(n[1]) : null, of: n?.[2] ? Number(n[2]) : null, words, variant,
  };
  seenBefore.set(c, s);
  return s;
}

const named = (...names: string[]) => { const re = new RegExp(`\\b(${names.join("|")})\\b`); return (s: Seen) => re.test(s.words); };
const pokemon = (f: (s: Seen) => boolean) => (s: Seen) => s.species > 0 && f(s);
const is = (...names: string[]) => { const ids = new Set(names.map(speciesIn)); return (s: Seen) => ids.has(s.species); };
const ALL = [1, 2, 3] as const, EASY = [1, 2] as const, OLDER = [2, 3] as const;

/** The ones whose color nobody argues about. The Pokedex calls Charizard red and Aerodactyl purple; a child would not. */
const COLORS: [name: string, sign: string, fact: string, who: string][] = [
  ["yellow", "#ffd21f", "Pikachu is yellow too. It keeps electricity in its cheeks.", "Pikachu Pichu Psyduck Meowth Sandshrew Abra Kadabra Alakazam Drowzee Hypno Electabuzz Jolteon Zapdos Ampharos Girafarig Jirachi Combee Joltik Galvantula Morpeko Zeraora Yamper Boltund"],
  ["pink", "#ff8fbd", "Jigglypuff is pink too. When it sings, everybody who listens gets sleepy.", "Clefairy Clefable Jigglypuff Wigglytuff Slowpoke Slowbro Slowking Lickitung Chansey Blissey Happiny Mew Porygon Igglybuff Cleffa Snubbull Corsola Miltank Skitty Luvdisc Audino Munna Musharna Sylveon Spritzee Bewear Stufful Hatenna Hatterene Tinkatink Tinkatuff Tinkaton Diancie"],
  ["purple", "#8a5cc2", "Gengar is purple too. In the games it likes to hide in shadows.", "Gengar Haunter Gastly Ekans Arbok Nidorino Nidoking Golbat Crobat Koffing Weezing Grimer Muk Rattata Venonat Venomoth Shellder Cloyster Starmie Espeon Misdreavus Mismagius Aipom Ambipom Gligar Drifloon Drifblim Stunky Skuntank Purrloin Liepard Genesect Toxel Toxtricity"],
  ["blue", "#3f8fe0", "Squirtle is blue too. It can hide in its shell, like a turtle.", "Squirtle Wartortle Blastoise Nidorina Nidoqueen Poliwag Poliwhirl Poliwrath Golduck Vaporeon Lapras Gyarados Articuno Totodile Croconaw Feraligatr Marill Azumarill Wobbuffet Suicune Mudkip Swampert Latios Kyogre Wailmer Wailord Metagross Salamence Riolu Lucario Piplup Prinplup Empoleon Glaceon Dialga Manaphy Froakie Frogadier Greninja Sobble Drizzile Inteleon Quaxly Quaxwell Quaquaval Horsea Seadra Kingdra"],
  ["green", "#3fa657", "Bulbasaur is green too. The seed on its back grows together with it.", "Bulbasaur Ivysaur Venusaur Caterpie Metapod Scyther Bayleef Meganium Celebi Larvitar Tyranitar Treecko Grovyle Sceptile Rayquaza Shaymin Turtwig Grotle Torterra Snivy Servine Serperior Chespin Chesnaught Zygarde Flygon Breloom Virizion Axew Politoed Kecleon Natu Xatu Victreebel Sprigatito Floragato Meowscarada Roserade"],
  ["red", "#e0402f", "Magikarp is red too. It is a weak little fish, but it grows into the huge Gyarados.", "Magikarp Krabby Kingler Magmar Magmortar Scizor Slugma Ledyba Ledian Octillery Groudon Latias Corphish Crawdaunt Darumaka Darmanitan Yveltal Talonflame Simisear Volcanion Fuecoco Crocalor Skeledirge Koraidon Armarouge Paras Parasect"],
];
/** Dragons in the games that look like something else: an apple, a palm tree, a tower. */
const HARDLY_DRAGONS = "Applin Flapple Appletun Dipplin Hydrapple Exeggutor Duraludon Archaludon Tatsugiri Dracozolt Dracovish Naganadel Regidrago";
/** Charizard and Gyarados: no dragons in the games, and dragons to everybody who looks. */
const DRAGONISH = new Set([6, 130]);
const ANIMALS: [letter: string, word: string, fact: string][] = [
  ["m", "mouse", "In the games, Pikachu is called the Mouse Pokémon."],
  ["c", "cat", "Meowth is a cat that loves coins and everything that shines."],
  ["o", "dog", "In the games, Growlithe and Rockruff are both called the Puppy Pokémon."],
  ["f", "fish", "Magikarp is a weak little fish, but it grows into the huge Gyarados."],
  ["v", "bird", "Articuno, Zapdos and Moltres are birds. Their names end in uno, dos and tres. In Spanish, that is one, two, three."],
];
const GAMES: [game: string, find: string, what: string, fact: string][] = [
  ["basketball", "a basketball player", "a basketball player", "The first basketball hoops were baskets for peaches."],
  ["baseball", "a baseball player", "a baseball player", "The balls for the biggest games are sewn by hand, with red thread."],
  ["football", "a football player", "a football player", "People call the ball a pigskin. But the balls for the big games are made from the skin of cows."],
  ["hockey", "a hockey player", "a hockey player", "The black disc is called a puck. Before a big game it is frozen. Then it slides well and does not jump."],
  ["soccer", "a soccer player", "a soccer player", "The World Cup in soccer is every four years."],
  ["racing", "a race car driver", "a race car driver", "In a Formula 1 race, a team changes all four tires in about three seconds."],
];
const DISNEY = ["mickey mouse", "minnie mouse", "donald duck", "goofy", "pluto", "elsa", "anna", "olaf", "stitch", "simba", "ariel", "moana", "maui", "rapunzel", "belle", "cinderella", "aladdin", "genie", "mulan", "peter pan", "tinker bell", "winnie the pooh"];
const LETTERS = "ABCDEFGHJKLMNOPRSTVWZ";
const starts = (letter: string) => (s: Seen) => {
  const l = letter.toLowerCase();
  return s.sport ? s.words.split(" ").slice(0, 2).some((w) => w[0] === l) : (s.species > 0 || s.game === "one piece" || s.game === "lorcana") && s.words[0] === l;
};
const NAME_FACT = "Do you know the name, the set and the number? Then a collector knows which card you mean.";
const GRADE_ASK = "What number is on the label?";

/** Everything with one fixed meaning. The few that need the whole table are in offersOf. */
export const TASKS: readonly Task[] = [
  ...COLORS.map(([name, sign, fact, who]): Task => ({ key: `color-${name}`, group: "color", levels: [1], say: `Find a ${name} Pokémon!`, what: `a ${name} Pokémon`, sign, fact, fun: 3, fits: ((f) => (s: Seen) => s.plain && f(s))(is(...who.split(" "))) })),
  ...ANIMALS.map(([l, word, fact]): Task => ({ key: word, group: "see", levels: EASY, say: (n) => (n === 1 ? `Find a ${word} Pokémon!` : `Find a Pokémon that is a ${word}.`), what: `a ${word} Pokémon`, fact, fun: 3, fits: pokemon((s) => s.animal === l) })),
  { key: "dragon", group: "see", levels: ALL, say: (n) => (n === 1 ? "Find a dragon!" : "Find a Pokémon that looks like a dragon."), what: "a dragon", fact: "Charizard looks like a dragon. But in the games it is usually a Fire and Flying Pokémon.", fun: 3, fits: ((not) => pokemon((s) => (s.type === "d" && !not(s)) || DRAGONISH.has(s.species)))(is(...HARDLY_DRAGONS.split(" "))) },
  { key: "ghost", group: "see", levels: EASY, say: (n) => (n === 1 ? "Find a ghost!" : "Find a ghost Pokémon."), what: "a ghost", fact: "Gastly grows into Haunter, and Haunter grows into Gengar. All three are ghosts.", fun: 3, fits: pokemon((s) => s.type === "g") },
  { key: "bug", group: "see", levels: EASY, say: (n) => (n === 1 ? "Find a bug!" : "Find a bug Pokémon."), what: "a bug", fact: "Caterpie turns into Metapod, and Metapod turns into Butterfree. A real caterpillar turns into a butterfly too.", fun: 2, fits: pokemon((s) => s.type === "b") },
  { key: "pikachu", group: "see", levels: [1], say: "Find Pikachu!", what: "Pikachu", fact: "Pikachu keeps electricity in its cheeks.", fun: 3, fits: is("Pikachu") },
  { key: "charizard", group: "see", levels: [1], say: "Find Charizard, the big one with the wings!", what: "Charizard", fact: "Charizard starts out as little Charmander.", fun: 3, fits: is("Charizard") },
  { key: "snorlax", group: "see", levels: EASY, say: "Find Snorlax, the big one that sleeps all day.", what: "Snorlax", fact: "In the games, Snorlax is called the Sleeping Pokémon.", fun: 3, fits: is("Snorlax") },
  { key: "eevee", group: "see", levels: ALL, say: (n) => (n === 1 ? "Find Eevee, or one of its family!" : "Find Eevee, or one that Eevee can turn into."), what: "one of the Eevee family", fact: "Eevee can turn into eight different Pokémon, and all their names end in -eon.", fun: 3, fits: pokemon((s) => s.species === 133 || s.from === 133) },
  { key: "mew", group: "see", levels: OLDER, say: "Find Mew or Mewtwo.", what: "Mew or Mewtwo", fact: "In the story, scientists made Mewtwo from Mew.", fun: 2, fits: is("Mew", "Mewtwo") },
  { key: "mega", group: "words", levels: OLDER, say: "Find a Mega Pokémon. Its name on the card starts with Mega or M.", what: "a Mega Pokémon", fact: "In the games, a Mega Pokémon changes back when the fight is over.", fun: 2, fits: pokemon((s) => /^(mega|m) /.test(s.words)) },
  { key: "owner", group: "words", levels: OLDER, say: "Find a Pokémon that belongs to somebody, like Misty’s Psyduck. The name says who.", what: "somebody’s Pokémon", fact: "The first name is a person, like Misty or Brock, or a team, like Team Rocket.", fun: 3, fits: pokemon((s) => /^[^,(]*[a-z]['’]s /i.test(s.c.name)) },
  { key: "japanese", group: "words", levels: OLDER, say: "Find a card in Japanese.", what: "a card in Japanese", fact: "Pokémon cards came out in Japan first, in 1996.", fun: 3, most: 0.6, fits: (s) => (s.game === "pokemon" || s.game === "one piece") && /^japanese\b/.test(s.variant) },
  { key: "first", group: "words", levels: OLDER, say: "Find a card with the little stamp that says Edition 1.", what: "a first edition stamp", fact: "The stamp means: this card is from the first time these cards were printed. Later cards do not have it.", fun: 3, most: 0.6, fits: (s) => s.game === "pokemon" && /\b1st edition\b/.test(s.variant) },
  { key: "holo", group: "other", levels: [1], say: "Find a card that sparkles when you move your head!", what: "a card that sparkles", sign: "✦", fact: "Collectors call these cards holos. The shiny part is called foil.", fun: 3, most: 0.7, fits: (s) => /\b(holo|foil)\b/.test(s.variant) },
  { key: "luffy", group: "see", levels: EASY, say: "Find the pirate with the straw hat.", what: "the pirate with the straw hat", fact: "His name is Luffy. Another pirate, Shanks, gave him the hat.", fun: 3, fits: (s) => s.game === "one piece" && /\bluffy\b/.test(s.words) },
  { key: "chopper", group: "see", levels: ALL, say: "Find the reindeer who is a pirate.", what: "a reindeer pirate", fact: "His name is Chopper, and he is the doctor on his ship.", fun: 3, fits: (s) => s.game === "one piece" && /\bchopper\b/.test(s.words) },
  { key: "disney", group: "see", levels: EASY, say: "Find somebody you know from a Disney film!", what: "somebody from a Disney film", fact: "Mickey Mouse has been in films since 1928.", fun: 3, fits: (() => { const f = named(...DISNEY); return (s: Seen) => s.game === "lorcana" && f(s); })() },
  { key: "stitch", group: "see", levels: EASY, say: "Find Stitch, the little blue one from space!", what: "Stitch", fact: "Before he got his name, Stitch was called Experiment 626.", fun: 3, fits: (() => { const f = named("stitch"); return (s: Seen) => s.game === "lorcana" && f(s); })() },
  { key: "hero", group: "see", levels: EASY, say: "Find a superhero.", what: "a superhero", fact: "The first comic with Spider-Man came out in 1962.", fun: 3, most: 0.9, fits: (() => { const f = named("spider man", "wolverine", "hulk", "iron man", "captain america", "thor", "storm", "cyclops", "ghost rider", "silver surfer", "daredevil", "black panther"); return (s: Seen) => s.game === "marvel" && f(s); })() },
  { key: "vader", group: "see", levels: EASY, say: "Find the one in the black mask: Darth Vader.", what: "Darth Vader", fact: "The first Star Wars film came out in 1977, and he was in it.", fun: 3, fits: (() => { const f = named("darth vader"); return (s: Seen) => /^star wars/.test(s.game) && f(s); })() },
  { key: "dragonword", group: "words", levels: OLDER, say: "Find a card with the word Dragon in its name. Not a Pokémon this time.", what: "a dragon that is no Pokémon", fact: "Magic cards came out in 1993, three years before the first Pokémon cards.", fun: 2, fits: (s) => (s.game === "magic" || s.game === "yu gi oh") && /\bdragons?\b/.test(s.words) },
  ...GAMES.map(([game, find, what, fact]): Task => ({ key: game, group: "see", levels: EASY, say: (n) => `Find ${find}${n === 1 ? "!" : "."}`, what, fact, fun: 2, most: 0.35, fits: (s) => s.game === game })),
  { key: "flag", group: "color", levels: EASY, say: (n) => (n === 1 ? "Find a card that is red, white and blue!" : "Find a card with a red, white and blue frame."), what: "a red, white and blue card", sign: "flag", fact: "The same card often comes in other colors too. Collectors call these cards parallels.", fun: 3, fits: (s) => s.sport && /\bred white and blue\b/.test(s.variant) },
  { key: "greenframe", group: "color", levels: [1], say: "Find a player on a green card!", what: "a green card", sign: "#3fa657", fact: "The same card often comes in other colors too. Collectors call these cards parallels.", fun: 2, fits: (s) => s.sport && /^green\b/.test(s.variant) },
  { key: "lions", group: "see", levels: [2], say: "Find a player from a team with the name of an animal, like the Lions.", what: "a player of the Detroit Lions", fact: "Lions, Bears, Eagles, Dolphins: many football teams have the name of an animal.", fun: 2, fits: (s) => s.game === "football" && /\blions\b/.test(s.variant) },
  { key: "rookie", group: "words", levels: OLDER, say: "Find a card with the letters RC or the word Rookie on it.", what: "a rookie card", fact: "Rookie means somebody new. A rookie card is from the time when the player was new.", fun: 2, fits: (s) => s.sport && (s.c.year ?? 0) >= 2006 && /\brookie\b/.test(s.variant) },
  { key: "ten", group: "slab", levels: ALL, say: (n) => (n === 1 ? "Find a card in a hard plastic case with a 10 on it!" : "Find a hard plastic case with a 10 on its label."), what: "a card with a 10", sign: "10", fact: "The number says how new the card looks. 10 is the best. Collectors call such a case a slab.", fun: 3, fits: (s) => s.grade === 10 },
  { key: "low", group: "slab", levels: OLDER, say: "Find a hard plastic case with a 5 or a smaller number on its label.", what: "a card with a low number", fact: "A low number means that the card does not look new any more. Maybe a child played with it a lot.", check: { ask: GRADE_ASK, min: 1, max: 5 }, fun: 2, fits: (s) => s.grade !== null && s.grade <= 5 },
  { key: "small", group: "number", levels: OLDER, say: "Find a card with a number from 1 to 10. Look in a corner at the bottom. On 4/102, the number is 4.", what: "a card number from 1 to 10", fact: "Every card of a set has its own number. So people can put the cards in order.", check: { ask: "What is the number? On 4/102, it is 4.", min: 1, max: 10 }, fun: 2, fits: (s) => s.game === "pokemon" && !s.c.grader && s.no !== null && s.of !== null && s.no <= 10 },
  { key: "secret", group: "number", levels: OLDER, say: "Find a card with a secret number. The first number is bigger than the second, like 105/102. Look in a corner at the bottom.", what: "a secret card", fact: "The second number says how many cards the set has. A card with a bigger number is an extra card, a secret one.", fun: 3, most: 0.7, fits: (s) => s.game === "pokemon" && !s.c.grader && s.no !== null && s.of !== null && s.no > s.of },
  { key: "grownup", group: "old", levels: OLDER, say: "Find a card that is older than your grown-up. It is in a hard plastic case, and the label says the year. Ask: When were you born?", what: "a card older than a grown-up", fact: "The first baseball cards were made in the 1800s.", fun: 3, fits: (s) => s.sport && s.grade !== null && s.c.year !== null && s.c.year <= 1975 },
  { key: "before", group: "old", levels: OLDER, say: "Find a card that is older than Pokémon. It is in a hard plastic case, and its label says 1995 or an earlier year.", what: "a card older than Pokémon", fact: "The first Pokémon games came out in Japan in 1996.", check: { ask: "What year is on the label?", min: 1850, max: 1995 }, fun: 2, most: 0.7, fits: (s) => s.game !== "pokemon" && Boolean(s.c.grader) && s.c.year !== null && s.c.year <= 1995 },
  { key: "other", group: "slab", levels: [3], say: "Find a hard plastic case that does not say PSA on its label.", what: "a case that is not from PSA", fact: "PSA is a company that looks at cards and gives them a number. Beckett, CGC and SGC do that too.", fun: 1, most: 0.25, fits: (s) => ["BGS", "CGC", "SGC"].includes(s.c.grader.toUpperCase()) },
  ...LETTERS.split("").map((l, i): Task => ({ key: `letter-${l}`, group: "letter", levels: EASY, say: `Find a name that starts with ${/[AEFHLMNORS]/.test(l) ? "an" : "a"} ${l}!`, what: `a name with ${/[AEFHLMNORS]/.test(l) ? "an" : "a"} ${l}`, sign: l, fact: i % 2 ? "Some collectors put their cards in order by name, from A to Z." : NAME_FACT, fun: 1, most: 0.2, fits: starts(l) })),
  { key: "z", group: "letter", levels: [3], say: "Find a name with a Z somewhere in it.", what: "a name with a Z", sign: "Z", fact: NAME_FACT, fun: 1, most: 0.2, fits: (s) => (s.game === "pokemon" || s.sport) && s.words.includes("z") },
];

const PAIR: Omit<Task, "fits"> = { key: "pair", group: "words", levels: OLDER, say: "Find a Pokémon and the one it grows into. Both are at this table.", what: "a small one and the one it grows into", fact: "Many cards say “Evolves from” and a name. That is the small one it was before.", fun: 3 };
const YEARS: Omit<Task, "fits"> = { key: "born", group: "old", levels: OLDER, say: "Find a card from the year you were born. One year earlier or later is fine too.", what: "a card as old as you", fact: "The year is in very small print, at the bottom or on the back. On a hard plastic case, it is on the label.", fun: 3 };
const AGAIN: Omit<Task, "fits"> = { key: "again", group: "see", levels: OLDER, say: "Find a Pokémon that you have already seen at another table today.", what: "the same Pokémon at two tables", fact: "Many different artists draw the same Pokémon. Their names are on the cards, in very small letters.", fun: 3 };

export const isProduct = (c: Pick<HuntItem, "name" | "set_name">) => /\b(box|pack|packs|bundle|tin|etb|sealed|bulk|lot|binder|case|deck|playmat|toploaders?|complete set|collection)\b/i.test(c.name);

/** What a table has to spot, for any level. `year`: this year, at the show. */
export function offersOf(cards: readonly HuntItem[], year: number): Offer[] {
  const seen = cards.filter((c) => !isProduct(c)).map(look), out: Offer[] = [], total = seen.length || 1;
  const offer = (task: Omit<Task, "fits">, answers: { id: number; name: string }[]) => { if (answers.length > 1) out.push({ task, n: answers.length, share: answers.length / total, answers }); };
  for (const t of TASKS) offer(t, seen.filter(t.fits).map((s) => ({ id: s.c.id, name: s.c.name })));

  const by = new Map<number, Seen>();
  for (const s of seen) if (s.species && !by.has(s.species)) by.set(s.species, s);
  offer(PAIR, [...by.values()].flatMap((s) => { const small = by.get(s.from); return small ? [{ id: s.c.id, name: `${speciesOf(s.from).name} and ${speciesOf(s.species).name}` }] : []; }));

  // Whoever plays: there has to be a card for every one of them. Level 2 is seven to nine, level 3 ten to thirteen.
  const years = new Map<number, Seen[]>();
  for (const s of seen) if (s.c.year && s.game !== "ufc") { const y = years.get(s.c.year); if (y) y.push(s); else years.set(s.c.year, [s]); }
  for (const [level, from, to] of [[2, year - 10, year - 7], [3, year - 14, year - 10]] as const) {
    const each = Array.from({ length: to - from + 1 }, (_, i) => years.get(from + i) ?? []);
    const n = Math.min(...each.map((e) => e.length));
    if (n > 1) out.push({ task: { ...YEARS, levels: [level] }, n, share: n / total, answers: each.map((e, i) => ({ id: e[0].c.id, name: `${from + i}: ${e[0].c.name}` })).reverse() });
  }
  return out;
}
/** Pokemon on this table by number, each with a card. */
export function pokemonOn(cards: readonly HuntItem[]): Map<number, HuntItem> {
  const out = new Map<number, HuntItem>();
  for (const c of cards) { const { species } = look(c); if (species && !isProduct(c) && !out.has(species)) out.set(species, c); }
  return out;
}
/** Pokemon that this table has and one before it had too. */
export function againOffer(here: ReadonlyMap<number, HuntItem>, before: readonly ReadonlyMap<number, HuntItem>[]): Offer | null {
  const answers = [...here].filter(([id]) => before.some((b) => b.has(id))).map(([id, c]) => ({ id: c.id, name: speciesOf(id).name }));
  return answers.length > 2 ? { task: AGAIN, n: answers.length, share: answers.length / (here.size || 1), answers } : null;
}
