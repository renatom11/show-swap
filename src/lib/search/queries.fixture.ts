// What people type at a card show, with the right answer: a hall of cards, and queries with the cards that should come up, all of them and
// no others. Written before the rules in ./words.ts and ./correct.ts, so do not bend an answer to fit a rule. queries.test.ts counts.
import type { SearchableCard } from "@/lib/db/text";

const card = (category: string, name: string, set_name: string, card_number = "", variant = "", grader = "", grade = "", year: number | null = null): SearchableCard => ({
  category, name, set_name, card_number, variant, grader, grade, year, condition: grader ? "" : "Near Mint", cert_number: "",
});
const P = "Pokemon", B = "Basketball", F = "Football", M = "Baseball", H = "Hockey", S = "Soccer", MTG = "Magic", YGO = "Yu-Gi-Oh!", OP = "One Piece", L = "Lorcana";

export const HALL: Record<string, SearchableCard> = {
  zardBase: card(P, "Charizard", "Base Set", "4/102", "Holo", "PSA", "9", 1999),
  zard151: card(P, "Charizard ex", "Scarlet & Violet 151", "199/165", "Special Illustration Rare", "PSA", "10", 2023),
  zardObf: card(P, "Charizard ex", "Obsidian Flames", "223/197", "Special Illustration Rare", "", "", 2023),
  charmander: card(P, "Charmander", "Base Set", "46/102", "Shadowless", "", "", 1999),
  moonbreon: card(P, "Umbreon VMAX", "Evolving Skies", "215/203", "Alternate Art", "PSA", "10", 2021),
  umbVmax: card(P, "Umbreon VMAX", "Evolving Skies", "095/203", "", "", "", 2021),
  umbPre: card(P, "Umbreon ex", "Prismatic Evolutions", "161/131", "Special Illustration Rare", "", "", 2025),
  umbNeo: card(P, "Umbreon", "Neo Discovery", "13/75", "Holo", "BGS", "8.5", 2001),
  bubbleMew: card(P, "Mew ex", "Paldean Fates", "232/091", "Special Illustration Rare", "", "", 2024),
  mew151: card(P, "Mew ex", "Scarlet & Violet 151", "151/165", "Double Rare", "", "", 2023),
  mewtwo: card(P, "Mewtwo", "Base Set", "10/102", "Holo", "", "", 1999),
  rocketMewtwo: card(P, "Team Rocket's Mewtwo ex", "Destined Rivals", "231/182", "Special Illustration Rare", "", "", 2025),
  pikaHat: card(P, "Pikachu with Grey Felt Hat", "SVP Black Star Promos", "085", "Promo", "PSA", "9", 2023),
  pikaBase: card(P, "Pikachu", "Base Set", "58/102", "Yellow Cheeks", "", "", 1999),
  giratina: card(P, "Giratina V", "Lost Origin", "186/196", "Alternate Art", "PSA", "10", 2022),
  lugiaNeo: card(P, "Lugia", "Neo Genesis", "9/111", "Holo", "PSA", "8", 2000),
  lugiaV: card(P, "Lugia V", "Silver Tempest", "186/195", "Alternate Art", "", "", 2022),
  gengarV: card(P, "Gengar VMAX", "Fusion Strike", "271/264", "Alternate Art", "", "", 2021),
  gengarFossil: card(P, "Gengar", "Fossil", "5/62", "Holo", "", "", 1999),
  rayquaza: card(P, "Rayquaza VMAX", "Evolving Skies", "218/203", "Alternate Art", "", "", 2021),
  sylveon: card(P, "Sylveon ex", "Prismatic Evolutions", "156/131", "Special Illustration Rare", "", "", 2025),
  blastoise: card(P, "Blastoise", "Base Set", "2/102", "Shadowless Holo", "CGC", "7", 1999),
  venusaur: card(P, "Venusaur", "Base Set 2", "18/130", "Holo", "", "", 2000),
  eevee: card(P, "Eevee", "Jungle", "51/64", "1st Edition", "", "", 1999),
  gyarados: card(P, "Gyarados", "Base Set", "6/102", "Holo", "", "", 1999),
  dragonite: card(P, "Dragonite", "Fossil", "4/62", "Holo", "", "", 1999),
  snorlax: card(P, "Snorlax", "Jungle", "11/64", "Holo", "PSA", "9", 1999),
  tyranitar: card(P, "Tyranitar", "Neo Discovery", "12/75", "Holo", "", "", 2001),
  hooh: card(P, "Ho-Oh", "Neo Revelation", "7/64", "Holo", "", "", 2001),
  farfetchd: card(P, "Farfetch'd", "Base Set", "27/102", "", "", "", 1999),
  jigglypuff: card(P, "Jigglypuff", "Jungle", "54/64", "", "", "", 1999),
  psyduck: card(P, "Psyduck", "Fossil", "53/62", "", "", "", 1999),
  greninja: card(P, "Greninja ex", "Twilight Masquerade", "214/167", "Special Illustration Rare", "", "", 2024),
  machamp: card(P, "Machamp", "Base Set", "8/102", "1st Edition Holo", "", "", 1999),
  jolteon: card(P, "Jolteon", "Jungle", "4/64", "Holo", "", "", 1999),
  iono: card(P, "Iono", "Paldea Evolved", "269/193", "Special Illustration Rare", "", "", 2023),
  lillie: card(P, "Lillie", "Ultra Prism", "151/156", "Full Art", "", "", 2018),

  mjFleer: card(B, "Michael Jordan", "1986 Fleer", "57", "Rookie", "PSA", "8", 1986),
  mjUd: card(B, "Michael Jordan", "1998 Upper Deck", "23", "", "", "", 1998),
  lebronRookie: card(B, "LeBron James", "2003 Topps Chrome", "111", "Rookie", "BGS", "9.5", 2003),
  lebronRc: card(B, "LeBron James", "2003 Upper Deck", "301", "RC", "", "", 2003),
  lebronSilver: card(B, "LeBron James", "2012 Panini Prizm", "1", "Silver", "", "", 2012),
  kobe: card(B, "Kobe Bryant", "1996 Topps Chrome", "138", "RC Refractor", "PSA", "9", 1996),
  curry: card(B, "Stephen Curry", "2009 Topps", "321", "Rookie", "", "", 2009),
  luka: card(B, "Luka Dončić", "2018 Panini Prizm", "280", "Rookie Silver", "PSA", "10", 2018),
  wemby: card(B, "Victor Wembanyama", "2023 Panini Prizm", "136", "Rookie", "", "", 2023),
  giannis: card(B, "Giannis Antetokounmpo", "2013 Panini Prizm", "290", "Rookie", "", "", 2013),
  sga: card(B, "Shai Gilgeous-Alexander", "2018 Panini Prizm", "184", "Rookie", "", "", 2018),
  jokic: card(B, "Nikola Jokić", "2015 Panini Prizm", "335", "Rookie", "", "", 2015),
  flagg: card(B, "Cooper Flagg", "2025 Topps Chrome", "251", "Rookie Autograph", "", "", 2025),
  clark: card(B, "Caitlin Clark", "2024 Panini Prizm WNBA", "140", "Rookie", "", "", 2024),

  love: card(F, "Jordan Love", "2020 Panini Prizm", "304", "Rookie", "", "", 2020),
  brady: card(F, "Tom Brady", "2000 Bowman Chrome", "236", "Rookie", "PSA", "9", 2000),
  mahomes: card(F, "Patrick Mahomes II", "2017 Panini Prizm", "269", "Rookie", "PSA", "10", 2017),
  stroud: card(F, "C.J. Stroud", "2023 Panini Prizm", "339", "Rookie", "", "", 2023),
  mccarthy: card(F, "J.J. McCarthy", "2024 Donruss Optic", "202", "Rated Rookie", "", "", 2024),
  tj: card(F, "TJ Watt", "2017 Panini Prizm", "278", "Rookie", "", "", 2017),
  burrow: card(F, "Joe Burrow", "2020 Panini Prizm", "307", "Rookie", "", "", 2020),
  lamb: card(F, "CeeDee Lamb", "2020 Panini National Treasures", "158", "Rookie Patch Autograph", "", "", 2020),

  mantle: card(M, "Mickey Mantle", "1952 Topps", "311", "", "SGC", "2", 1952),
  griffey: card(M, "Ken Griffey Jr.", "1989 Upper Deck", "1", "Rookie", "PSA", "9", 1989),
  trout: card(M, "Mike Trout", "2011 Topps Update", "US175", "Rookie", "PSA", "10", 2011),
  ohtani: card(M, "Shohei Ohtani", "2018 Topps Update", "US1", "Rookie", "", "", 2018),
  jeter: card(M, "Derek Jeter", "1993 SP", "279", "Foil", "", "", 1993),
  acuna: card(M, "Ronald Acuña Jr.", "2018 Topps Update", "US250", "Rookie", "", "", 2018),
  arod: card(M, "Alex Rodriguez", "1994 SP", "15", "Rookie", "", "", 1994),
  skenes: card(M, "Paul Skenes", "2023 Bowman Draft Chrome", "BDC-3", "Autograph", "", "", 2023),

  gretzky: card(H, "Wayne Gretzky", "1979 O-Pee-Chee", "18", "Rookie", "PSA", "6", 1979),
  mcdavid: card(H, "Connor McDavid", "2015 Upper Deck", "201", "Young Guns", "", "", 2015),
  crosby: card(H, "Sidney Crosby", "2005 Upper Deck", "201", "Young Guns", "", "", 2005),

  messi: card(S, "Lionel Messi", "2004 Panini Megacracks", "71", "Rookie", "", "", 2004),
  ronaldo: card(S, "Cristiano Ronaldo", "2002 Panini Sports Mega Craques", "137", "Rookie", "", "", 2002),
  mbappe: card(S, "Kylian Mbappé", "2018 Panini Prizm World Cup", "80", "Silver", "", "", 2018),
  haaland: card(S, "Erling Haaland", "2019 Topps Chrome", "74", "Rookie", "", "", 2019),

  seth: card("Wrestling", "Seth Rollins", "2022 Panini Prizm WWE", "120", "Silver", "", "", 2022),

  lotus: card(MTG, "Black Lotus", "Unlimited Edition", "", "", "CGC", "4", 1993),
  fow: card(MTG, "Force of Will", "Alliances", "", "", "", "", 1996),
  goyf: card(MTG, "Tarmogoyf", "Modern Horizons 2", "417", "Borderless", "", "", 2021),
  sheoldred: card(MTG, "Sheoldred, the Apocalypse", "Dominaria United", "107", "Foil", "", "", 2022),
  ring: card(MTG, "The One Ring", "The Lord of the Rings: Tales of Middle-earth", "246", "", "", "", 2023),
  bewd: card(YGO, "Blue-Eyes White Dragon", "Legend of Blue Eyes White Dragon", "LOB-001", "1st Edition Ultra Rare", "", "", 2002),
  redEyes: card(YGO, "Red-Eyes Black Dragon", "Legend of Blue Eyes White Dragon", "LOB-070", "Ultra Rare", "", "", 2002),
  darkMagician: card(YGO, "Dark Magician", "Starter Deck: Yugi", "SDY-006", "Ultra Rare", "", "", 2002),
  exodia: card(YGO, "Exodia the Forbidden One", "Legend of Blue Eyes White Dragon", "LOB-124", "Ultra Rare", "", "", 2002),
  luffy: card(OP, "Monkey.D.Luffy", "Awakening of the New Era", "OP05-119", "Secret Rare", "", "", 2023),
  zoro: card(OP, "Roronoa Zoro", "Romance Dawn", "OP01-025", "Super Rare Alternate Art", "", "", 2022),
  shanks: card(OP, "Shanks", "Romance Dawn", "OP01-120", "Secret Rare", "", "", 2022),
  elsa: card(L, "Elsa - Spirit of Winter", "The First Chapter", "42/204", "Enchanted", "", "", 2023),
};
export type Key = keyof typeof HALL & string;

const ALL_ZARD = "zardBase zard151 zardObf", MOON = "moonbreon", LEBRON = "lebronRookie lebronRc lebronSilver";

/** `[query, keys]`. "" is nothing: nobody here has it, and that is what should be said. */
export const QUERIES: Record<"slips" | "nicknames" | "sets" | "shorthand" | "languages" | "plain" | "leave", [string, string][]> = {
  // A slip of the thumb, or a name spelled by ear.
  slips: [
    ["charzard", ALL_ZARD], ["charizrd", ALL_ZARD], ["chraizard", ALL_ZARD], ["charazard", ALL_ZARD], ["charzard psa 9", "zardBase"], ["base set charizrad", "zardBase"],
    ["cahrizard ex", "zard151 zardObf"], ["umbron", "moonbreon umbVmax umbPre umbNeo"], ["umbreron vmax", "moonbreon umbVmax"], ["pickachu", "pikaHat pikaBase"], ["pikchu", "pikaHat pikaBase"],
    ["mewtow", "mewtwo rocketMewtwo"], ["mewto", "mewtwo rocketMewtwo"], ["mew two", "mewtwo rocketMewtwo"], ["giritina", "giratina"], ["gegnar", "gengarV gengarFossil"], ["genger vmax", "gengarV"],
    ["raquaza", "rayquaza"], ["blastiose", "blastoise"], ["venasaur", "venusaur"], ["gyrados", "gyarados"], ["dragonight", "dragonite"], ["snorlex", "snorlax"], ["tyrannitar", "tyranitar"],
    ["jigglypuf", "jigglypuff"], ["jigglipuff", "jigglypuff"], ["farfetched", "farfetchd"], ["evee", "eevee"], ["evie", "eevee"], ["grenninja", "greninja"], ["silveon", "sylveon"], ["psyduk", "psyduck"],
    ["evolving skys", "moonbreon umbVmax rayquaza"], ["evolvingskies", "moonbreon umbVmax rayquaza"], ["char izard", ALL_ZARD], ["prismatic evolutons", "umbPre sylveon"],
    ["lebrn", LEBRON], ["leborn james", LEBRON], ["labron james", LEBRON], ["lebronjames", LEBRON], ["koby bryant", "kobe"], ["kobe byrant", "kobe"], ["micheal jordan", "mjFleer mjUd"], ["micheal jordan fleer", "mjFleer"],
    ["wembenyama", "wemby"], ["wembanyma", "wemby"], ["gianis", "giannis"], ["giannis antetokoumpo", "giannis"], ["luka donkic", "luka"], ["nikola jockic", "jokic"], ["cooper flag", "flagg"], ["catlin clark", "clark"],
    ["mahommes", "mahomes"], ["patrick mahmoes", "mahomes"], ["tom bradey", "brady"], ["joe burow", "burrow"], ["ceedee lam", "lamb"], ["cj stoud", "stroud"],
    ["mickey mantel", "mantle"], ["ken griffy jr", "griffey"], ["shohei otani", "ohtani"], ["shohie ohtani", "ohtani"], ["derek jeeter", "jeter"], ["ronald acunia", "acuna"], ["paul skeens", "skenes"],
    ["wayne gretsky", "gretzky"], ["conner mcdavid", "mcdavid"], ["sydney crosby", "crosby"], ["mesi", "messi"], ["christiano ronaldo", "ronaldo"], ["mbape", "mbappe"], ["halland", "haaland"],
    ["black lotis", "lotus"], ["tarmagoyf", "goyf"], ["sheoldrid", "sheoldred"], ["blue eyes white dragn", "bewd"], ["blueeyes white dragon", "bewd"], ["dark magican", "darkMagician"], ["exodea", "exodia"],
    ["lufy", "luffy"], ["zorro", "zoro"], ["shanx", "shanks"], ["elsa enchantd", "elsa"],
  ],
  nicknames: [
    ["zard", ALL_ZARD], ["zard psa 9", "zardBase"], ["moonbreon", MOON], ["moonbreon psa 10", MOON], ["bubble mew", "bubbleMew"], ["grey felt hat", "pikaHat"], ["van gogh pikachu", "pikaHat"], ["ttar", "tyranitar"],
    ["wemby", "wemby"], ["wemby rc", "wemby"], ["sga prizm", "sga"], ["greek freak", "giannis"], ["mj fleer", "mjFleer"], ["mj", "mjFleer mjUd"], ["a-rod", "arod"], ["arod", "arod"], ["tb12", "brady"], ["cr7", "ronaldo"],
    ["52 mantle", "mantle"], ["86 fleer jordan", "mjFleer"], ["fow", "fow"], ["goyf", "goyf"], ["bewd", "bewd"], ["bewd lob", "bewd"], ["bron silver", "lebronSilver"], ["hooh", "hooh"], ["the great one", "gretzky"],
  ],
  sets: [
    ["evs 215", MOON], ["umbreon evs", "moonbreon umbVmax"], ["evs215", MOON], ["obf 223", "zardObf"], ["zard obf", "zardObf"], ["paf 232", "bubbleMew"], ["lor 186", "giratina"], ["sit 186", "lugiaV"], ["fst 271", "gengarV"],
    ["pre 161", "umbPre"], ["umbreon pre 161", "umbPre"], ["twm greninja", "greninja"], ["iono pal 269", "iono"], ["dri 231", "rocketMewtwo"], ["sv151 charizard", "zard151"], ["lob 001", "bewd"], ["op05 luffy", "luffy"], ["op01 romance dawn shanks", "shanks"],
    ["opc gretzky", "gretzky"], ["ltr one ring", "ring"], ["mh2 tarmogoyf", "goyf"],
  ],
  shorthand: [
    ["lebron rc", "lebronRookie lebronRc"], ["lebron rookie", "lebronRookie lebronRc"], ["kobe rookie", "kobe"], ["umbreon alt art", MOON], ["gengar aa", "gengarV"], ["charizard sir", "zard151 zardObf"], ["eevee first edition", "eevee"], ["machamp 1st ed", "machamp"],
    ["mcdavid yg", "mcdavid"], ["lillie fa", "lillie"], ["lamb rpa", "lamb"], ["cj stroud", "stroud"], ["jj mccarthy", "mccarthy"], ["t.j. watt", "tj"], ["griffey ud rookie", "griffey"], ["flagg auto", "flagg"], ["umbreon 95/203", "umbVmax"], ["luka silver prism", "luka"], ["03 topps chrome lebron", "lebronRookie"],
  ],
  languages: [
    ["リザードン", ALL_ZARD], ["リザードン psa 10", "zard151"], ["リザードンex", "zard151 zardObf"], ["ﾘｻﾞｰﾄﾞﾝ", ALL_ZARD], ["りざーどん", ALL_ZARD], ["ブラッキー", "moonbreon umbVmax umbPre umbNeo"], ["ミュウ", "bubbleMew mew151"], ["ミュウツー", "mewtwo rocketMewtwo"], ["イーブイ", "eevee"],
    ["Dracaufeu", ALL_ZARD], ["dracaufeu ex", "zard151 zardObf"], ["noctali", "moonbreon umbVmax umbPre umbNeo"], ["évoli", "eevee"], ["ectoplasma", "gengarV gengarFossil"], ["ronflex", "snorlax"], ["Léviator", "gyarados"], ["glurak", ALL_ZARD], ["Glurak PSA 9", "zardBase"], ["nachtara", "moonbreon umbVmax umbPre umbNeo"], ["Enton", "psyduck"], ["Turtok", "blastoise"], ["Pummeluff", "jigglypuff"],
    ["리자몽", ALL_ZARD], ["팬텀", "gengarV gengarFossil"], ["喷火龙", ALL_ZARD], ["噴火龍", ALL_ZARD], ["伊布", "eevee"], ["ＰＳＡ　９ リザードン", "zardBase"], ["ナンジャモ", "iono"], ["ルギア", "lugiaNeo lugiaV"],
  ],
  // Finds what it should already.
  plain: [
    ["charizard", ALL_ZARD], ["Charizard #4/102 PSA-9", "zardBase"], ["char base", "zardBase charmander"], ["umbreon 215/203", MOON], ["mew", "bubbleMew mew151 mewtwo rocketMewtwo"], ["luka doncic", "luka"], ["mbappé", "mbappe"], ["farfetch’d", "farfetchd"], ["ho-oh", "hooh"], ["us175", "trout"], ["psa 10 rookie mahomes", "mahomes"],
    ["jordan", "mjFleer mjUd love"], ["prizm silver", "lebronSilver luka mbappe seth"], ["young guns", "mcdavid crosby"], ["black lotus", "lotus"], ["LOB-001", "bewd"], ["op01-120", "shanks"], ["dragonite fossil", "dragonite"], ["bgs 9.5", "lebronRookie"], ["pikachu yellow cheeks", "pikaBase"],
  ],
  // Must be left as they are. Real cards and people nobody here has, numbers, grades, certs, and things that are not cards.
  leave: [
    ["jordon", ""], ["beth", ""], ["beth phoenix", ""], ["mewtwo 151", ""], ["michael jordan psa 9", ""], ["charizard psa 8", ""], ["charizard 5/102", ""], ["evs 216", ""], ["charizard bgs 9", ""], ["85123456", ""], ["12345678", ""], ["1987 fleer jordan", ""], ["us176", ""],
    ["charmeleon", ""], ["raichu", ""], ["pichu", ""], ["kabuto", ""], ["kabutops", ""], ["espeon", ""], ["flareon", ""], ["vaporeon", ""], ["leafeon", ""], ["latias", ""], ["latios", ""], ["celebi", ""], ["lucario", ""], ["zapdos", ""], ["snorunt", ""], ["dragonair", ""], ["dratini", ""], ["groudon", ""], ["porygon", ""], ["glaceon", ""],
    ["jovic", ""], ["curran", ""], ["kylie", ""], ["jason", ""], ["ronaldinho", ""], ["luca", ""], ["judge", ""], ["harper", ""], ["bryan", ""], ["mantell", ""], ["mike piazza", ""], ["seth curry", ""], ["steph curry", "curry"], ["james harden", ""], ["burroughs", ""], ["lambert", ""], ["troup", ""], ["tomlin", ""],
    ["binder", ""], ["sleeves", ""], ["slabs", ""], ["dark magician girl", ""], ["red eyes white dragon", ""], ["white lotus", ""], ["nami", ""], ["anna", ""], ["force of nature", ""], ["ミミッキュ", ""], ["Pikachu 999", ""],
    ["mew 232", "bubbleMew"], ["charmander", "charmander"], ["mewtwo", "mewtwo rocketMewtwo"], ["gengar 271", "gengarV"], ["dark magician", "darkMagician"], ["seth", "seth"], ["xqzwv", ""],
  ],
};

/** Written after the rules were finished and run once: how it does on words nobody tuned it for. */
export const HELD_OUT: [string, string][] = [
  // To be found
  ["charizerd", ALL_ZARD], ["charizad 151", "zard151"], ["charmandar", "charmander"], ["umberon", "moonbreon umbVmax umbPre umbNeo"], ["pikachoo", "pikaHat pikaBase"], ["gengr fossil", "gengarFossil"], ["rayquazza", "rayquaza"], ["lugea", "lugiaNeo lugiaV"],
  ["dragonit", "dragonite"], ["snorlacks", "snorlax"], ["machmap", "machamp"], ["jolten", "jolteon"], ["greninga ex", "greninja"], ["venosaur", "venusaur"], ["blastois", "blastoise"], ["giratna v", "giratina"], ["sylvion", "sylveon"], ["gyradose", "gyarados"],
  ["steven curry", "curry"], ["stephen cury", "curry"], ["lebron jmaes", LEBRON], ["micheal jordan 57", "mjFleer"], ["kobe bryent", "kobe"], ["victor wembanyana", "wemby"], ["giannis antentokounmpo", "giannis"], ["nikola jokick", "jokic"], ["caitlyn clark", "clark"], ["shai gilgous alexander", "sga"],
  ["patrick mahomez", "mahomes"], ["joe burrough", "burrow"], ["cee dee lamb", "lamb"], ["jordan luv", "love"], ["micky mantle", "mantle"], ["mike troutt", "trout"], ["shohei othani", "ohtani"], ["ronald acuna jr", "acuna"], ["alex rodrigez", "arod"],
  ["wayne gretzki", "gretzky"], ["conor mcdavid", "mcdavid"], ["sidney crosbey", "crosby"], ["lionel messy", "messi"], ["kylian mbape", "mbappe"], ["erling haland", "haaland"], ["dark magicion", "darkMagician"], ["red eyes blck dragon", "redEyes"], ["black lotuss", "lotus"], ["force of wil", "fow"], ["monkey d lufy", "luffy"], ["romance dwan zoro", "zoro"],
  ["crz", ""], ["umbreon evs alt art", MOON], ["zard 199", "zard151"], ["mewtwo dri", "rocketMewtwo"], ["cr7 rookie", "ronaldo"], ["ohtani rc", "ohtani"], ["mcdavid ud yg", "mcdavid"], ["dolphin", ""],
  ["フリーザー", ""], ["ピカチュウ", "pikaHat pikaBase"], ["ゲンガー vmax", "gengarV"], ["カビゴン", "snorlax"], ["florizarre", "venusaur"], ["Dracaufeu psa 10", "zard151"], ["Bisaflor", "venusaur"], ["마리오", ""], ["피카츄", "pikaHat pikaBase"], ["皮卡丘", "pikaHat pikaBase"],
  // To be left alone
  ["charmeleon psa 9", ""], ["jynx", ""], ["golduck", ""], ["mew 233", ""], ["jordan poole", ""], ["josh allen", ""], ["james cook", ""], ["marcus allen", ""], ["mike evans", ""], ["luke doncic", "luka"], ["burton", ""], ["sidney rice", ""],
  ["cody rhodes", ""], ["gretzky psa 9", ""], ["griffin", ""], ["kylian", "mbappe"], ["top loader", ""], ["black cat", ""], ["ronald", "acuna"], ["mantle 1953", ""], ["lugia 10/111", ""], ["seth rollins psa 10", ""], ["blaine", ""], ["erika", ""],
];
