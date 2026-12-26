// What people at a card show say, and what is printed on the card. THIS IS THE FILE TO ADD TO when a search comes up empty that
// should not have: one line per word, no code to touch. words.test.ts checks the form of every line.
//
// - On the left: what is typed, in small letters, without punctuation ("a rod", not "A-Rod").
// - On the right: the words that must all be on the card. Each is a whole word; a star lets a word go on ("auto*" is also "autograph").
// - " | " separates other ways to write the same card. The first one is the proper name, shown to organizers.
// - The typed word itself always counts too, so nothing found before is lost.
// - Only what is certain. A word that is also somebody else's name, or the start of an ordinary word, does more harm than good.
// - A nickname for ONE printing needs what makes it that printing: its number and its set.
//
// Pokemon names in other languages are not here: see scripts/search-words.ts.

export const NICKNAMES: Record<string, string> = {
  // One printing. Numbers checked at tcgdex.dev.
  moonbreon: "umbreon vmax 215 evolving skies | umbreon vmax evolving skies alt* art",
  "bubble mew": "mew ex 232 paldean fates",
  "van gogh pikachu": "pikachu grey felt hat | pikachu gray felt hat",
  "52 mantle": "1952 topps mantle",

  // Pokemon
  zard: "charizard", ttar: "tyranitar", dnite: "dragonite", blasty: "blastoise", hooh: "ho oh",
  lizardon: "charizard", kamex: "blastoise", fushigibana: "venusaur", eievui: "eevee",

  // Games
  yugioh: "yu gi oh", ygo: "yu gi oh", onepiece: "one piece", mtg: "magic", dbz: "dragon ball", lotr: "lord rings",
  goyf: "tarmogoyf", fow: "force will", jtms: "jace mind sculptor", stp: "swords plowshares",
  bewd: "blue eyes white dragon", rebd: "red eyes black dragon",

  // Players
  wemby: "wembanyama", sga: "shai gilgeous alexander", mj: "michael jordan", bron: "lebron", "greek freak": "giannis", "black mamba": "kobe bryant",
  kd: "kevin durant", kg: "kevin garnett", cp3: "chris paul", tmac: "tracy mcgrady", "t mac": "tracy mcgrady", dame: "damian lillard", spida: "donovan mitchell",
  "dr j": "julius erving", "penny hardaway": "anfernee hardaway",
  tb12: "tom brady", cmc: "christian mccaffrey", jsn: "jaxon smith njigba", arsb: "amon ra st brown", obj: "odell beckham",
  arod: "alex rodriguez", "a rod": "alex rodriguez", jrod: "julio rodriguez", "j rod": "julio rodriguez", vladdy: "vladimir guerrero", "big papi": "david ortiz", "big hurt": "frank thomas",
  "great one": "wayne gretzky", "the great one": "wayne gretzky", ovi: "ovechkin", "sid the kid": "sidney crosby", cr7: "cristiano ronaldo",

  // Trainers and pirates as Japanese collectors know them
  "ナンジャモ": "iono", "リーリエ": "lillie", "マリィ": "marnie", "エリカ": "erika", "カスミ": "misty", "タケシ": "brock", "サカキ": "giovanni", "セレナ": "serena", "シロナ": "cynthia", "アセロラ": "acerola",
  "ルフィ": "luffy", "ゾロ": "zoro", "ナミ": "nami", "シャンクス": "shanks", "エース": "ace",
};

/** More than one card on purpose, so there is no proper name. */
export const GROUPS: Record<string, string> = {
  eeveelution: "vaporeon | jolteon | flareon | espeon | umbreon | leafeon | glaceon | sylveon",
  eeveelutions: "vaporeon | jolteon | flareon | espeon | umbreon | leafeon | glaceon | sylveon",
  ltr: "tales middle earth | legendary treasures",
};

/** Two ways to write the same thing. They mean the same to everybody, so they are not turned into a "proper name" on screen. */
export const SHORTHAND: Record<string, string> = {
  rc: "rookie*", rcs: "rookie* | rc", rookie: "rc", rookies: "rookie | rc", rpa: "rookie patch auto* | rc patch auto*",
  autograph: "auto", autographed: "auto*", autographs: "auto*",
  "alt art": "alternate art", "alternate art": "alt art", aa: "alt* art", "full art": "fa", fa: "full art",
  sir: "special illustration", ir: "illustration rare", sar: "special art rare",
  "first edition": "1st ed*", "first ed": "1st ed*", "1st edition": "first ed* | 1st ed", "1st ed": "first ed*", rh: "reverse holo*", holofoil: "holo*",
  yg: "young guns", ygs: "young guns", ud: "upper deck", opc: "o pee chee", "o pee chee": "opc", opeechee: "o pee chee | opc", spa: "sp authentic", nt: "national treasures",
  dragons: "dragon*", ghosts: "ghost*", bugs: "bug*", fairies: "fairy*",
  junior: "jr", jr: "junior", senior: "sr", sr: "senior",
  prism: "prizm", beckett: "bgs",
  // In French
  japonais: "japanese", japonaise: "japanese", japonaises: "japanese", francais: "french", francaise: "french", francaises: "french", anglais: "english", anglaise: "english",
  "1ere edition": "1st edition | first edition", "1re edition": "1st edition | first edition", "premiere edition": "1st edition | first edition", "1e edition": "1st edition | first edition",
};

/** How a card is kept, a slab or none, and a sport by its league. "=" begins what only the site writes on a card (markers in src/lib/db/text.ts). The word itself still counts: "Mint" and "Raw" are in names of sets. */
export const KEPT_AS: Record<string, string> = {
  mint: "=m", "near mint": "=nm", excellent: "=ex", "very good": "=vg", good: "=gd", fair: "=fr", poor: "=pr", "lightly played": "=lp", "light play": "=lp", "moderately played": "=mp", "heavily played": "=hp", damaged: "=dmg",
  graded: "=g", slab: "=g", slabs: "=g", slabbed: "=g", raw: "=r", ungraded: "=r", unslabbed: "=r",
  "off center": "off ctr | oc | off centre | off centered", "off centre": "off ctr | oc | off center | off centered", "off centered": "off ctr | oc | off center | off centre", "off ctr": "off center* | off centre* | oc", offcenter: "off center* | off centre* | off ctr | oc", oc: "off center* | off centre* | off ctr",
};
/** Said for a kind of card, with the word that stands on one. Few vendors with a list of their own write it. */
export const LEAGUES: Record<string, string> = { nhl: "hockey", nba: "basketball", nfl: "football", mlb: "baseball" };

/**
 * Set abbreviations as printed on the card or used by TCGplayer. All checked against api.tcgdex.net and tcgcsv.com in December 2026,
 * except sv151, which is what people write for the set 151.
 */
export const SETS: Record<string, string> = {
  // Pokemon
  evs: "evolving skies", obf: "obsidian flames", paf: "paldean fates", twm: "twilight masquerade", ssp: "surging sparks", jtg: "journey together", sfa: "shrouded fable", tef: "temporal forces",
  svi: "scarlet violet base", crz: "crown zenith", brs: "brilliant stars", asr: "astral radiance", fst: "fusion strike", bst: "battle styles", shf: "shining fates", daa: "darkness ablaze", rcl: "rebel clash", cpa: "champions path",
  hif: "hidden fates", cec: "cosmic eclipse", unm: "unified minds", unb: "unbroken bonds", teu: "team up", drm: "dragon majesty", ces: "celestial storm", fli: "forbidden light", upr: "ultra prism", slg: "shining legends",
  sts: "steam siege", fco: "fates collide", bkp: "breakpoint", bkt: "breakthrough", aor: "ancient origins", phf: "phantom forces", ffi: "furious fists", flf: "flashfire",
  wht: "white flare", pfl: "phantasmal flames", sv151: "scarlet violet 151 | sv 151",
  // Pokemon in Japanese
  sv2a: "pokemon card 151", s6a: "eevee heroes", s8b: "vmax climax", s12a: "vstar universe", s4a: "shiny star v", sv4a: "shiny treasure ex", sv8a: "terastal fest*", sv5a: "crimson haze", sm12a: "tag all stars",
  // One Piece
  op01: "romance dawn", op02: "paramount war", op03: "pillars strength", op04: "kingdoms intrigue", op05: "awakening new era", op06: "wings captain", op07: "500 years future", op08: "two legends", op09: "emperors new world",
  // Yu-Gi-Oh!
  lob: "legend blue eyes", mrd: "metal raiders", psv: "pharaohs servant", lon: "labyrinth nightmare", lod: "legacy darkness", ioc: "invasion chaos", sdy: "starter deck yugi", sdk: "starter deck kaiba",
  // Magic
  mh2: "modern horizons 2", mh3: "modern horizons 3", "2xm": "double masters", "2x2": "double masters 2022", mmq: "mercadian masques",
};

/**
 * More of them, which are also the start of ordinary words or a word themselves ("pre", "lot", "sit"). They only count right next to a
 * card number: "pre 161", "186 lor". MEW, for the set 151, is left out on purpose: "mew 205" is about Mew.
 */
export const SETS_WITH_NUMBER: Record<string, string> = {
  pre: "prismatic evolutions", par: "paradox rift", pal: "paldea evolved", scr: "stellar crown", dri: "destined rivals", blk: "black bolt", meg: "mega evolution", por: "perfect order", asc: "ascended heroes",
  sit: "silver tempest", lor: "lost origin", cel: "celebrations", cre: "chilling reign", viv: "vivid voltage", ssh: "sword shield base", pgo: "pokemon go",
  lot: "lost thunder", bus: "burning shadows", gri: "guardians rising", cin: "crimson invasion", sum: "sun moon base | sm base", evo: "evolutions", ros: "roaring skies", gen: "generations", prc: "primal clash",
};

/** Written with and without dots: "CJ Stroud" is "C.J. Stroud". */
export const INITIALS = "aj bj cc cj dj dk jj jk jt kj lj oj pj pk rj tj";

/** Brands that come after a year: "86 fleer" is 1986 Fleer, "03 topps chrome" is 2003. */
export const BRANDS = "bowman donruss fleer finest goudey hoops leaf panini parkhurst prizm score select skybox sp stadium star topps ud upper";

/** Sports as a notebook has them. Only in a line with one of those makers: "65 Topps FB". On its own "BB-8" is a droid. */
export const SPORTS_SAID: Record<string, string> = {
  fb: "football", ftbl: "football", bsb: "baseball", bk: "basketball", bkb: "basketball", bball: "basketball", hky: "hockey", bb: "baseball | basketball",
};

/** In front of a Pokemon's Japanese name, without a space. */
export const JAPANESE_FORMS: Record<string, string> = {
  "メガ": "mega", "わるい": "dark", "ひかる": "shining", "かがやく": "radiant", "ロケット団の": "rockets", "アローラ": "alolan", "ガラル": "galarian", "ヒスイ": "hisuian",
};

/**
 * Names so often written this way that the wrong word is in a list of real names, or taken for one (./filter.ts). Always with the line that
 * says what is shown instead.
 */
export const MISSPELLED: Record<string, string> = {
  "micheal jordan": "michael jordan", "mickey mantel": "mickey mantle", "conner mcdavid": "connor mcdavid", "christiano ronaldo": "cristiano ronaldo", "sydney crosby": "sidney crosby", "koby bryant": "kobe bryant",
  gyrados: "gyarados", garados: "gyarados", umberon: "umbreon", umbrion: "umbreon", tyrannitar: "tyranitar", tyrantiar: "tyranitar", dragonight: "dragonite", rayquayza: "rayquaza", raquaza: "rayquaza",
  wembenyama: "wembanyama", wembanyana: "wembanyama", halland: "haaland", "mike troutt": "mike trout", "paul skeens": "paul skenes", exodea: "exodia",
};
