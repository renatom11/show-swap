// What may stand on a television in a room full of families. A vendor types the names of their cards, and visitors type what they look for, so
// neither goes up as it is. A name that does not pass is left off the big board and nothing is said about it; everywhere else on ShowSwap the
// card is what it was.
//
// THE WHOLE NAME HAS TO BE KNOWN, not only its words: "Karen Smith", "No Kids" and worse are made of words that are on cards too. It is known when
//   - it is a Pokemon with nothing around it but what is printed on cards ("Team Rocket's Mewtwo ex", "Umbreon VMAX (Alternate Art)"),
//   - it is on a list of real cards and players that the server has anyway (the demo's, about 2,000, the towns of players, and NAMES below),
//   - TCGplayer sells it under that name: the address of its market reference has every word of it (`inShop`), or
//   - three vendors who were signed up before the first day have the same one. Three accounts made in the hall vouch for nothing.
// The set has to be one that exists, with the same rule for vendors. Whatever is rude, a threat or an advert stays off even then: a card less on
// a screen hurts nobody. A loose number stays off too, because it reads as a price.
import { NAMES as REAL_NAMES, SETS as REAL_SETS } from "@/lib/demo/floor-data";
import { EN } from "@/lib/search/data/species";
import { BRANDS, SETS, SETS_WITH_NUMBER } from "@/lib/search/words";
import { norm } from "@/lib/pricing/cardtext";
import { townsOf } from "@/lib/taste/towns";
import { unfitWords } from "./ask-text";

const list = (s: string) => new Set(s.split(" "));
/** On top of the list of ask-text.ts. Many of these are harmless on a phone and not in letters as high as a hand. */
const NEVER = list(
  "fuk fuks fck fcks fcking fking phuck fu fuq wtf stfu gtfo milf shitter shits shat crap craps ass asses arse arses arsehole jackass dumbass badass a55 azz bastard bastards dick dicks dickhead dik cock cocks prick pricks penises vaginas pussys puss " +
  "tit tits titty titties boob boobs boobies boobie hooters topless nudity sexy sexiest sex sext sexual horny hoe hoes ho3 hooker hookers thot slutty skank milfs dildos kinky fetish bdsm orgy orgasm erotic erotica hentai lewd busty cumming jizz semen sperm " +
  "wank wanker wankers tosser twat twats bollocks bugger schlong wiener weiner balls ballsack nuts nutsack scrotum testicle testicles boner erection anus anal butt butts butthole poop poops poo pee piss pissed turd turds fart farts semen blowjobs handjob " +
  "fucktard gay gays lesbian lesbians homo homos queer queers dyke dykes trans tranny shemale negro negros negroes nig nigs darkie coon coons sambo jap japs paki pakis gypsy redskin redskins squaw injun cracker honky beaner beaners raghead towelhead yid heeb goy goyim jew jews jewish muslim muslims islam islamic christian christians " +
  "hitlers heil reich fuhrer fuehrer swastika aryan holocaust auschwitz genocide klan klansman supremacy lynch lynching slave slaves jihad isis taliban terrorist terrorists terror osama laden epstein diddy cosby weinstein bomb bomber bombing shooter shooting massacre " +
  "trump biden obama putin maga democrat democrats republican republicans antifa palestine palestinian israel israeli gaza zionist hamas " +
  "rapes rapists molest molester molested groomer groomers incest kill kills killed killer killing murder murders murderer murdered dies dead corpse suicidal hang hanged hanging stab stabbed gun guns " +
  "weed cannabis marijuana cocaine coke meth heroin fentanyl crack drug drugs stoned stoner bong dope drunk drunks booze beer vodka whiskey whisky viagra xanax " +
  "scam scams scammed fake fakes faker counterfeit fraud frauds fraudster ripoff ripoffs thieves stole stolen steal steals stealing liar liars lies lied cheat cheats cheater cheaters crook crooks shady criminal criminals robbed rob robber robbery sucks suck sucker suckers screw screwed blows blow lick licks licker " +
  "idiot idiots stupid dumb moron morons loser losers ugly fat hate hates hated haters disgusting gross garbage trash trashy worst awful terrible boring boycott avoid beware warning " +
  "damn damned dammit goddamn goddam hell jesus christ allah muhammad mohammed satan beaver beavers bang banged banger banging bone boned horn shaft hump humping sucking puta puto putas mierda pendejo pendejos verga culo chinga chingar cabron joder pinche marica scheisse arsch fotze hure schwanz merde putain salope encule connard cazzo stronzo puttana vaffanculo kurwa " +
  "buy buys buying sell sells selling seller sale sales cheap cheaper cheapest best free price prices priced cash money dollar dollars discount deal deals bargain offer offers offered paypal venmo zelle cashapp bitcoin crypto call text dm message follow instagram insta ig facebook whatsapp telegram snapchat tiktok youtube twitch discord ebay phone email website visit subscribe scan vote " +
  "you your yours yourself yourselves ur u me us our ours we they them their he she him is are was were am be been being do does did dont doesnt didnt not cant wont isnt arent aint should would could will shall must please ask asks come comes coming here there booth booths table tables vendor vendors dealer dealers organizer wife husband mom mother sister sisters daughter daughters girlfriend boyfriend boss manager security police cop cops " +
  "sucked shut stop go gonna wanna gotta lol lmao rofl omg bro yo 1488 420 69 666",
);
/** These hide inside another word, or with a space in the middle, and mean nothing else. */
const INSIDE = /fuck|nigger|nigga|faggot|cunt|asshole|motherf|whore|bitch|hitler|pornh|blowjob|dildo|heilh|sieghe/;
/** Two of them in one word. */
const JOINED = /^(?:bull|horse|dumb|jack|smart)?(?:ass|arse|shit|dick|cock|cum|butt|tit|piss|poop?|crap|turd|slut|fag|jizz|wank|dip|douche)(?:hats?|holes?|heads?|faces?|wipes?|clowns?|bags?|brains?|stains?|lick\w*|suck\w*|lords?|monkeys?|munch\w*|shots?|buckets?|shows?|storms?|shits?|ty|rag|wads?)$|^(?:bull|horse|dip|ape|bat)shits?$/;
/** Names that people ask for all day and that are in none of the lists. */
const NAMES = "professor oak|ohtani|shohei ohtani|paul skenes|skenes|christian mccaffrey|tua tagovailoa|luke skywalker|darth vader|boba fett|mandalorian|grogu|yoda|obi wan kenobi|han solo|princess leia|chewbacca|" +
  "ken griffey|derek jeter|babe ruth|hank aaron|jackie robinson|willie mays|nolan ryan|cal ripken|bo jackson|aaron judge|juan soto|ronald acuna|bobby witt|elly de la cruz|paul skenes|mike trout|bryce harper|ichiro|ichiro suzuki|" +
  "tom brady|joe montana|jerry rice|patrick mahomes|josh allen|lamar jackson|joe burrow|cj stroud|jayden daniels|caleb williams|drake maye|bo nix|brock purdy|jalen hurts|travis kelce|peyton manning|dan marino|walter payton|randy moss|ladd mcconkey|cam ward|travis hunter|" +
  "larry bird|magic johnson|allen iverson|tim duncan|vince carter|dirk nowitzki|stephen curry|steph curry|kevin durant|giannis antetokounmpo|nikola jokic|joel embiid|anthony edwards|jayson tatum|ja morant|zion williamson|victor wembanyama|wembanyama|cooper flagg|dylan harper|caitlin clark|angel reese|paige bueckers|" +
  "wayne gretzky|mario lemieux|bobby orr|sidney crosby|alex ovechkin|connor mcdavid|auston matthews|macklin celebrini|lionel messi|cristiano ronaldo|kylian mbappe|erling haaland|lamine yamal|pele|diego maradona|max verstappen|lewis hamilton|" +
  "luffy|zoro|nami|sanji|shanks|roronoa zoro|portgas d ace|trafalgar law|nico robin|boa hancock|yamato|black lotus|lightning bolt|counterspell|force of will|mana crypt|mana drain|sol ring|tarmogoyf|jace the mind sculptor|liliana of the veil|the one ring|birds of paradise|demonic tutor|" +
  "dark magician|dark magician girl|blue eyes white dragon|red eyes black dragon|exodia the forbidden one|exodia|kuriboh|slifer the sky dragon|obelisk the tormentor|the winged dragon of ra|ash blossom joyous spring|mickey mouse|minnie mouse|stitch|elsa|spider man|wolverine|iron man|captain america";
/** Around a name, on cards of every kind. Nobody can make a sentence of them, and no color of a skin is among them. */
const PRINT = list(
  "ex gx v vmax vstar union lv x y z break star prime legend prism primal g gl fb c m mega radiant shining dark light alolan galarian hisuian paldean origin forme rider mask surfing flying detective tag team rapid single strike delta δ α β " +
  "brocks mistys surges lt erikas kogas sabrinas blaines giovannis rockets aquas magmas lillies ionos ns hops cynthias marnies arvens ethans stevens ashs reds larrys mistys karens wills janines lances falkners bugsys whitneys mortys jasmines pryces clairs and with grey gray felt hat " +
  "holo holofoil reverse rare ultra secret rainbow hyper alternate alternative alt altart art full illustration special character promo promos prerelease staff stamped 1st first edition shadowless unlimited rookie rookies rc auto autograph autographed patch jersey refractor refractors gold silver holographic " +
  "numbered parallel foil borderless showcase extended etched japanese english korean cosmos crystal sar sir ir jr sr ii iii psa bgs cgc sgc tag ace hga csg nm lp mp slab raw graded",
);
/** Of the names of sets, for one that is not on the list as it is written. */
const OF_SETS = list(
  "base set sets series edition expedition jungle fossil gym neo genesis discovery revelation destiny aquapolis skyridge legendary collection legends treasures evolutions scarlet violet sword shield diamond pearl platinum heartgold soulsilver ruby sapphire emerald " +
  "sv svp mep swsh sm xy promo promos expansion celebration celebrations anniversary trainer gallery galarian shiny vault booster premium box deck starter structure vol pokemon magic yugioh gathering lorcana one piece op st eb wotc wizards nintendo " +
  "topps chrome upper draft prospects optic mosaic stadium club heritage finest absolute contenders phoenix obsidian immaculate flawless chronicles allen ginter museum archives update traded rookie world cup formula authentic national spectra certified optichrome sapphire update panini prizm select bowman donruss fleer score hoops skybox leaf " +
  "alpha beta revised unlimited limited secret lair modern horizons commander masters nba nfl mlb nhl wnba ufc wwe uefa mls fifa baseball basketball football hockey soccer the of and a in vs 1st",
);
/** Printed on cards, though the words alone would not do. */
const PRINTED = /\b(garbage pail kids|(upper deck )?young guns|o pee chee|the best|ho oh)\b/g;
/** What several vendors at a show have on their cards: "=" and a whole name, or a word of the name of a set. */
export type Vocabulary = ReadonlySet<string>;
/** So many different vendors make a name known. */
export const VOUCHERS = 3;
export function vocabularyOf(cases: Iterable<{ user_id: number; cards: readonly { name: string; set_name: string }[] }>): Vocabulary {
  const by = new Map<string, Set<number>>();
  for (const c of cases) {
    const seen = new Set<string>();
    for (const card of c.cards) { seen.add(`=${norm(card.name)}`); for (const w of norm(card.set_name).split(" ")) seen.add(w); }
    for (const w of seen) { const who = by.get(w); if (who) who.add(c.user_id); else by.set(w, new Set([c.user_id])); }
  }
  return new Set([...by].flatMap(([w, who]) => (who.size >= VOUCHERS ? [w] : [])));
}

interface Known { names: Set<string>; species: Set<string>; /** Names of Pokemon and of sets that are more than one word. */ phrases: RegExp; sets: Set<string> }
let all: Known | null = null;
function lists(): Known {
  if (all) return all;
  const names = new Set([...REAL_NAMES.split("\n"), ...NAMES.split("|")].map(norm).filter(Boolean));
  for (const n of [...names]) { const less = without(n, PRINT); if (less.length > 3) names.add(less); }
  const species = new Set([...EN.split("|"), "black kyurem", "white kyurem", "ash greninja", "dusk mane necrozma", "dawn wings necrozma", "ultra necrozma", "ice rider calyrex", "shadow rider calyrex", "iron valiant"].map(norm));
  const sets = new Set([...REAL_SETS.split("\n").map((l) => l.split("|")[1]), ...[...Object.values(SETS), ...Object.values(SETS_WITH_NUMBER)].flatMap((s) => s.split(" | ")), ...BRANDS.split(" "), "young guns", "black star promos", "diamond and pearl", "black and white", "sun and moon", "rookie ticket"].map(norm).filter(Boolean));
  const long = [...[...species].filter((s) => s.includes(" ")).map((s) => [s, "@"]), ...[...sets].filter((s) => s.includes(" ")).map((s) => [s, " "])].sort((a, b) => b[0].length - a[0].length);
  return (all = { names, species, sets, phrases: new RegExp(`(?<= )(?:${long.map(([s]) => s).join("|")})(?= )`, "g") });
}
/** The name of a set, a player, a Pokemon or a brand: words that are on many tables, also when a vendor is called so. */
export function onCards(name: string): boolean {
  const { names, species, sets } = lists(), n = norm(name);
  return names.has(n) || species.has(n) || sets.has(n) || townsOf(n).length > 0;
}
const without = (words: string, less: ReadonlySet<string>) => words.split(" ").filter((w) => w && !less.has(w)).join(" ");

/** Card numbers, a year in front and a grade: figures that say what they are. */
const FIGURES = /#\s*[A-Z]{0,4}\d{1,4}\b|\b[A-Z]{0,4}\d{1,3}\s?\/\s?[A-Z]{0,4}\d{1,3}\b|^(?:18|19|20)\d\d(?=\D)|\b(?:PSA|BGS|CGC|SGC|TAG|ACE) ?(?:10|[1-9](?:\.5)?)\b(?!\.?\d)/gi;

/** Letters that only look like ours, invisible signs, pictures, and signs for money: norm() would not see them. */
const isPlain = (raw: string, most = 70): boolean => raw.length <= most && !/[^\p{Script=Latin}\p{N}\p{Zs}\p{P}δαβ☆★♀♂◇+&'’]/u.test(raw) && !/[$€£¥%@<>{}\\|*]/.test(raw);
/** Nothing rude and no advert either. */
function clean(raw: string, most = 70): boolean {
  if (!isPlain(raw, most) || unfitWords(raw)) return false;
  const words = norm(raw).replace(PRINTED, " ").split(" ").filter(Boolean);
  // "f u c k", "s h i t": one letter at a time.
  return words.length > 0 && !INSIDE.test(words.join("")) && !/(?:^| )\p{L}(?: \p{L}){2,}(?: |$)/u.test(words.join(" ")) && words.every((w) => !NEVER.has(w) && !JOINED.test(w));
}

const judged = new Map<string, boolean>();
/** Known to everybody, whoever is at the show. */
function isReal(name: string): boolean {
  const had = judged.get(name);
  if (had !== undefined) return had;
  const { names, species, phrases, sets } = lists(), whole = norm(name);
  const real = (): boolean => {
    if (!isPlain(name)) return false;
    if (names.has(whole) || species.has(whole) || townsOf(whole).length > 0) return true;
    if (!clean(name)) return false;
    let pokemon = false;
    const bare = norm(name.replace(FIGURES, " ")), short = without(bare, PRINT);
    if (names.has(bare) || names.has(short) || townsOf(short).length > 0) return true;
    const rest = without(` ${bare} `.replace(phrases, (p) => { if (species.has(p)) pokemon = true; return " "; }), PRINT)
      .split(" ").filter((w) => w && !(species.has(w) ? (pokemon = true) : sets.has(w) || OF_SETS.has(w))).join(" ");
    return rest ? !pokemon && (names.has(rest) || townsOf(rest).length > 0) : pokemon;
  };
  const is = Boolean(whole) && real();
  if (judged.size > 5000) judged.clear();
  judged.set(name, is);
  return is;
}

/** "SV06: Twilight Masquerade", "OP-05 Awakening of the New Era", "EX Sandstorm": how shops write them. */
const CODE = /^(?:(?:SV|SWSH|SM|XY|ME|OP|EB|ST|PRB)-?\d{1,3}[a-z]?:?|EX) (?=\S)/;

/** The name of a set, for a whole room to read. "" passes. */
export function vouched(set: string, hall: Vocabulary, most = 70): boolean {
  const raw = set.trim().replace(CODE, ""), { sets, phrases } = lists(), whole = norm(raw);
  if (!raw) return true;
  if (!isPlain(raw, most)) return false;
  if (sets.has(whole)) return true;
  if (!clean(raw, most)) return false;
  // One figure is the number of a series; more of them are a price, a phone number or a year at the wrong end.
  return ` ${norm(raw.replace(/^(?:18|19|20)\d\d\b/, " "))} `.replace(phrases, " ").split(" ").every((w) => !w || OF_SETS.has(w) || sets.has(w) || /^\d$/.test(w) || !/^\d+$/.test(w) && hall.has(w));
}
/** The name of a card, or of a card somebody looks for. */
export const vouchedName = (name: string, hall: Vocabulary): boolean => name.trim() !== "" && (isReal(name.trim()) || hall.has(`=${norm(name)}`) && clean(name.trim()) && !/(?<!#)\b\d{2,}\b/.test(name));

/** `url`: where a reference of TCGplayer leads, "https://www.tcgplayer.com/product/1234/magic-ice-age-wood-elves". It has the name of the product in it, and nobody here can write one. */
export function inShop(name: string, set: string, url: string, hall: Vocabulary): boolean {
  const said = /^https:\/\/www\.tcgplayer\.com\/product\/\d+\/([a-z0-9-]+)/.exec(url)?.[1];
  if (!said || !clean(name.trim()) || !norm(name)) return false;
  const words = new Set(said.split("-")), joined = said.replace(/-/g, "");
  const has = (text: string) => norm(text).split(" ").every((w) => words.has(w) || w.length > 3 && joined.includes(w) || PRINT.has(w));
  return norm(name).split(" ").some((w) => words.has(w) && !PRINT.has(w)) && has(name.replace(FIGURES, " ")) && (vouched(set, hall, 50) || isPlain(set, 50) && has(set));
}

/** "PSA 9", "LP": what is printed on a case or said of a card, and nothing else that is as short. */
export function shapeSign(grader: string, grade: string, condition: string): string {
  const s = (grader || grade ? `${grader} ${grade}` : condition).trim().toUpperCase();
  return /^(?:(?:PSA|BGS|BVG|BCCG|CGC|SGC|TAG|ACE|HGA|CSG|GMA|AGS|KSA|ARS|MNT) )?(?:10|[1-9](?:\.5)?)$|^(?:M|NM|NM-MT|EX|EX-MT|VG|VG-EX|GD|G|FR|PR|LP|MP|HP|DMG)$/.test(s) ? s : "";
}

/**
 * The booth as it is said out loud, or null when it does not read like one. `onMap`: how the organizer wrote it; a vendor types the rest by hand.
 */
export function boothSign(booth: string, onMap: string | null): string | null {
  if (onMap) return onMap;
  const b = booth.trim().replace(/^(?:booths?|tables?)\s*#?\s*/i, "").replace(/^#\s*/, "").toUpperCase();
  // "FU 2", "SS 88", "B00B": letters and figures that nobody numbers a table with.
  if (/^(?:FU|SS|KK|BJ|AH|HH|WC|VD|HO|NO|GO|SH|S3X|F4G|A55|B00B|D1)[- \d]*[A-Z]?$/.test(b) || /1488|6969|8008/.test(b)) return null;
  return /^(?:[A-Z]{1,2}[- ]?)?\d{1,4}[A-Z]?(?:\s?[-/&]\s?(?:[A-Z]{1,2}[- ]?)?\d{1,4}[A-Z]?)?$/.test(b) || /^[A-Z]$/.test(b) ? b : null;
}
