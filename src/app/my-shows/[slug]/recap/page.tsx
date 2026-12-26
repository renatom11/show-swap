import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { cardGradeLine, cardSetLine, formatDateRange, plural } from "@/components/format";
import { CardFace } from "@/components/CardFace";
import { BringList, BroughtNotice } from "@/components/shopping/BringList";
import { Button, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MIN_ASKERS, tradedFor, closeCalls, getRegistration, getShowBySlug, shoppingList, showRecap, type Crowd, type Recap, type RecapLine } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { closeText } from "@/lib/got-away/words";
import type { CaseEntry } from "@/lib/types";
import { one } from "../../../_lib/form";
import { toId, type RouteProps } from "../../../cards/_lib/options";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `How ${show.name} went` : "Show not found" };
}

const and = (parts: string[]) => (parts.length < 3 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/** "13 people searched for it and 1 asked you to hold it". Empty when nothing is known. */
function crowdText(c: Crowd, them = "it"): string {
  const said: [number, string][] = [
    [c.searches, `searched for ${them}`], [c.holds, `asked you to hold ${them}`], [c.stamps, `came for ${them === "it" ? "its" : "their"} stamp`],
  ];
  const parts = said.filter(([n]) => n > 0).map(([n, what], i) => `${i ? n : plural(n, "person", "people")} ${what}`);
  if (c.lists) parts.push(`${them === "it" ? "it" : "they"} came up ${c.lists === 1 ? "once" : `${c.lists} times`} on a list at your table`);
  return and(parts);
}

/** Two or three sentences somebody can read with their shoes off. */
function story(r: Recap): string[] {
  const live = r.phase === "live";
  const out: string[] = [];
  const went = [r.sold && `${plural(r.sold, "card")} sold`, r.traded && (r.sold ? `${r.traded} traded` : `${plural(r.traded, "card")} traded`)].filter(Boolean) as string[];
  out.push(went.length ? `You ${live ? "have " : ""}marked ${and(went)}.` : `You ${live ? "haven’t" : "didn’t"} mark${live ? "ed" : ""} anything sold or traded, so this can only tell you what people asked about.`);
  const known = r.gone.filter((g) => crowdText(g));
  if (known.length && !r.goneMore) {
    out.push(known.length === r.gone.length ? (r.gone.length === 1 ? "It was asked about here." : "Every one of them was asked about here.")
      : `As far as ShowSwap knows, ${known.length} of those ${r.gone.length} ${known.length === 1 ? "was" : "were"} asked about here.`);
  }
  const [top] = r.drew;
  if (top) out.push(`Of what you still have, ${top.cards > 1 ? `your ${top.cards} ${top.card.name} cards` : `the ${top.card.name}`} drew the most: ${lower(crowdText(top, top.cards > 1 ? "them" : "it"))}.`);
  if (r.missed.length) out.push(`${r.missed[0].people} people searched for ${r.missed[0].category} cards, and you had none.`);
  return out;
}
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

async function RecapPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/recap`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const reg = getRegistration(user.id, show.id);
  if (!reg || showPhase(show) === "upcoming") redirect(`/my-shows/${show.slug}`);
  const sp = await searchParams;
  const r = showRecap(user.id, show.id), came = tradedFor(user.id, r.gone.filter((g) => g.card.status === "traded").map((g) => g.card.id));
  const live = r.phase === "live", close = closeCalls(user.id, show, reg.id);
  const wanted = one(sp.for);
  const list = shoppingList(user.id, show.id, wanted ? getShowBySlug(wanted)?.id : undefined);
  const href = (c: CaseEntry) => `/shows/${show.slug}/cards/${c.show_card_id}`;

  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader title={live ? "How it’s going so far" : "How it went"} subtitle={`${show.name}, ${formatDateRange(show.starts_on, show.ends_on)}`} />
      <BroughtNotice userId={user.id} cardId={toId(one(sp.brought))} told={toId(one(sp.told)) ?? 0} next={list.next} />
      <p className="text-lg leading-relaxed md:text-xl md:leading-relaxed">{story(r).join(" ")}</p>
      {close.length > 0 && <p className="mt-3">{closeText(close)}</p>}
      {!live && Boolean(reg.partial) && (
        <p className="mt-3" data-import>Your case listed only some of your cards. <Link href={list.next ? `/cards/import?show=${list.next.slug}` : "/cards/import"} className="font-bold underline underline-offset-4">Bring in all of them for next time</Link></p>
      )}
      <p className="mt-2"><Link href={`/shows/${show.slug}/day?side=table`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Your day behind the table, as a picture</Link></p>

      {r.gone.length > 0 && (
        <Part title="What went" more={r.goneMore}>
          {r.gone.map((g) => <Row key={g.card.show_card_id} card={g.card} href={href(g.card)} note={`${g.card.status === "sold" ? "Sold" : came.has(g.card.id) ? `Traded for ${came.get(g.card.id)}` : "Traded"}. ${sentence(g) || "No hold, and no list at your table."}`} />)}
        </Part>
      )}
      {r.drew.length > 0 && (
        <Part title="Drew people, and still yours" more={r.drewMore}>
          {r.drew.map((d) => <Row key={d.card.show_card_id} card={d.card} count={d.cards} href={href(d.card)} note={sentence(d)} />)}
        </Part>
      )}
      {r.quiet.length > 0 && (
        <Part
          title={live ? "Quiet so far" : "Sat there"} more={r.quietMore}
          intro={`No hold, no list at your table${r.searchesKept ? `, and fewer than ${MIN_ASKERS} people searched for them` : ""}. ShowSwap can’t see who stopped to look, so you know better than this page. Highest market value first.`}
        >
          {r.quiet.map((c) => <Row key={c.show_card_id} card={c} href={href(c)} />)}
        </Part>
      )}
      {r.missed.length > 0 && (
        <section className="mt-8">
          <h2 className="type-title text-xl">Asked for, and you had none</h2>
          <p className="mt-1">{and(r.missed.map((m) => `${m.category} (${m.people} people)`))}. <Link href={`/my-shows/${show.slug}/asks`} className="font-bold underline underline-offset-4">See the cards they named</Link></p>
        </section>
      )}

      <section className="mt-10 border-t-2 border-ink pt-6">
        <h2 className="type-title text-xl md:text-2xl">{list.next ? `Next: ${list.next.name}` : "Next show"}</h2>
        {!list.next ? (
          <>
            <p className="mt-1 mb-4 text-muted">You are not signed up for a later show. Once you are, this page tells you what its crowd is after.</p>
            <Button href="/my-shows" variant="secondary">See shows you can join</Button>
          </>
        ) : (
          <>
            <p className="mt-1 mb-4 text-muted">
              {formatDateRange(list.next.starts_on, list.next.ends_on)}.{" "}
              {list.bring.length ? "You own cards people there are after, and no case there has one." : "Nothing you have at home is asked for there right now."}
              {list.buy.length > 0 && ` This room has ${plural(list.buy.length, "card")} its crowd wants.`}
            </p>
            {list.bring.length > 0 && <BringList finds={list.bring.slice(0, 3)} room={show} next={list.next} page="recap" />}
            <Button href={`/my-shows/${show.slug}/buy?for=${list.next.slug}`} className="mt-4">{live ? "Open the shopping list" : "See the whole list"}</Button>
          </>
        )}
      </section>
      <p className="mt-8 text-sm text-muted">
        Only you can see this. It knows what you marked, holds, stamps, lists shown at your table, questions and walks by at least {MIN_ASKERS} people, and searches{r.searchesKept ? ` by at least ${MIN_ASKERS} people` : ". Searches at this show have been deleted by now"}. It doesn’t know what anybody paid.
      </p>
    </div>
  );
}

function sentence(l: RecapLine): string {
  const text = crowdText(l, l.cards > 1 ? "them" : "it");
  return text && `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

function Part({ title, intro, more, children }: { title: string; intro?: string; more: number; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="type-title text-xl">{title}</h2>
      {intro && <p className="mt-1 text-sm text-muted">{intro}</p>}
      <ul className="mt-2 divide-y divide-line">{children}</ul>
      {more > 0 && <p className="mt-1 text-sm text-muted">And {more} more.</p>}
    </section>
  );
}

function Row({ card, count = 1, href, note }: { card: CaseEntry; count?: number; href: string; note?: string }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="w-9 shrink-0"><CardFace card={card} compact /></div>
      <div className="min-w-0 flex-1">
        <Link href={href} className="font-bold underline-offset-4 wrap-anywhere hover:underline">{card.name}</Link>
        <p className="text-sm text-muted">{count > 1 ? `${count} of yours from ${card.set_name || "the same set"}` : [cardGradeLine(card), cardSetLine(card)].filter(Boolean).join(" · ")}</p>
        {note && <p className="text-sm">{note}</p>}
      </div>
    </li>
  );
}

export default withWordAlong(RecapPage);
