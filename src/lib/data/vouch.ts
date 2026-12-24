// What may stand on a television in a room full of families. A vendor types the names of their cards, and visitors type what they look for, so
// neither goes up as it is: every single word has to be one that is known from cards. A name that does not pass is left off the big board and
// nothing is said about it; everywhere else on ShowSwap the card is what it was.
//
// A word is known when it is in the lists of the search (names of players and Pokemon, words on cards), or when several vendors at this show
// have it on their cards: one person cannot vouch for their own word. Whatever is rude, a threat, about people, or an advert stays off even then,
// also where it is somebody's real name: a card less on a screen hurts nobody.
import { BRANDS, GROUPS, NICKNAMES, SETS, SETS_WITH_NUMBER } from "@/lib/search/words";
import { standing } from "@/lib/search/names";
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
/** On cards, and too short or too common to be in the lists. */
const SMALL = list(
  "the of and a an al st la le el de da di du van von der den del dos das bin ii iii iv vi vii viii ix xi jr sr mr mrs ms dr lt sgt sir o d j c t k x v y s l m n r b g p e f h i w z q aj bj cj dj jj pj rj tj jd jt jp jr jo jon joe bo cy ty ed al lou bob rob tom tim jim ron don dan sam max ray roy ken kid ace red up to for in on at with all my from by or no " +
  "ex gx vmax vstar tag lv δ mew muk onix holo rc promo dog cat man boy day sun sky sea ice war one two gum oh uta izo boa bea ohm law age new era go sp gt pro pad fan sol pot elf box toy air eye pie job rey mon tee cam lem dk bo nix kon pan duo bad cup x men " +
  "wwf wwe ufc uefa fifa nba nfl mlb nhl wnba fc bundesliga lightspeed dragona symphonia moonbreon",
);
/** Names that people ask for all day and that are in none of the lists. */
const NAMES = list(
  "oak ohtani skenes lux mccaffrey tagovailoa flowers kaline koufax mccovey blyleven morant piastri albon ricciardo bottas raikkonen gasly verstappen leclerc norris hamilton archimedes mickey minnie mouse mulan mushu lynch mysterio volkanovski adesanya usman magneto psylocke skywalker fett thrawn windu yoda andor calrissian syndulla mandalorian " +
  "verlander hachimura dillingham levis barney staubach torkoal thomas knueppel johnson metcalf higgins ward jagr getzlaf svechnikov kaprizov slafkovsky fantilli edvinsson michkov fedorov mcduck rutschman chourio yamamoto stutzle hancock trafalgar lucci drowsee gretzky ovechkin shohei jaromir kirill rui muk kyo izo uta bea nanu",
);
/** Words of the names of sets, for a small show where no three vendors have the same one yet. */
const OF_SETS = list(
  "base set sets series edition expedition jungle fossil rocket gym heroes challenge genesis discovery revelation destiny aquapolis skyridge legendary collection legends treasures delta species dragon frontiers crystal guardians hidden unseen forces power keepers ruby sapphire sandstorm emerald " +
  "evolutions scarlet violet sword shield diamond pearl platinum heartgold soulsilver black white star stars promos expansion celebration celebrations anniversary classic rarity trainer gallery galarian shiny vault radiant climax universe booster premium box deck starter structure " +
  "topps chrome upper draft prospects optic mosaic stadium club heritage finest absolute contenders phoenix obsidian immaculate flawless origins chronicles allen ginter gallery museum archives update traded rookie rookies world cup formula authentic treasures national spectra certified " +
  "alpha beta revised unlimited limited secret lair drop modern horizons commander masters century quarter bonanza stampede ghosts duelist tournament pack first chapter romance dawn paramount war kingdoms intrigue emperors",
);
/** Printed on cards, though the words alone would not do. */
const PRINTED = /\b(garbage pail kids|(upper deck )?young guns|o pee chee|the best|ho oh)\b/g;
const NUMBER = /^(?:\d{1,3}|(?:18|19|20)\d\d|\d{1,3}(?:st|nd|rd|th)|\d{1,2}[a-z]|[a-z]{1,3}\d{1,3})$/;

/** Words that several vendors at a show have on their cards. */
export type Vocabulary = ReadonlySet<string>;
/** So many different vendors make a word known. */
export const VOUCHERS = 3;
export function vocabularyOf(cases: Iterable<{ user_id: number; cards: readonly { name: string; set_name: string }[] }>): Vocabulary {
  const by = new Map<string, Set<number>>();
  for (const c of cases) {
    const seen = new Set<string>();
    for (const card of c.cards) { seen.add(card.name); seen.add(card.set_name); }
    for (const w of new Set([...seen].flatMap((s) => norm(s).split(" ")))) { const who = by.get(w) ?? new Set(); by.set(w, who.add(c.user_id)); }
  }
  return new Set([...by].flatMap(([w, who]) => (who.size >= VOUCHERS ? [w] : [])));
}

const NICK = list([...Object.keys(NICKNAMES), ...Object.values(NICKNAMES), ...Object.values(GROUPS), ...Object.values(SETS), ...Object.values(SETS_WITH_NUMBER), BRANDS].join(" ").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/ +/g, " ").trim());
const known = (w: string, hall: Vocabulary) => { const s = standing(w); return s === "known" || s === "other" || hall.has(w) || NICK.has(w) || NAMES.has(w) || OF_SETS.has(w); };

/** May these words be shown to a whole room? `most`: letters that fit. "" passes. */
export function vouched(text: string, hall: Vocabulary, most = 70): boolean {
  const raw = text.trim();
  if (!raw) return true;
  // Letters from another alphabet that look like ours, invisible signs, and pictures.
  if (raw.length > most || unfitWords(raw) || /[^\p{Script=Latin}\p{N}\p{Zs}\p{P}δ☆★♀♂◇+&'’]/u.test(raw) || /[$€£¥%@<>{}\\|]/.test(raw)) return false;
  const plain = norm(raw), words = plain.replace(PRINTED, " ").split(" ").filter(Boolean);
  if (!plain) return false;
  if (INSIDE.test(words.join(""))) return false;
  // "f u c k", "s h i t": one letter at a time.
  if (/(?:^| )\p{L}(?: \p{L}){2,}(?: |$)/u.test(words.join(" "))) return false;
  return words.every((w) => !NEVER.has(w) && !JOINED.test(w) && (SMALL.has(w) || NUMBER.test(w) || known(w, hall)));
}
/** A name has to say something, not only pass: "The 10 of" is no card. */
export const vouchedName = (name: string, hall: Vocabulary): boolean =>
  name.trim() !== "" && (townsOf(norm(name)).length > 0 || vouched(name, hall) && norm(name).split(" ").some((w) => w.length > 1 && !NUMBER.test(w) && (NAMES.has(w) || !SMALL.has(w) && known(w, hall))));

/**
 * The booth as it is said out loud, or null when it does not read like one. `onMap`: how the organizer wrote it; a vendor types the rest by hand.
 */
export function boothSign(booth: string, onMap: string | null): string | null {
  if (onMap) return onMap;
  const b = booth.trim().replace(/^(?:booths?|tables?)\s*#?\s*/i, "").replace(/^#\s*/, "").toUpperCase();
  return /^(?:[A-Z]{1,2}[- ]?)?\d{1,4}[A-Z]?(?:\s?[-/&]\s?(?:[A-Z]{1,2}[- ]?)?\d{1,4}[A-Z]?)?$/.test(b) || /^[A-Z]$/.test(b) ? b : null;
}
