// Manual check against the real services. Prints to the terminal; reads and writes no database.
//   npx tsx src/lib/pricing/check.ts                       every sample card
//   npx tsx src/lib/pricing/check.ts "Charizard"           samples whose name contains this
//   npx tsx src/lib/pricing/check.ts "Snorlax" --set Jungle --number 11/64 --variant Holo --category Pokemon
import { parseArgs } from "node:util";
import { ebay } from "./providers/ebay";
import { alt } from "./providers/alt";
import { tcgplayer } from "./providers/tcgplayer";
import type { PriceableCard } from "./types";

const card = (c: Partial<PriceableCard>): PriceableCard => ({
  id: 0, name: "", category: "", set_name: "", card_number: "", year: null, variant: "", condition: "", grader: "",
  grade: "", source: "manual", market_cents: null, ...c,
});

const SAMPLES: PriceableCard[] = [
  { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo Unlimited", condition: "NM" },
  { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo 1st Edition Shadowless", condition: "NM" },
  { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo Unlimited", grader: "PSA", grade: "8" },
  { name: "Umbreon VMAX", category: "Pokemon", set_name: "Evolving Skies", card_number: "215/203", year: 2021, variant: "Alternate Art Secret", condition: "NM" },
  { name: "Charizard ex", category: "Pokemon", set_name: "151", card_number: "199/165", year: 2023, variant: "Special Illustration Rare", condition: "NM" },
  { name: "Lightning Bolt", category: "Magic", set_name: "Unlimited Edition", card_number: "", year: 1993, condition: "NM" },
  { name: "Asmoranomardicadaistinaculdacar", category: "Magic", set_name: "Modern Horizons 2", card_number: "186", year: 2021, condition: "NM" },
  { name: "Monkey.D.Luffy", category: "One Piece", set_name: "Romance Dawn", card_number: "OP01-024", year: 2022, condition: "NM" },
  { name: "Cade Cunningham", category: "Basketball", set_name: "Prizm", card_number: "282", year: 2021, variant: "Silver", grader: "PSA", grade: "10" },
].map(card);

async function main() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries(["category", "set", "number", "year", "variant", "condition", "grader", "grade"].map((k) => [k, { type: "string" as const }])),
  });
  const name = positionals.join(" ");
  const own = Object.keys(v).length > 0;
  const text = (k: string) => String(v[k] ?? "");
  const cards = own
    ? [card({
        name, category: text("category"), set_name: text("set"), card_number: text("number"), year: Number(v.year) || null,
        variant: text("variant"), condition: text("condition"), grader: text("grader"), grade: text("grade"),
      })]
    : SAMPLES.filter((c) => c.name.toLowerCase().includes(name.toLowerCase()));
  if (!cards.length) console.log(`No sample is called "${name}". Describe the card with --category, --set, --number and so on.`);
  for (const c of cards) {
    console.log(`\n${[c.year, c.set_name, c.name, c.card_number, c.variant, c.grader, c.grade, c.condition].filter(Boolean).join(" ")}`);
    for (const p of [tcgplayer, ebay, alt]) {
      if (!p.relevant(c)) continue;
      let line: string;
      if (!p.enabled()) line = p.source === "ebay" ? "off (EBAY_CLIENT_ID and EBAY_CLIENT_SECRET not set)" : "link only (no public API)";
      else {
        try {
          const q = await p.quote(c);
          line = q ? `$${(q.cents / 100).toFixed(2)}  ${q.basis}  ${q.url}` : "nothing trustworthy found";
        } catch (err) {
          line = `FAILED: ${err instanceof Error ? err.message : err}`;
          process.exitCode = 1;
        }
      }
      console.log(`  ${p.source.padEnd(10)} ${line}\n  ${"".padEnd(10)} look up: ${p.link(c)?.url}`);
    }
  }
}
void main();
