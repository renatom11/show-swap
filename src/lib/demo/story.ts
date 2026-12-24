// "A show day in two minutes": what a guest of the shared demo is walked through, on the real pages with the demo's own data. One story
// for each account that visitors are offered (DEMO_DOORS). The strip that tells it: src/components/story.
//
// HOW A STEP SPEAKS: `say` is a list of [pattern, sentence]. The first pattern that is found in the text the guest has on the screen
// wins, and {1} is what its first group found there. So a number is never written down here, and nothing is claimed that is not on the
// page: the demo's doors move with the clock, and other guests use the same accounts. The last pattern of a step asks for no more than
// the page itself. When not even that is there, the strip says so (src/components/story/say.ts).
// No step may ask for something that spoils it for the next guest. Write what the page shows, not what to do to it.
// story.test.ts opens every page at three hours of the day and holds the first sentence against it.
import type { Step } from "@/components/story/say";
import { DEMO_DOORS, isDemoSite, LIVE_SLUG, UPCOMING_SLUG } from "./site";

export type StoryKey = keyof typeof DEMO_DOORS;
export interface Story { key: StoryKey; /** On the button of the home page. */ label: string; /** Who the guest is, in the strip. */ who: string; steps: readonly Step[] }

const show = `/shows/${LIVE_SLUG}`, table = `/my-shows/${LIVE_SLUG}`;
const TIME = "\\d+:\\d\\d [AP]M";

export const STORIES: readonly Story[] = [
  {
    key: "collector", label: "I collect", who: "Casey, a collector",
    steps: [
      {
        title: "Is it here?", href: `${show}?q=lugia`,
        say: [
          ["(\\d+) cards for “lugia”[^]*?(\\d+) booths to walk to[^]*Behind the case", "You asked the whole hall for a Lugia: {1} cards at {2} booths, even the ones behind the case."],
          ["Is this card at the show\\?", "Type any card here, and you get the booths that have it."],
        ],
      },
      {
        title: "My walk", href: `${show}/walk`,
        say: [
          ["Stop \\d+ of (\\d+)[^]*?Aisle [^]*?so you’ll do", "Your want list became a walk: {1} tables in the order you pass them, round the busy aisle."],
          ["Stop \\d+ of (\\d+)[^]*? is back about [^]*? comes? before", "Your want list became a walk: {1} tables in the order you pass them. A vendor who stepped away comes later."],
          ["Stop \\d+ of (\\d+)", "Your want list became a walk: {1} tables in the order you pass them."],
          ["My walk", "The cards you are after become a walk here, one table after the other."],
        ],
      },
      {
        title: "New on the tables", href: `${show}/new`,
        say: [
          ["Since you were at booth\\s+(\\S+)", "Vendors buy and trade all day. This came out at booth {1} after you were there: a reason to go back."],
          ["New on the tables", "Vendors buy and trade all day. What they put out after the doors opened is listed here."],
        ],
      },
      {
        title: "Trade up", href: `${show}/trade-up`,
        say: [
          ["Your dream:\\s+(.+?)\\s+at [^]*?Trade 1 of (?:2|3)[^]*You could say", "You dream of a {1}. Here is how to trade up to it with cards you own, down to what to say."],
          ["Trade up", "Pick a card you dream of, and this page looks for trades in this hall that lead there."],
        ],
      },
      {
        title: "Your day", href: "/shows/flint-card-show/day",
        say: [
          ["Flint Card Show[^]*Came home", "What is left of a show day: what came home, and the way you went. From your last show, in Flint."],
          ["Your (?:whole show|day)", "After a show, your day becomes a picture here."],
        ],
      },
    ],
  },
  {
    key: "vendor", label: "I have a table", who: "Vintage Vault, booth A12",
    steps: [
      {
        title: "One file", href: "/cards/import",
        say: [
          ["(\\d+) cards ready to import[^]*This is the sample", "{1} cards with grades and market values, and nobody typed a thing."],
          ["Use a sample file", "Your cards come in as one file from your collection app. “Use a sample file” shows it, and saves nothing."],
          ["Import your collection", "Your cards come in as one file from your collection app, once for every show."],
        ],
      },
      {
        title: "What people ask for", href: `${table}/asks`,
        say: [
          ["(\\d+)\\s*people\\s+([^\\n]+?)\\s+You have one, and it isn’t in your case", "{1} people looked for a {2}. You own one, and it isn’t in your case. Would you have known?"],
          ["(\\d+) people have searched", "{1} people have searched this show. Here is what they are after, next to what you own."],
          ["What people ask for", "What people search for at this show, next to what you own."],
        ],
      },
      {
        title: "Before the doors", href: `/my-shows/${UPCOMING_SLUG}/before`,
        say: [
          [`(\\d+) tables\\. Back at yours by (${TIME})`, "Vendors deal before the public comes in. These {1} tables are worth a visit, and you are back by {2}."],
          ["Before the doors", "Vendors deal before the public comes in. This page says which tables are worth a visit."],
        ],
      },
      {
        title: "Three minutes", href: `${table}/quick`,
        say: [
          ["(?:First|Next) card[^]*Do you have any of these\\?", "No app, no file? Say or type one card after the other. Below: what people want and no table has listed."],
          ["Your table", "No app, no file? Say or type one card after the other."],
        ],
      },
      {
        title: "Post your case", href: `${table}/post`,
        say: [
          ["Post your case[^]*a link that stays\\s+right", "For your feed: your cards, your booth on the map, and a link that stays right when one is sold."],
          ["Post your case", "A picture of your case for your feed."],
        ],
      },
    ],
  },
  {
    key: "organizer", label: "I run a show", who: "the organizer",
    steps: [
      {
        title: "Your hall", href: `${show}/map`,
        say: [
          ["\\d+ booths, (\\d+) with a case[^]*Packed: ", "Your hall right now. Green booths can be searched, dots show where it is full, and walks go round that."],
          ["\\d+ booths, (\\d+) with a case", "Your hall. The {1} green booths have their cards on ShowSwap: tap one to see who is there."],
          ["Floor map", "Your hall, booth by booth."],
        ],
      },
      {
        title: "What this hall is missing", href: `${show}/edit/missing`,
        say: [
          ["At least (?:\\d+|\\w+) people searched this show", "What people looked for in your hall and did not find. Now you know which vendor to call."],
          ["What this hall\\s+is missing", "What people look for in your hall and do not find is listed here, so you know which vendor to call."],
        ],
      },
      {
        title: "Slips for tables", href: `${show}/slips`,
        say: [
          ["(\\d+) of about (\\d+) tables have cards on ShowSwap[^]*Looked for (?:here today|at this show|already)", "{1} of about {2} tables are on ShowSwap. Hand these to the others: each slip says what people came for."],
          ["Slips for tables", "Slips to hand to the tables that are not on ShowSwap yet. The code on them is a short way in."],
        ],
      },
      {
        title: "Trade night", href: `${show}/trade-night`,
        say: [
          ["(\\d+) people are in\\.", "Tonight: {1} people with binders. Each round seats them with somebody whose cards fit theirs."],
          ["Trade night", "An evening with binders, where people are seated with somebody whose cards fit theirs."],
        ],
      },
      {
        title: "Post the hall", href: `${show}/post`,
        say: [
          ["Your floor plan as it fills up", "For your feed: your floor plan, colored by what each table brings."],
          ["Post the hall", "A picture of your hall for your feed."],
        ],
      },
    ],
  },
];

/** The address that starts a story: the strip reads `story`, begins at the first page and takes it out again. */
export const startOf = ({ key, steps: [{ href }] }: Story) => `${href}${href.includes("?") ? "&" : "?"}story=${key}`;

/** The story that is told to whoever is signed in. Null anywhere but on the demo, signed out, and for every other account. */
export function storyFor(email: string | undefined): Story | null {
  return (isDemoSite() && STORIES.find((s) => DEMO_DOORS[s.key].email === email)) || null;
}

/** An export as Collectr writes it, for somebody without one at hand. What was paid is in it, because it is in the real ones. */
const SAMPLE = `Portfolio Name,Category,Set,Product Name,Card Number,Rarity,Variance,Grade,Card Condition,Average Cost Paid,Quantity,Market Price (As of 2026-12-01),Notes
Main,Pokemon,Base Set,Charizard,4/102,Holo Rare,Holofoil,PSA 7,,410.00,1,725.00,
Main,Pokemon,Neo Genesis,Lugia,9/111,Holo Rare,1st Edition Holofoil,BGS 9,,2900.00,1,3850.00,
PC,Pokemon,Evolving Skies,Umbreon VMAX,215/203,Secret Rare,Holofoil,PSA 10,,1100.00,1,1950.00,Not leaving me. Ask to see it.
Main,Pokemon,Jungle,Vaporeon,12/64,Holo Rare,Holofoil,,Lightly Played,30.00,2,62.00,
Main,Pokemon,Fossil,Gengar,5/62,Holo Rare,Holofoil,,Near Mint,95.00,1,180.00,
Main,Pokemon,Team Rocket,Dark Charizard,4/82,Holo Rare,Holofoil,PSA 8,,260.00,1,340.00,
Main,Pokemon,Lost Origin,Giratina V,186/196,Alternate Art,Holofoil,,Near Mint,310.00,1,500.00,
Main,Pokemon,151,Charizard ex,199/165,Special Illustration Rare,Holofoil,,Near Mint,120.00,3,190.00,
`;
export const sampleFile = (): string | undefined => (isDemoSite() ? SAMPLE : undefined);
