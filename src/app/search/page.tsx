import { alsoSays } from "@/lib/same-day";
import type { Metadata } from "next";
import Link from "@/components/Link";
import { SayAloud } from "@/components/aloud";
import { AskBeacon } from "@/components/asks/AskBeacon";
import { TellMe } from "@/components/asks/TellMe";
import { CardTile } from "@/components/CardTile";
import { NotThePrice } from "@/components/MarketValue";
import { plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { AtTable, BoxLines, EachAlone, TypeFirst } from "@/components/search/Beside";
import { NamesASum } from "@/components/NamesASum";
import { SoldCards, SoldLately } from "@/components/search/SoldLately";
import { kindAsked } from "@/lib/search/spoken";
import { AlsoNamed, Instead, ONLY_NAMED } from "@/components/search/Instead";
import { SearchForm } from "@/components/SearchForm";
import { SightingNote } from "@/components/sightings/SightingNote";
import { PhasePill, ShowCard } from "@/components/ShowCard";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { copiesSay, copiesShown, askEveryShow, breaksFor, countType, listShows, listShowsOnly, lotTags, alsoListed, marketValues, myHolds, sightingsOf, watchedAsk } from "@/lib/data";
import { formatDateRange, showPhase, nowIso } from "@/lib/format";
import { isQuestion, languageIn } from "@/lib/search/ask";
import { properLabel } from "@/lib/search/label";
import { LEAVE, URGENT, serves, urgentOf, type Place } from "@/lib/search/place";
import { searchText, typeIn, withoutArticle, type PokemonType } from "@/lib/search/types";
import { wishWords } from "@/lib/search/wishes";
import { isOneCard, otherGrades } from "@/lib/search/worth";
import { one } from "../_lib/form";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Cards of each show: two rows on a phone. All of them are on the page of the show, with the map and the filters. */
const EACH = 4;

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

/** What only one show can answer. */
const about1 = (p: Place): string =>
  p.child || p.hurt || p.bothered ? `${URGENT[urgentOf(p)].title} ${URGENT[urgentOf(p)].first}${p.foundChild ? "" : ", or to the entrance"}. ${URGENT[urgentOf(p)].then}${p.bothered ? ` ${URGENT.bothered.more}` : ""}` : p.leave ? `${LEAVE.title}: ${LEAVE.lines.join(" ")} ${LEAVE.last}` : p.exit ? "Hall being emptied? Follow the nearest EXIT sign. The way home is different at every show." : p.worth ? "What is a card worth? Look at what the same card, in the same condition, sold for lately, not what people ask." : p.sell ? "Found a box of cards, or selling yours? Each show has a page for that." : p.help ? "Lost something, or a problem? Each show has a page for that." : p.boxes ? "No table at an upcoming show has said yet what is in its boxes. Many bring some all the same." : p.gift ? "A present? Pick a show and say what you want to spend." : p.kids ? "Each show says which tables are glad to see kids." : p.meet ? "Here together? Each show has a page to split the hall and agree where to meet." : p.hours ? "Every show has its own door times." : p.booth ? "Booth numbers are different at every show." : "That is different at every show.";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = one((await searchParams).q).trim();
  return {
    title: q ? `“${q}” at upcoming shows` : "Search for a card",
    description: "Find out which upcoming card show has the card you want, and which booth to walk to.",
  };
}

async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams;
  const literal = one(sp.exact) === "1";
  const typed = literal ? searchText(one(sp.q)) : withoutArticle(searchText(one(sp.q)));
  const today = nowIso();
  // The words are read as the page of a show reads them (src/lib/search/ask.ts).
  const { found, boxes, digs, only, asked, elsewhere } = askEveryShow(typed, EACH, today, literal), { spot, meant, wishes } = asked, table = asked.tables?.[0].name;
  const q = meant?.q ?? (asked.words || typed);
  const wished = wishes ? [asked.words && properLabel(q), ...wishWords(wishes)].filter(Boolean).join(", ") : "";
  /** For reading. */
  const about = wished || (meant ? properLabel(meant.q) : asked.words || typed);
  const lost = Boolean(typed) && !found.length && !spot && (asked.lost || (literal && isQuestion(typed)));
  /** Nothing to be told of: it was a question, a place, or more than a name. */
  const noCard = lost || Boolean(spot) || Boolean(wishes);
  const language = found.length || noCard ? null : languageIn(asked.words);
  const noLanguage = language && (language.rest ? `No “${language.rest}” at an upcoming show is marked as ${language.name}` : `No vendor at an upcoming show has marked a card as ${language.name}`);
  const type = found.length && !wishes && typed ? typeIn(typed) : null;
  const countKind = (t: PokemonType) => listShowsOnly({ upcoming: true, today }).reduce((n, s) => n + countType(s.id, t, true), 0);
  const typeCount = type && !type.q ? countKind(type.type) : 0;
  const boxesAt = new Map(boxes.map((b) => [b.show.id, b])), onlyAt = new Map(only.map((o) => [o.show.id, o]));
  const beside = (show: { id: number; slug: string }) => {
    const b = boxesAt.get(show.id), o = onlyAt.get(show.id), base = `/shows/${show.slug}`;
    return (b || o) && (
      <div className="mt-3">
        {b && <BoxLines found={b.found} base={base} />}
        {o && <p data-only-surname><Link href={`${base}?q=${encodeURIComponent(o.surname)}`} className={LINK}>{plural(o.cards, "card")} listed only as “{o.surname[0].toUpperCase() + o.surname.slice(1)}”</Link></p>}
      </div>
    );
  };
  /** Shows where only a box or a surname answers. */
  const others = [...new Map([...boxes, ...only].map((x) => [x.show.id, x.show])).values()].filter((s) => !found.some((f) => f.entries[0].show_id === s.id));
  const results = found.flatMap((f) => f.entries), total = found.reduce((n, f) => n + f.matches, 0);
  const values = marketValues(results.map((r) => r.id));
  const lots = lotTags(results.map((r) => r.show_card_id)), several = copiesShown(results);

  const away = breaksFor(results), also = alsoListed(results);
  const user = q && (results.length || !noCard) ? await getCurrentUser() : null, holds = myHolds(user?.id ?? null);
  const want = q && !results.length && !noCard ? { user_id: user?.id ?? 0, query: q, form: "any" as const, min_grade: null, id: user ? watchedAsk(user.id, q, null)?.id : undefined } : null;
  const seen = want && sightingsOf(user?.id ?? null, [want], today).get(want);
  const shows = q && results.length && !(spot && (spot.booth || !spot.vendors.length)) ? [] : listShows({ upcoming: true, today });

  return (
    <div className="page">
      <AskBeacon q={asked.any || lost || spot?.whole || (spot && !found.length) ? "" : asked.words} literal={literal} />
      <PageHeader title="Is this card at a show?" subtitle="Search every case at every show that’s open now or coming up." />
      <SearchForm
        key={typed}
        action={ROUTES.search}
        label="Search for a card"
        hideLabel
        placeholder="Card or player"
        defaultValue={typed}
        className="max-w-2xl"
      />

      {digs.length > 0 && (
        <section aria-labelledby="digs" className="mt-5 max-w-2xl rounded-xl border-2 border-line-strong bg-surface px-4 py-2" data-digs>
          <h2 id="digs" className="leading-snug font-bold">Boxes to dig through</h2>
          <p className="leading-snug">These tables say what is in theirs. Prices are not on ShowSwap: ask at the table.</p>
          <ul>{digs.slice(0, 6).map(({ show: s, tables }) => <li key={s.id} className="pb-1"><Link href={`/shows/${s.slug}?q=${encodeURIComponent(typed)}`} className={LINK}><span className="min-w-0 wrap-anywhere">{s.name}: {plural(tables.length, "table")}</span></Link><span className="block leading-snug wrap-anywhere">{tables.slice(0, 3).map((t) => [t.booth, t.name].filter(Boolean).join(" ")).join(", ")}{tables.length > 3 && ` and ${tables.length - 3} more`}</span></li>)}</ul>
        </section>
      )}
      {spot && !(digs.length && !spot.vendors.length && !spot.sell) && (
        <section id="in-the-hall" aria-label="At the shows" className="mt-5 max-w-2xl divide-y divide-line rounded-xl border-2 border-line-strong bg-surface px-4 py-1" data-place>
          {spot.vendors.length > 0 && !spot.booth ? spot.vendors.map((v) => (
            <p key={v.id} className="py-1 leading-snug"><Link href={`/shows/${v.show.slug}/vendors/${v.id}`} className={`${LINK} text-lg`}><span className="min-w-0 wrap-anywhere">{v.name}</span></Link><span className="block pb-1 wrap-anywhere">{[v.booth && `Booth ${v.booth}`, v.show.name, formatDateRange(v.show.starts_on, v.show.ends_on)].filter(Boolean).join(" · ")}</span>{serves(v) && <span className="block pb-1 wrap-anywhere">“{serves(v)}”</span>}</p>
          )) : (
            <div className="py-2">
              <p className="leading-snug"><b>{about1(spot)}</b> Which show?</p>
              {spot.worth && <NamesASum open={spot.sum} className="mt-1" />}
              <ul>{shows.slice(0, 6).map((s) => <li key={s.id}><Link href={`/shows/${s.slug}${spot.sell ? /\bsell/i.test(typed) ? "/sell" : "/sell/box" : `?q=${encodeURIComponent(typed)}`}`} className={LINK}><span className="min-w-0 wrap-anywhere">{s.name}</span></Link></li>)}</ul>
              {spot.worth && <SoldCards className="mt-1" />}
            </div>
          )}
        </section>
      )}

      {q && results.length > 0 && (
        <>
          <SayAloud at="found" text={`${plural(total, "card")} for “${about}” at ${plural(found.length, "show")}.`} />
          <p id="found" className="mt-5 font-bold tabular-nums">
            {plural(total, "card")} for {wishes ? about : <>“{about}”</>} at {plural(found.length, "show")}
          </p>
          {wishes ? <p className="leading-snug" data-wish>Showing <b>{wished}</b>.{wishes.type && " By the types in the games. A card can show another one."}{asked.named && ONLY_NAMED} <Link href={`${ROUTES.search}?q=${encodeURIComponent(typed)}&exact=1`} className={LINK}>Only “{typed}”</Link></p>
            : (meant || asked.named) && !table && <Instead q={typed} meant={meant?.q ?? asked.words} named={asked.named} grades={asked.grade && otherGrades(asked.grade, results, total)} back={`${ROUTES.search}?q=${encodeURIComponent(typed)}&exact=1`} />}
          {asked.near && <AlsoNamed near={asked.near} to={`${ROUTES.search}?q=${encodeURIComponent(properLabel(asked.near))}`} />}
          {table && <AtTable vendor={table} what={asked.words && properLabel(q)} elsewhere={elsewhere} href={`${ROUTES.search}?q=${encodeURIComponent(asked.words ? q : about)}`} />}
          {asked.any && <EachAlone parts={asked.any} href={(one) => `${ROUTES.search}?q=${encodeURIComponent(one)}`} />}
          {typeCount > 0 && <TypeFirst type={type!.type} count={typeCount} href={`${ROUTES.search}?q=${type!.type}+type`} />}
          {asked.types?.slice(1).map((t) => <TypeFirst key={t} type={t} count={countKind(t)} href={`${ROUTES.search}?q=${t}+type`} />)}
          {!wishes && results.every((r) => r.status === "sold" || r.status === "traded") && isOneCard(typed) && <SoldLately q={typed} className="mt-3 max-w-2xl leading-snug" />}
          {results.some((r) => values[r.id]) && <NotThePrice className="mt-3 mb-0!" />}
          <div className="mt-4 space-y-10">
            {found.map(({ entries, matches }) => {
              const s = entries[0];
              const showHref = `/shows/${s.show_slug}`;
              return (
                <section key={s.show_id} aria-labelledby={`show-${s.show_id}`}>
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b-2 border-ink pb-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <h2 id={`show-${s.show_id}`} className="type-title min-w-0 text-xl wrap-break-word md:text-2xl">
                          <Link href={showHref} className="underline-offset-4 hover:underline">{s.show_name}</Link>
                        </h2>
                        <PhasePill phase={showPhase(s, today)} />
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {[formatDateRange(s.starts_on, s.ends_on), s.venue, [s.city, s.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <p className="font-bold">{plural(matches, "match", "matches")}</p>
                  </div>
                  <ul className="card-grid">
                    {entries.map((e) => (
                      <li key={e.show_card_id} className="flex min-w-0">
                        <CardTile
                          card={e}
                          value={values[e.id]}
                          location={e.location}
                          status={e.status}
                          mine={holds.get(e.show_card_id)}
                          vendor_name={e.vendor_name}
                          booth={e.booth}
                          href={`${showHref}/cards/${e.show_card_id}`}
                          lot={lots.get(e.show_card_id)}
                          copies={copiesSay(several.get(e.show_card_id))}
                          away={away.get(e.show_vendor_id)}
                          also={also.has(e.show_card_id) ? alsoSays(also.get(e.show_card_id)!) : undefined}
                          className="flex-1"
                        />
                      </li>
                    ))}
                  </ul>
                  {matches > entries.length && <Button href={`${showHref}?q=${encodeURIComponent(wishes || (table && !elsewhere) ? typed : q)}`} variant="secondary" size="lg" block className="mt-4">See all {matches.toLocaleString("en-US")} at this show</Button>}
                  {beside({ id: s.show_id, slug: s.show_slug })}
                </section>
              );
            })}
          </div>
        </>
      )}
      {others.length > 0 && (
        <section aria-labelledby="also" className="mt-6 max-w-2xl" data-also>
          <h2 id="also" className="type-title text-xl">{results.length ? "At other shows" : only.length ? `Look here for “${about}”` : `No card for “${about}”, but look here`}</h2>
          {others.map((s) => <div key={s.id} className="mt-3"><Link href={`/shows/${s.slug}`} className={LINK}><span className="min-w-0 wrap-anywhere">{s.name}</span></Link>{beside(s)}</div>)}
        </section>
      )}

      {q && results.length === 0 && !spot && (
        <div id="found"><SayAloud at="found" text={lost ? `Nothing here for “${typed}”.` : noLanguage ? `${noLanguage}.` : only.length ? `${plural(only.reduce((n, o) => n + o.cards, 0), "card")} listed only as “${properLabel(only[0].surname)}”.` : (kindAsked(typed) ? `No card at an upcoming show says “${kindAsked(typed)}”.` : `Nobody has listed “${about}” at an upcoming show.`)} /><EmptyState className="mt-6" title={lost ? `Nothing here for “${typed}”` : noLanguage ? noLanguage : wishes && shows.length ? `No card at an upcoming show fits: ${about}` : only.length ? "Or be told if a table lists it" : shows.length ? `No one has listed “${about}” at an upcoming show` : "No show is coming up on ShowSwap right now"} action={
            <>
              {!only.length && asked.maybe?.map((n) => <Button key={n} href={`${ROUTES.search}?q=${encodeURIComponent(n)}`}>Show {properLabel(n)}</Button>)}
              {language?.rest && <Button href={`${ROUTES.search}?q=${encodeURIComponent(language.rest)}`}>Search “{language.rest}”</Button>}
              {!noCard && <TellMe q={q} user={user} showId={null} here={`${ROUTES.search}?q=${encodeURIComponent(q)}`} />}
              {shows.length > 0 && <Button href={ROUTES.shows} variant="secondary">Browse shows</Button>}
            </>
          }>
          {meant && <>You typed “{typed}”. </>}{lost ? "This box knows the cards and the vendors at every show. Try one word, like a name or a set. For places in the hall, open the show." : shows.length ? "Try fewer words, or just the name." : `So there is no table to look through yet. We can tell you when a vendor lists “${about}”.`}
        </EmptyState>{!noCard && !language && isOneCard(typed) && <SoldLately q={typed} className="mt-4 max-w-2xl text-lg leading-snug" />}</div>
      )}
      {seen && <SightingNote sighting={seen} wantId={want?.id ?? null} q={q} canAsk={Boolean(user)} className="mt-4 rounded-xl border border-line bg-surface p-4" />}

      {!q && !shows.length && (
        <p className="mt-4 max-w-2xl text-muted">
          No show is coming up on ShowSwap right now, so there is no table to look through. Run one? <Link href={ROUTES.newShow} className="font-bold text-ink underline underline-offset-4">List your show</Link>
        </p>
      )}
      {!q && shows.length > 0 && (
        <p className="mt-4 max-w-2xl text-muted">
          Try a name, a set or a grade, like <Link href={`${ROUTES.search}?q=charizard`} className="font-bold text-ink underline underline-offset-4">charizard</Link> or{" "}
          <Link href={`${ROUTES.search}?q=prizm+psa+10`} className="font-bold text-ink underline underline-offset-4">prizm psa 10</Link>. Each result shows the show, the vendor and the booth.
        </p>
      )}

      {shows.length > 0 && (
        <section className="mt-10" aria-labelledby="shows-title">
          <h2 id="shows-title" className="type-title mb-3 text-xl">{q ? "Shows you can browse" : "Or pick a show"}</h2>
          <ul className="panel-grid">
            {shows.slice(0, 6).map((s) => (
              <li key={s.id} className="flex">
                <ShowCard show={s} phase={showPhase(s, today)} vendor_count={s.vendor_count} card_count={s.card_count} href={`/shows/${s.slug}`} className="flex-1" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default withWord(SearchPage);
