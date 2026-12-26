// "Next to one in a slab": which table in this hall to go to with a raw card, what to ask there and what to look at. What somebody taps after
// the look is the part of the address behind the "#", which browsers keep to themselves: nothing about a card or a person is stored or sent.
import { randomInt } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { toId } from "@/app/cards/_lib/options";
import { BoothTag } from "@/components/BoothTag";
import { plural } from "@/components/format";
import Link from "@/components/Link";
import { More } from "@/components/More";
import { Instead } from "@/components/search/Instead";
import { SearchForm } from "@/components/SearchForm";
import { Button, EmptyState } from "@/components/ui";
import { buttonClass } from "@/components/ui/Button";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { checksFor, ownPart } from "@/lib/beside/checks";
import { besideAt, besidePicks, besideSubject, doorsNow, getCard, getShowBySlug, hallOf, meantAtShow, subjectWords, type BesideTable, type Pick, type Subject } from "@/lib/data";
import { plainText } from "@/lib/plain-text";
import { hallLine } from "@/lib/tables/hall";
import { one } from "../../../_lib/form";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export const metadata: Metadata = { title: "Next to one in a slab", robots: { index: false } };

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
/** Shown when the address ends in its name: the answer to a tap, without a script and without telling anybody. */
const ANSWER = "mt-3 hidden scroll-mt-20 rounded-xl border-2 border-line-strong bg-surface p-4 outline-none target:block";

async function BesidePage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const sp = await searchParams, mine = toId(one(sp.card)), user = mine ? await requireUser(`/shows/${show.slug}/beside?card=${mine}`) : await getCurrentUser(), base = `/shows/${show.slug}`, here = `${base}/beside`;
  const of = toId(one(sp.of)), open = doorsNow(show)?.state === "open";
  const own = mine && user ? getCard(mine) : null;
  // Somebody else's card looks the same as a missing one, and what is in a slab already needs no slab beside it.
  if (mine && (!own || own.owner_id !== user?.id)) notFound();
  const subject: Subject | null = own ? { card: own, whole: false } : of ? besideSubject(show, of, one(sp.set) === "1") : null;
  // Drawn once and carried along, so that whoever has no account gets the same tables again, and the next person others.
  const lot = toId(one(sp.n)) ?? randomInt(1, 1_000_000);
  return (
    <div className="page max-w-2xl!">
      <p className="mb-1 text-sm"><Link href={own ? `/cards/${own.id}` : subject ? `${here}?n=${lot}` : base} className={`${LINK} wrap-anywhere`}>{own ? "Back to your card" : subject ? "Another card" : show.name}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Next to one in a slab</h1>
      {!open ? (
        <EmptyState title="Only while the doors are open" className="mt-5" action={<Button href={base}>Back to the show</Button>}>Then this page names the tables that have a graded card to hold yours next to.</EmptyState>
      ) : subject ? <Tables subject={subject} found={besideAt(show, subject, user?.id ?? null, lot)} base={base} hall={hallLine(hallOf(show), "live")} mine={Boolean(own)} />
        : <Ask q={plainText(one(sp.q)).trim().slice(0, 100)} exact={one(sp.exact) === "1"} show={show.id} picks={(q) => besidePicks(show, q)} here={here} lot={lot} hall={hallLine(hallOf(show), "live")} user={Boolean(user)} />}
    </div>
  );
}

function Ask({ q, exact, show, picks, here, lot, hall, user }: { q: string; exact: boolean; show: number; picks: (q: string) => { cards: Pick[]; sets: Pick[] }; here: string; lot: number; hall: string; user: boolean }) {
  let found = q ? picks(q) : null, meant = "";
  if (found && !found.cards.length && !found.sets.length && !exact) {
    const m = meantAtShow(show, q);
    if (m?.found) { found = picks(m.q); meant = m.q; }
  }
  const to = (p: Pick, set = false) => `${here}?of=${p.of}${set ? "&set=1" : ""}&n=${lot}`;
  return (
    <>
      <p className="mt-2 mb-5 text-lg leading-snug text-muted">A raw card in your hand? The same card, or one of its set, may lie here in a grading company’s slab. Hold yours next to it.</p>
      <SearchForm action={here} label="Which card do you have?" placeholder="Name and set" defaultValue={q} buttonLabel="Find" hidden={{ n: String(lot) }} key={q} />
      {meant && <Instead q={q} meant={meant} back={`${here}?q=${encodeURIComponent(q)}&exact=1&n=${lot}`} className="mt-4" />}
      {found && (found.cards.length || found.sets.length ? (
        <section aria-labelledby="which" className="mt-6">
          <h2 id="which" className="type-title text-xl">Which one is it?</h2>
          <ul className="mt-3 space-y-2">
            {[...found.cards.map((p) => ({ p, set: false })), ...found.sets.map((p) => ({ p, set: true }))].map(({ p, set }) => (
              <li key={`${p.of}${set}`}>
                <Link href={to(p, set)} prefetch={false} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border-2 border-line-strong bg-surface px-4 py-2 hover:border-ink">
                  <span className="min-w-0 leading-snug wrap-anywhere"><b className="block">{set ? `Another card from ${p.name}` : p.name}</b>{p.line && <span className="text-sm text-muted">{p.line}</span>}</span>
                  <span aria-hidden="true" className="shrink-0 font-bold">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">Not in the list? Type the name of its set.</p>
        </section>
      ) : (
        <div className="mt-6" data-none>
          <p className="font-bold">No card or set like that is listed here.</p>
          <p className="mt-1 text-muted">{hall} Try only the name of the set.</p>
        </div>
      ))}
      {user && <p className="mt-4"><Link href="/cards" className={LINK}>It is one of my cards</Link></p>}
    </>
  );
}

const at = (t: BesideTable) => (t.booth ? `booth ${t.booth}` : t.vendor);
function Tables({ subject, found: { tables, same, set }, base, hall, mine }: { subject: Subject; found: ReturnType<typeof besideAt>; base: string; hall: string; mine: boolean }) {
  const { name, line } = subjectWords(subject), { card } = subject, [first, ...rest] = tables;
  const heading = (
    <div className="mt-2 mb-5">
      <p className="text-lg leading-snug font-bold wrap-anywhere">{name}</p>
      {line && <p className="leading-snug text-muted wrap-anywhere">{line}</p>}
    </div>
  );
  if (!first) {
    const bare = mine && !(card.set_name.trim() && card.card_number.trim());
    return (
      <>
        {heading}
        <div className="rounded-xl border border-line bg-surface p-4" data-none>
          <h2 className="type-title text-xl">{card.grader ? "It is in a slab already" : "No slab like it is listed here"}</h2>
          <p className="mt-1">{card.grader ? "This page is for raw cards." : hall}</p>
          {bare && !card.grader && <p className="mt-2">Its set and number are not both filled in. With them, ShowSwap can look for others of the set too.</p>}
        </div>
        <Button href={bare && !card.grader ? `/cards/${card.id}?fill=1` : base} size="lg" className="mt-5 w-full">{bare && !card.grader ? "Fill in the card" : "Back to the show"}</Button>
      </>
    );
  }
  const checks = checksFor(card, first.tier), second = rest[0];
  return (
    <>
      {heading}
      <p className="mb-3 text-lg leading-snug">
        {same ? <>{plural(same, "table")} here {same === 1 ? "has" : "have"} this card in a slab. Hold yours next to {same === 1 ? "it" : "one"}.</>
          : <>{subject.whole ? "" : "This card, in this printing, is not listed in a slab here. "}{plural(set, "table")} {set === 1 ? "has" : "have"} {subject.whole ? "a card" : "another"} of its set.</>}
      </p>
      <section aria-labelledby="go" className="rounded-xl border-2 border-line-strong bg-surface p-4" data-first>
        <h2 id="go" className="text-sm font-bold text-muted">Go here</h2>
        <Table t={first} big />
        <p className="mt-3 border-t border-line pt-3 leading-snug">Ask first: <b>“May I hold my card next to your {first.company} slab of {first.name}, just to compare?”</b> {rest.length ? "If they are with a customer, wait or try another table." : "If they are with a customer, wait."}</p>
      </section>
      {rest.length > 0 && (
        <div className="mt-3">
          <More label={rest.length === 1 ? "One more table" : `${rest.length} more tables`}>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{rest.map((t) => <li key={`${t.booth} ${t.vendor}`} className="p-4"><Table t={t} /></li>)}</ul>
          </More>
        </div>
      )}

      <section aria-labelledby="look" className="mt-7">
        <h2 id="look" className="type-title text-xl">With both side by side</h2>
        <ol className="mt-2 list-decimal space-y-2 pl-6 marker:font-bold">{checks.map((c) => <li key={c.look} className="leading-snug"><b>{c.look}.</b> {c.ask}</li>)}</ol>
        <p className="mt-3 text-sm leading-snug text-muted">Leave your card in its sleeve and don’t lay it on the slab. Don’t bend it or tear at it. Ask before you shine a light on their slab. Thickness and feel can’t be compared through plastic.{ownPart(card) && " A signature or a piece of fabric can’t be judged this way."}</p>
      </section>

      <section aria-labelledby="after" className="mt-7">
        <h2 id="after" className="type-title text-xl">What did you see?</h2>
        <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
          {/* Not our Link: only the browser's own jump shows what is behind it. */}
          <a href="#same" className={buttonClass({ variant: "secondary", size: "lg" })}>Looks the same</a>
          <a href="#different" className={buttonClass({ variant: "secondary", size: "lg" })}>Something is different</a>
        </div>
        <div id="same" tabIndex={-1} className={ANSWER}>
          <p className="font-bold">That is as far as looking goes.</p>
          <p className="mt-1">For money that matters, have the card graded, or agree beforehand on what happens if a grading company turns it down.</p>
        </div>
        <div id="different" tabIndex={-1} className={ANSWER}>
          <p className="font-bold">{second ? `Look once more next to the one at ${at(second)}, before you pay or trade.` : "Don’t pay or trade for it yet."}</p>
          <p className="mt-1">Two genuine cards can differ too, by print run, sun and wear. {second ? "If it is different there as well, leave it and have it graded first." : "Have it graded first, by a company of your choice."}</p>
        </div>
        <p className="mt-4 text-sm leading-snug" data-says>This tells you what to look at. It does not say whether a card is genuine. For money that matters, have it graded. A slab can be copied too: its number can be looked up with the grading company. Your answer stays in this page and is sent to nobody.</p>
      </section>
    </>
  );
}

function Table({ t, big }: { t: BesideTable; big?: boolean }) {
  return (
    <>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <BoothTag booth={t.booth} size={big ? "lg" : "sm"} />
        <span className="min-w-0 flex-1 basis-32 leading-tight wrap-anywhere"><b className={big ? "text-lg" : ""}>{t.vendor}</b><span className="block">{t.name}, in a {t.company} slab</span></span>
      </div>
      {t.way && <p className="mt-2 leading-snug">{t.paces !== null && <b>About {t.paces} steps. </b>}{t.way}</p>}
      <p className="mt-2 text-sm leading-snug text-muted">{t.good}</p>
    </>
  );
}

export default withWord(BesidePage);
