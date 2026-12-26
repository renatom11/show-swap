import type { Metadata } from "next";
import Link from "@/components/Link";
import { SayAloud } from "@/components/aloud";
import { CardRow } from "@/components/CardTile";
import { plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { More } from "@/components/More";
import { CopiesLine } from "@/components/best/CopiesLine";
import { PhasePill } from "@/components/ShowCard";
import { Badge, Button, Checkbox, EmptyState, Input, Notice, PageHeader, Panel, Select, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { copiesSay, lookAtShows, copiesShown, MAX_ALONG, MAX_COPIES, MAX_NOTE, MAX_WANTS, MAX_WANT_LENGTH, alongNotes, copiesFound, getShow, listShowsOnly, listWants, marketValues, myHolds, type MyHold, noteSaid, plainWants, rookieUnsaid, setWords, sightingsOf, wantAnswers, wantLines, warmUpShow, type GlobalCaseEntry, type MarketValues, type Sighting, type WantAnswer, type WantView } from "@/lib/data";
import { formatDateRange, nowIso, showPhase } from "@/lib/format";
import { properLabel } from "@/lib/search/label";
import type { Show, Want } from "@/lib/types";
import { LONG_LIST, isWhom } from "@/lib/wants/words";
import { stillThere } from "@/lib/worth/words";
import { Paste } from "@/components/wants/Paste";
import { SightingNote } from "@/components/sightings/SightingNote";
import { WarmUpInvite } from "@/components/taste/WarmUpInvite";
import { withWord } from "@/components/word/with-word";
import { noteWorthLater } from "../_lib/worth";
import { one } from "../_lib/form";
import { tasteFor } from "../_lib/taste";
import { ActionForm } from "../cards/_components/ActionForm";
import { toId, type RouteProps } from "../cards/_lib/options";
import { alongAction } from "../shows/[slug]/along/actions";
import { changeWantAction, saveWantAction } from "./actions";
import { linesAt, LongList, WhomChips } from "./LongList";

export const metadata: Metadata = { title: "Want list" };

/** Matches shown per show before "Show more". */
const FIRST = 2;
/** Wants without a match that are simply there. More than these wait under one button. */
const FEW = 2;
const GRADES = Array.from({ length: 19 }, (_, i) => String(10 - i / 2));

async function WantsPage({ searchParams }: RouteProps) {
  const sp = await searchParams;
  // Never cut inside of a word: what is left would be another card.
  const asked = one(sp.q).replace(/\s+/g, " ").trim(), q = asked.length > MAX_WANT_LENGTH ? asked.slice(0, MAX_WANT_LENGTH + 1).replace(/\s?\S*$/, "") : asked;
  const user = await requireUser(q ? `/wants?q=${encodeURIComponent(q)}` : "/wants");
  const now = nowIso();
  const all = plainWants(user.id), long = all.length >= LONG_LIST;
  const editing = toId(one(sp.edit)), savedId = toId(one(sp.saved));
  // On a long list only the want that is open is looked at closely.
  const open = long ? editing ?? savedId ?? toId(one(sp.open)) : undefined, whom = long ? one(sp.for).slice(0, MAX_NOTE) : "";
  const bought = plainWants(user.id, true).filter((w) => !whom || w.note === whom);
  const wants = listWants(user.id, now, long ? all.filter((w) => w.id === open) : all);
  const shows = listShowsOnly({ upcoming: true, today: now });
  const since = editing || savedId ? [] : lookAtShows(user.id, now, one(sp.at));
  if (editing || savedId) noteWorthLater(user.id);
  // A want waits for exactly what it says. One with a slip would wait for ever, and one for another grade may be passed by.
  const answers = wantAnswers(wants.filter((w) => !w.match_count && !(w.show && showPhase(w.show, now) === "past")), now);
  const values = marketValues([...wants.flatMap((w) => w.matches), ...[...answers.values()].flatMap((a) => a.cards)].map((m) => m.id));
  const warmUp = all.length ? null : warmUpShow();
  // Nobody has it: then where did it turn up before?
  const seen = sightingsOf(user.id, wants.filter((w) => !w.match_count && !answers.get(w.id)?.count), now);
  const saved = wants.find((w) => w.id === savedId);
  const matters = (w: WantView) => w.match_count > 0 || w.id === editing || w.id === saved?.id || Boolean(answers.get(w.id)?.count || answers.get(w.id)?.slip);
  // What can be had now comes first.
  const listed = [...wants].sort((a, b) => Number(matters(b)) - Number(matters(a)));
  const waiting = listed.filter((w) => !matters(w)).length, out = waiting > FEW ? listed.length - waiting : listed.length;
  const row = (w: WantView) => (
    <li key={w.id} id={`want-${w.id}`}>
      <Panel padded={false} className="overflow-hidden">
        {w.id === saved?.id && (
          <Notice tone="success" quiet className="m-4 mb-0">
            <SayAloud at={`want-${w.id}`} text={`Saved: ${w.query}. ${standing(w, answers.get(w.id))}.`} />
            Saved. {w.paused ? "It is paused, so it sends no alerts." : "You will get an alert when a vendor adds another match."}
          </Notice>
        )}
        {w.id === editing ? (
          <div className="p-4 md:p-5">
            <h2 className="type-title mb-4 text-lg">Edit this want</h2>
            <WantForm shows={shows} want={w} query={q || w.query} />
          </div>
        ) : (
          <WantBody want={w} values={values} now={now} seen={seen.get(w)} answer={answers.get(w.id)} />
        )}
      </Panel>
    </li>
  );

  return (
    <div className="page max-w-4xl!">
      <PageHeader
        title="Want list"
        subtitle="When a vendor puts one of these in a case at a show, you get an alert with the booth number. Vendors are told how many people want a card, not who."
        actions={<Button href={ROUTES.alerts} variant="secondary" size="sm">Alerts</Button>}
      />
      {since.length > 0 && (
        <div id="gone" className="mb-8 scroll-mt-20 space-y-4">
          {since.map(({ show, cards, left, sets }) => (
            <Panel key={show.id} title="Gone since you last looked" data-gone>
              <p className="mb-2 leading-snug wrap-anywhere"><Link href={`/shows/${show.slug}`} className="font-bold underline decoration-2 underline-offset-4">{show.name}</Link>: {stillThere(left, sets, linesAt(wantLines(all, now, show.slug), show.id))}</p>
              <ul className="divide-y divide-line border-t border-line">
                {cards.slice(0, GONE).map((c, i) => <li key={i} className="py-2 leading-snug wrap-anywhere"><b>{c.title}</b> <span className="text-muted">· {c.why}</span></li>)}
              </ul>
              {cards.length > GONE && <p className="border-t border-line pt-2 text-muted">And {cards.length - GONE} more.</p>}
            </Panel>
          ))}
        </div>
      )}
      {!editing && (
        <Panel title="Add a want" className="mb-8">
          <Paste max={MAX_WANT_LENGTH} longest={MAX_WANT_LENGTH} limit={MAX_WANTS} room={Math.max(0, MAX_WANTS - all.length)} whoms={[...new Set(all.map((w) => w.note).filter(isWhom))]}>
            <WantForm key={q} shows={shows} query={q} />
          </Paste>
        </Panel>
      )}

      {all.length === 0 ? (
        <>
          <EmptyState title="Nothing on your list yet">
            Start with the card you always look for first. The name and the set are usually enough.
          </EmptyState>
          {warmUp && (
            <WarmUpInvite slug={warmUp.slug} showName={warmUp.name} played={(await tasteFor(user.id)).length > 0} className="mt-6">At the end there are wants to add with one tap.</WarmUpInvite>
          )}
        </>
      ) : (
        <div className="space-y-6">
          {!editing && <SendAlong wants={long ? all.map((w) => ({ ...w, show: w.show_id === null ? null : getShow(w.show_id) })) : wants} shows={shows} userId={user.id} now={now} />}
          {long && <WhomChips wants={all} whom={whom} />}
          <ul className="space-y-6 empty:hidden">{listed.slice(0, out).map(row)}</ul>
          {long && <LongList lines={wantLines(whom ? all.filter((w) => w.note === whom) : all, now, one(sp.at))} open={open} whom={whom} />}
          {out < listed.length && <More label={`Show the ${listed.length - out} that are not listed right now`}><ul className="space-y-6">{listed.slice(out).map(row)}</ul></More>}
        </div>
      )}
      {bought.length > 0 && <Bought wants={bought} />}
    </div>
  );
}

/** What they have by now, out of the way: a tap brings one back on the list. */
function Bought({ wants }: { wants: Want[] }) {
  return (
    <details className="mt-6 rounded-xl border border-line bg-surface px-4 py-1" data-bought-wants>
      <summary className="flex min-h-12 cursor-pointer items-center py-2 font-bold">Bought: {wants.length}</summary>
      <ul className="divide-y divide-line border-t border-line">
        {wants.map((w) => (
          <li key={w.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
            <span className="min-w-0 wrap-anywhere"><b>{w.query}</b>{w.note && <span className="block text-sm text-muted">{w.note}</span>}</span>
            <ActionForm action={changeWantAction.bind(null, w.id)} className="flex flex-wrap gap-2">
              <SubmitButton name="op" value="resume" variant="secondary" size="sm">Look for it again<span className="sr-only">: {w.query}</span></SubmitButton>
              <SubmitButton name="op" value="delete" variant="ghost" size="sm">Delete<span className="sr-only"> {w.query}</span></SubmitButton>
            </ActionForm>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** "Can't go? Send this along": what is out, and a few wants for a friend who goes. */
function SendAlong({ wants, shows, userId, now }: { wants: (Want & Pick<WantView, "show">)[]; shows: Show[]; userId: number; now: string }) {
  const out = alongNotes(userId, now), can = shows.length ? wants.filter((w) => !w.paused && !(w.show && showPhase(w.show, now) === "past")) : [];
  if (!out.length && !can.length) return null;
  return (
    <section id="along" aria-label="Sent along with a friend" className="scroll-mt-20 rounded-xl border border-line bg-surface px-4 py-1">
      {out.map((n, i) => (
        <p key={i} className="border-b border-line py-1 last:border-0">
          <Link href={`/shows/${n.slug}/along`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
            <span className="min-w-0 wrap-anywhere">
              {n.waiting ? `${n.to || "Your friend"} is waiting for a word from you` : n.to ? `${n.to} looks for ${plural(n.wants, "card")} for you` : n.quit ? "Your friend is not looking any more" : `A link for a friend, with ${plural(n.wants, "card")}`}: {n.show}
            </span>
          </Link>
        </p>
      ))}
      {can.length > 0 && (
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center py-2 font-bold">{out.length ? "Send others along with a friend" : "Can’t go? Send this along with a friend"}</summary>
          <ActionForm action={alongAction.bind(null, "send", 0, 0)} className="space-y-4 pb-4">
            <p>A friend who goes to the show looks for up to {MAX_ALONG} of these, and asks you before they get one. They see only the ones you tick.</p>
            <Select label="Which show?" name="show" options={shows.map((s) => ({ value: String(s.id), label: `${s.name}, ${formatDateRange(s.starts_on, s.ends_on)}` }))} />
            <fieldset>
              <legend className="font-bold">What should they look for?</legend>
              <div className="divide-y divide-line">{can.map((w) => <Checkbox key={w.id} name="want" value={String(w.id)} label={<span className="wrap-anywhere">{w.query}</span>} />)}</div>
            </fieldset>
            <SubmitButton pendingLabel="One moment…">Make a link for my friend</SubmitButton>
          </ActionForm>
        </details>
      )}
    </section>
  );
}

function WantForm({ shows, query, want }: { shows: Show[]; query: string; want?: WantView }) {
  // A want can still be limited to a show that has ended since.
  const options = want?.show && !shows.some((s) => s.id === want.show_id) ? [want.show, ...shows] : shows;
  return (
    <ActionForm action={saveWantAction.bind(null, want?.id ?? null)} className="grid gap-4 md:grid-cols-3">
      <Input
        label="What are you looking for?" name="query" defaultValue={query} required maxLength={MAX_WANT_LENGTH} autoComplete="off"
        placeholder="charizard base set" hint="Works like search: every word has to be on the card, and nicknames count. Fewer words find more." className="md:col-span-3"
      />
      {!want && <p className="-my-2 md:col-span-3"><button type="button" data-paste-list="" className="inline-flex min-h-11 items-center text-left font-bold underline decoration-2 underline-offset-4">Have a list? Paste it</button></p>}
      <details className="md:col-span-3" open={Boolean(want && (want.form !== "any" || want.min_grade || want.show_id || want.note || want.copies > 1)) || undefined}>
        <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-2 underline-offset-4">Only graded, only raw, only one show, or a note</summary>
        <div className="grid gap-4 pt-2 md:grid-cols-3">
          <Select
            label="Graded or raw" name="form" defaultValue={want?.form ?? "any"}
            options={[{ value: "any", label: "Either" }, { value: "graded", label: "Graded only" }, { value: "raw", label: "Raw only" }]}
          />
          <Select
            label="Minimum grade" optional name="min_grade" defaultValue={want?.min_grade ? String(want.min_grade) : ""} hint="Finds graded cards only."
            options={[{ value: "", label: "No minimum" }, ...GRADES.map((g) => ({ value: g, label: g === "10" ? "10" : `${g} or better` }))]}
          />
          <Select
            label="Show" optional name="show" defaultValue={want?.show_id ? String(want.show_id) : ""}
            options={[{ value: "", label: "Any show" }, ...options.map((s) => ({ value: String(s.id), label: s.name }))]}
          />
          {want && want.copies > 1 && <Input label="How many you still need" name="copies" type="number" min={1} max={MAX_COPIES} inputMode="numeric" defaultValue={String(want.copies)} className="md:col-span-3" />}
          <Input label="For whom, or a note" optional name="note" defaultValue={want?.note} maxLength={MAX_NOTE} autoComplete="off" hint="Only you see it, here and on your walk." className="md:col-span-3" />
        </div>
      </details>
      <div className="flex flex-wrap gap-3 md:col-span-3">
        <SubmitButton pendingLabel="Saving…">{want ? "Save changes" : "Add to my wants"}</SubmitButton>
        {want && <Button href={`/wants#want-${want.id}`} variant="secondary">Cancel</Button>}
      </div>
    </ActionForm>
  );
}

/** Cards that are gone from a show and named. */
const GONE = 12;
/** Where a want stands, in a line. "Not listed" is said only when that is so. */
function standing(want: WantView, answer?: WantAnswer): string {
  const here = want.match_count - want.home_count;
  if (want.match_count && !here) return "Listed, but not brought to the show";
  if (here) return `${plural(here, "match", "matches")} right now${want.matches.length === want.match_count && want.matches.every((m) => m.intent === "pc" || m.location === "off_site") ? ", not for sale" : ""}${want.home_count ? `. ${want.home_count} more listed, but not brought` : ""}`;
  if (answer?.slip) return "One word may be a slip";
  if (answer?.count) return `Listed, but not as “${answer.not}”${answer.home ? ", and not brought to the show" : ""}`;
  return want.show ? "Not listed at this show right now" : "Not listed at any show right now";
}

function WantBody({ want, values, now, seen, answer }: { want: WantView; values: MarketValues; now: string; seen?: Sighting; answer?: WantAnswer }) {
  const kind = want.min_grade ? `Graded ${want.min_grade}${want.min_grade < 10 ? " or better" : ""}` : { any: "", graded: "Graded only", raw: "Raw only" }[want.form];
  const over = want.show !== null && showPhase(want.show, now) === "past";
  const groups = new Map<number, GlobalCaseEntry[]>(), holds = myHolds(want.user_id), several = copiesShown(want.matches);
  for (const m of want.matches) groups.set(m.show_id, [...(groups.get(m.show_id) ?? []), m]);
  const hidden = want.match_count - want.matches.length;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 p-4">
        <div className="min-w-0">
          <h2 className="type-title text-xl wrap-anywhere">{want.query}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            {want.paused === 1 && <Badge tone="reserved">Paused, no alerts</Badge>}
            <span>{[kind, want.show ? `Only at ${want.show.name}` : "Any show"].filter(Boolean).join(" · ")}</span>
          </p>
          {want.note && <p className="mt-1 wrap-anywhere">{noteSaid(want.note)}</p>}
          {want.copies > 1 && <p className="mt-1">You need {want.copies} of them.</p>}
          <p className="mt-2 font-bold">
            {over ? "That show is over. Edit this to look at other shows." : standing(want, answer)}
          </p>
          {rookieUnsaid(want.query, want.matches.map((m) => `${m.name} ${m.set_name} ${m.variant}`)) && <p className="mt-1" data-rookie>{want.match_count === 1 ? "The card does" : "These cards do"} not say rookie. Ask the vendor if it is one.</p>}
          {answer && answer.unknown.length > 0 && !answer.slip && <p className="mt-1 wrap-anywhere" data-unknown>No card at a show says {answer.unknown.map((w) => `“${w}”`).join(" or ")}. Is that spelled right?</p>}
          {answer?.slip && (
            <p className="mt-1">
              Did you mean <Link href={`/wants?edit=${want.id}&q=${encodeURIComponent(answer.slip)}#want-${want.id}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{properLabel(answer.slip)}</Link>?{answer.count > 0 && ` ${answer.count === 1 ? "That one is" : `${answer.count} of those are`} listed${answer.not && `, but not as “${answer.not}”`}.`}
            </p>
          )}
        </div>
        <ActionForm action={changeWantAction.bind(null, want.id)} className="flex flex-wrap gap-2">
          <SubmitButton name="op" value={want.paused ? "resume" : "pause"} variant="secondary" size="sm">
            {want.paused ? "Resume" : "Pause"}<span className="sr-only"> alerts for {want.query}</span>
          </SubmitButton>
          <Button href={`/wants?edit=${want.id}#want-${want.id}`} variant="secondary" size="sm">Edit<span className="sr-only"> {want.query}</span></Button>
          <SubmitButton name="op" value="delete" variant="ghost" size="sm">Delete<span className="sr-only"> {want.query}</span></SubmitButton>
        </ActionForm>
      </div>
      {seen && !over && <SightingNote sighting={seen} wantId={want.id} q={want.query} canAsk={!want.paused} className="border-t border-line p-4" />}
      {[...groups.values()].map((entries, i) => {
        // Every show with a match is named; the cards are out for the one that comes first.
        const s = entries[0], first = i === 0 ? FIRST : 0, rest = entries.length - first;
        return (
          <section key={s.show_id} aria-label={`Matches for ${want.query} at ${s.show_name}`} className="border-t border-line">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-sunken px-4 py-2 text-sm">
              <Link href={`/shows/${s.show_slug}`} className="inline-flex min-h-9 items-center font-bold underline underline-offset-4">{s.show_name}</Link>
              <PhasePill phase={showPhase(s, now)} />
              <span className="text-muted">{formatDateRange(s.starts_on, s.ends_on)}</span>
            </div>
            {setWords(want.query, ...entries) && <p className="px-4 pt-3 wrap-anywhere" data-set-unsaid>{setWords(want.query, ...entries)}</p>}
            {showPhase(s, now) === "live" && !over && <CopiesLine count={copiesFound(entries, want.user_id)} slug={s.show_slug} className="m-3" />}
            {first > 0 && <Matches several={several} holds={holds} entries={entries.slice(0, first)} values={values} />}
            {rest > 0 && (
              <details className="border-t border-line">
                <summary className="min-h-11 cursor-pointer px-4 py-2.5 font-bold">{first ? `Show ${rest} more at this show` : `Show ${plural(rest, "match", "matches")}`}</summary>
                <Matches several={several} holds={holds} entries={entries.slice(first)} values={values} />
              </details>
            )}
          </section>
        );
      })}
      {answer && answer.cards.length > 0 && (
        <section aria-label={`Listed cards close to ${want.query}`} className="border-t border-line" data-near>
          <ul className="divide-y divide-line">
            {answer.cards.map((e) => (
              <li key={e.show_card_id}>
                <CardRow card={e} value={values[e.id]} location={e.location} status={e.status} mine={holds.get(e.show_card_id)} vendor_name={e.vendor_name} booth={e.booth} href={`/shows/${e.show_slug}/cards/${e.show_card_id}`} />
                <p className="-mt-1 px-4 pb-2 text-sm text-muted">{e.show_name}, {formatDateRange(e.starts_on, e.ends_on)}</p>
              </li>
            ))}
          </ul>
          {answer.count > answer.cards.length && <p className="border-t border-line p-4 text-sm text-muted">And {answer.count - answer.cards.length} more.</p>}
        </section>
      )}
      {hidden > 0 && (
        <p className="border-t border-line p-4 text-sm text-muted">
          {plural(hidden, "more match", "more matches")} not listed here. Add a word, like the set or the number, to narrow it down.
        </p>
      )}
    </>
  );
}

function Matches({ entries, values, holds, several }: { several: ReturnType<typeof copiesShown>; holds: ReadonlyMap<number, MyHold>; entries: GlobalCaseEntry[]; values: MarketValues }) {
  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.show_card_id}>
          <CardRow
            card={e} value={values[e.id]} location={e.location} status={e.status} mine={holds.get(e.show_card_id)} vendor_name={e.vendor_name} booth={e.booth} copies={copiesSay(several.get(e.show_card_id))}
            href={`/shows/${e.show_slug}/cards/${e.show_card_id}`}
          />
        </li>
      ))}
    </ul>
  );
}

export default withWord(WantsPage);
