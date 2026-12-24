// The phrases of the shared screen in one language beside the English, for somebody who speaks it: `npx tsx scripts/phrases.ts ja`.
// What they would say differently is changed in src/lib/across/phrases.ts.
import { LANGS, PHRASES, type Lang, type Phrase } from "../src/lib/across/phrases";
import { TALK, TO_WORDS, type Ask } from "../src/lib/across/talk";

const lang = process.argv[2] as Lang;
if (!LANGS.includes(lang)) throw new Error(`Say which language: ${LANGS.join(", ")}`);
const line = (key: Phrase, mark = "") => console.log(`${mark}${PHRASES[key].en}\n${mark}${PHRASES[key][lang]}   [${key}]\n`);
const seen = new Set<Phrase>(TO_WORDS);
for (const ask of Object.keys(TALK) as Ask[]) {
  line(ask);
  seen.add(ask);
  for (const [answer] of TALK[ask].answers) { line(answer, "    - "); seen.add(answer); }
}
console.log("---- Answers to typed words, facts about a card, and what stands around the questions ----\n");
for (const key of Object.keys(PHRASES) as Phrase[]) if (!seen.has(key) || TO_WORDS.includes(key)) line(key);
