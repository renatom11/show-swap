// Makes the three generated files in src/lib/search/data. Run it when new Pokemon come out, about once a year:
//
//   NODE_USE_ENV_PROXY=1 npx tsx scripts/search-words.ts <folder for downloads>
//
//   species.ts        The Pokedex in English, French, German, Spanish and Italian (the last two only where they differ).
//   species-asian.ts  The same in Japanese, Korean and both kinds of Chinese.
//   real-words.ts     Words that exist: people's names, players, cards, English. What ./correct.ts leaves alone.
//
// What is downloaded is kept in the folder, so a second run asks for nothing. The words of card names take about 1,400 requests to
// tcgcsv.com the first time: one at a time with a pause, as its usage guidelines ask.
//
// Where it comes from:
//   Pokedex names   PokeAPI, BSD 3-Clause (its notice is written into the generated files)
//   First and last names  US Census Bureau 1990, public domain, as packed in github.com/treyhunner/names
//   English words   SCOWL, free to use with its notice, as packed in github.com/jacksonrayhamilton/wordlist-english
//   Players         github.com/swar/nba_api (MIT), github.com/openfootball/players (public domain), github.com/nflverse/nflverse-data (CC BY 4.0)
//   Card names      TCGplayer's catalogue through tcgcsv.com
// Of the last four only a yes/no filter is kept: no list can be read back out of it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { normalizeText } from "../src/lib/db/text";
import { edits } from "../src/lib/search/edits";
import { bitsOf, BITS_PER_WORD, HASHES } from "../src/lib/search/filter";

const cache = process.argv[2];
if (!cache) throw new Error("Say where to keep the downloads: npx tsx scripts/search-words.ts <folder>");
mkdirSync(cache, { recursive: true });
const out = path.join(__dirname, "../src/lib/search/data");
const GITHUB = "https://raw.githubusercontent.com";
const agent = { "User-Agent": "CardWordList/1.0.0" };
const pause = () => new Promise((r) => setTimeout(r, 110));

async function download(name: string, url: string): Promise<string> {
  const file = path.join(cache, name);
  if (existsSync(file)) return readFileSync(file, "utf8");
  await pause();
  const res = await fetch(url, { headers: agent });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  const text = await res.text();
  writeFileSync(file, text);
  return text;
}

/** One spelling for looking a name up: what a search is reduced to, put back together (Korean comes apart in normalizeText). */
const key = (s: string) => normalizeText(s).normalize("NFC");
const letters = (s: string) => normalizeText(s).split(/[^\p{L}]+/u).filter((w) => w.length >= 4);

// ---------------------------------------------------------------- words that exist

const GAMES = [68, 71, 3, 2, 1]; // One Piece, Lorcana, Pokemon, Yu-Gi-Oh!, Magic
async function cardWords(): Promise<string[]> {
  const [file, log] = [path.join(cache, "card-words.txt"), path.join(cache, "card-groups.txt")];
  const read = (f: string) => new Set(existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean) : []);
  const words = read(file), done = read(log);
  const save = () => { writeFileSync(file, [...words].join("\n")); writeFileSync(log, [...done].join("\n")); };
  for (const game of GAMES) {
    const groups = JSON.parse(await download(`groups-${game}.json`, `https://tcgcsv.com/tcgplayer/${game}/groups`)) as { results: { groupId: number }[] };
    for (const { groupId } of groups.results) {
      const id = `${game}/${groupId}`;
      if (done.has(id)) continue;
      await pause();
      const res = await fetch(`https://tcgcsv.com/tcgplayer/${id}/products`, { headers: agent });
      if (!res.ok) { save(); throw new Error(`${res.status} for group ${id}: ${(await res.text()).slice(0, 200)}`); }
      for (const p of ((await res.json()) as { results: { name: string }[] }).results) for (const w of letters(p.name)) words.add(`${game} ${w}`);
      done.add(id);
      if (done.size % 50 === 0) save();
    }
    save();
  }
  return [...words].map((w) => w.split(" ")[1]);
}

const SOCCER = [
  "south-america/argentina/ar", "south-america/brazil/br", "south-america/colombia/co", "south-america/uruguay/uy", "south-america/chile/cl", "south-america/ecuador/ec",
  "africa/nigeria/ng", "africa/senegal/sn", "africa/ghana/gh", "africa/cameroon/cm", "africa/egypt/eg", "africa/morocco/ma", "africa/cote-d-ivoire/ci",
  "north-america/mexico/mx", "north-america/canada/ca", "europe/croatia/hr", "europe/germany/de", "europe/france/fr", "europe/spain/es", "europe/italy/it",
  "europe/portugal/pt", "europe/netherlands/nl", "europe/belgium/be", "europe/england/eng", "europe/poland/pl", "europe/serbia/rs", "europe/norway/no",
  "europe/sweden/se", "europe/denmark/dk", "europe/turkey/tr", "europe/switzerland/ch", "europe/austria/at", "asia/japan/jp", "asia/south-korea/kr",
];
async function players(): Promise<string[]> {
  const nba = await download("nba.py", `${GITHUB}/swar/nba_api/master/src/nba_api/stats/library/data.py`);
  const nfl = (await download("nflverse-players.csv", "https://github.com/nflverse/nflverse-data/releases/download/players/players.csv")).split("\n");
  const at = nfl[0].split(",").indexOf("display_name"), last = nfl[0].split(",").indexOf("last_season");
  const names = [...[...nba.matchAll(/^\s*\[\d+, "([^"]*)", "([^"]*)"/gm)].flatMap((m) => [m[1], m[2]]), ...nfl.slice(1).map((l) => l.split(",")).filter((l) => Number(l[last]) >= 1999).map((l) => l[at] ?? "")];
  for (const c of SOCCER) {
    const text = await download(`soccer-${c.split("/")[1]}.txt`, `${GITHUB}/openfootball/players/master/${c}.players.txt`).catch((e) => { console.log(String(e)); return ""; });
    for (const line of text.split("\n")) if (/^[^=#].*,\s/.test(line)) names.push(line.split(",")[0]);
  }
  return names.flatMap(letters);
}

// ---------------------------------------------------------------- the files

const NOTICE = `// Generated by scripts/search-words.ts. Do not edit.
// Names from PokeAPI (https://github.com/PokeAPI/pokeapi). Copyright (c) 2013-2023 Paul Hallett and PokeAPI contributors.
// Pokemon and Pokemon character names are trademarks of Nintendo.
// Redistributed under the BSD 3-Clause licence: redistributions must retain this copyright notice, this list of conditions and the following
// disclaimer; neither the name of PokeAPI nor the names of its contributors may be used to endorse or promote products derived from it
// without permission. THE DATA IS PROVIDED "AS IS", WITHOUT WARRANTIES OF ANY KIND; IN NO EVENT SHALL THE COPYRIGHT HOLDERS OR CONTRIBUTORS
// BE LIABLE FOR ANY DAMAGES ARISING FROM ITS USE. Full text: https://github.com/PokeAPI/pokeapi/blob/master/LICENSE.md
`;

async function main() {
  const last = (await download("last-names.txt", `${GITHUB}/treyhunner/names/master/names/dist.all.last`)).split("\n").map((l) => l.split(" ")[0].toLowerCase());
  const first = (await Promise.all(["male", "female"].map((s) => download(`first-names-${s}.txt`, `${GITHUB}/treyhunner/names/master/names/dist.${s}.first`))))
    .flatMap((t) => t.split("\n").map((l) => l.split(" ")[0].toLowerCase()));
  const english: string[] = [];
  for (const n of [10, 20, 35]) english.push(...(await download(`english-${n}.txt`, `${GITHUB}/jacksonrayhamilton/wordlist-english/master/sources/english-words.${n}`)).split("\n").map((w) => w.trim().toLowerCase()));

  const rows = (await download("species.csv", `${GITHUB}/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv`)).split("\n").slice(1).map((l) => l.split(","));
  const names = (language: number) => rows.filter((r) => Number(r[1]) === language).sort((a, b) => Number(a[0]) - Number(b[0])).map((r) => r[2]);
  const en = names(9);
  // A foreign name that is also somebody's name or an English word ("Rossana" is Jynx in German) would answer the wrong question.
  const people = new Set([...first, ...last.slice(0, 30_000), ...english]);
  const line = (name: string, language: number) => {
    const list = names(language);
    if (list.length !== en.length) throw new Error(`${name}: ${list.length} names and not ${en.length}`);
    const dropped: string[] = [];
    const own = list.map((n, i) => {
      if (key(n) === key(en[i])) return "";
      if (language !== 1 && language !== 3 && language !== 4 && language !== 12 && (people.has(key(n)) || key(n).length < 4)) { dropped.push(`${n} (${en[i]})`); return ""; }
      return n;
    });
    console.log(`${name}: ${own.filter(Boolean).length} names${dropped.length ? `, left out: ${dropped.join(", ")}` : ""}`);
    return `export const ${name} = ${JSON.stringify(own.join("|"))};\n`;
  };
  writeFileSync(path.join(out, "species.ts"), `${NOTICE}// One name per Pokedex number, in order. Empty: the same as in English, or left out because it is also an ordinary word.\nexport const EN = ${JSON.stringify(en.join("|"))};\n${line("FR", 5)}${line("DE", 6)}${line("ES", 7)}${line("IT", 8)}`);
  writeFileSync(path.join(out, "species-asian.ts"), `${NOTICE}// One name per Pokedex number, in order, as EN in ./species.ts.\n${line("JA", 1)}${line("KO", 3)}${line("ZH_HANT", 4)}${line("ZH_HANS", 12)}`);

  const words = (list: readonly string[]) => new Set(list.flatMap(letters).filter((w) => /^[a-z]+$/.test(w)));
  const plain = words(english);
  // A catalogue has slips of its own ("Venasaur"): nothing one letter away from a Pokemon is taken from it.
  const species = [...words(en)];
  const slip = (w: string) => !species.includes(w) && species.some((s) => Math.abs(s.length - w.length) <= 1 && edits(w, s, 1) <= 1);
  const known = new Set([...words(first), ...words(await players()), ...[...words(await cardWords())].filter((w) => !plain.has(w) && !slip(w))]);
  const other = new Set([...words(last), ...plain].filter((w) => !known.has(w)));
  const pack = (list: Set<string>) => {
    const size = Math.ceil((list.size * BITS_PER_WORD) / 8);
    const bits = new Uint8Array(size);
    for (const w of list) for (const b of bitsOf(w, size * 8)) bits[b >> 3] |= 1 << (b & 7);
    console.log(`${list.size} words, ${Math.round(size / 1024)} KB`);
    return JSON.stringify(Buffer.from(bits).toString("base64"));
  };
  writeFileSync(path.join(out, "real-words.ts"), `// Generated by scripts/search-words.ts. Do not edit. Bloom filters (src/lib/search/filter.ts), ${BITS_PER_WORD} bits a word, ${HASHES} hashes.
/** First names, players, and names on cards: ${known.size} words. */
export const KNOWN = ${pack(known)};
/** Surnames of anybody, and English: ${other.size} words. */
export const OTHER = ${pack(other)};
`);
}
void main();
