import type { Metadata } from "next";
import Link from "@/components/Link";
import { WaitingStamps } from "@/app/shows/[slug]/trail/WaitingStamps";
import { cardGradeLine, formatDateRange, plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { Stamp, postmark } from "@/components/trail/Stamp";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { seenInPerson, type Stamp as StampRow } from "@/lib/data";

export const metadata: Metadata = { title: "Seen in person" };

async function SeenPage() {
  const user = await requireUser(ROUTES.seen);
  const stamps = seenInPerson(user.id);
  const shows = new Map<string, StampRow[]>();
  for (const s of stamps) {
    const key = s.show_id ? String(s.show_id) : s.show_name;
    shows.set(key, [...(shows.get(key) ?? []), s]);
  }
  // The same card at two shows is two stamps and one card.
  const cards = new Set(stamps.map((s) => s.card_id ?? `gone-${s.id}`)).size;
  return (
    <div className="page max-w-4xl!">
      <PageHeader
        title="Seen in person"
        subtitle={stamps.length ? `You have stood in front of ${plural(cards, "card")} that ${cards === 1 ? "was" : "were"} not for sale, at ${plural(shows.size, "show")}. Only you can see this page.` : "The cards you have stood in front of. Only you can see this page."}
      />
      <WaitingStamps signedIn here={ROUTES.seen} />
      {stamps.length === 0 ? (
        <EmptyState title="Nothing here yet" action={<Button href={ROUTES.shows}>Find a show</Button>}>
          At a show, open “Cards just to see” and go to a card its owner will not sell. They have a stamp for you, and it is kept here for good.
        </EmptyState>
      ) : (
        <div className="space-y-10">
          {[...shows].map(([key, list]) => {
            const first = list[0];
            return (
              <section key={key} aria-labelledby={`show-${first.id}`}>
                <h2 id={`show-${first.id}`} className="type-title text-xl wrap-anywhere">
                  {first.show_slug ? <Link href={`/shows/${first.show_slug}/trail/stamps`} className="underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">{first.show_name}</Link> : first.show_name}
                </h2>
                <p className="text-sm text-muted">{first.starts_on && first.ends_on ? formatDateRange(first.starts_on, first.ends_on) : `${postmark(first).day}, ${postmark(first).year}`}</p>
                <ul className="mt-4 grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-4 md:grid-cols-5">
                  {list.map((s) => (
                    <li key={s.id} className="min-w-0">
                      <Stamp card={s} postmark={postmark(s)} />
                      <p className="mt-2 leading-tight font-bold wrap-anywhere">
                        {s.show_slug && s.show_card_id ? <Link href={`/shows/${s.show_slug}/cards/${s.show_card_id}`} className="underline-offset-4 hover:underline">{s.name}</Link> : s.name}
                      </p>
                      <p className="mt-0.5 text-sm leading-snug text-muted wrap-anywhere">{[cardGradeLine(s), s.vendor_name].filter(Boolean).join(" · ")}</p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default withWord(SeenPage);
