import Link from "@/components/Link";
import { Panel } from "@/components/ui";
import type { Choice, Worth, WorthFind } from "@/lib/data";
import type { Show } from "@/lib/types";
import { haul } from "@/lib/worth/words";

/** Named under each show; the rest are counted. */
const NAMED = 3;

function Only({ show, finds, lead }: { show: Show; finds: readonly WorthFind[]; lead: string }) {
  if (!finds.length) return null;
  return (
    <p className="mt-2">
      {lead}{" "}
      {finds.slice(0, NAMED).map((f, i) => (
        <span key={f.key}>
          {i > 0 && "; "}
          <Link href={`/shows/${show.slug}/cards/${f.show_card_id}`} className="font-bold underline underline-offset-4">{f.title}</Link>
        </span>
      ))}
      {finds.length > NAMED && `; and ${finds.length - NAMED} more`}.
    </p>
  );
}

/** Two shows in one month: which one, and what they would miss at the other. */
export function WhichShow({ choice, worth }: { choice: Choice<Show>; worth: Worth }) {
  const { kind, first, second, firstOnly, secondOnly, early } = choice;
  const has = (s: Show) => haul(worth.shows.get(s.id)!.facts);
  const title = kind === "going" ? `You’re going to ${first.name}` : kind === "close" ? "Close between two" : `If you go to one, ${first.name}`;
  return (
    <Panel as="section" title={title} className="mt-6 max-w-3xl">
      {kind === "going" ? (
        <Only show={second} finds={secondOnly} lead={`${second.name} would add`} />
      ) : (
        <>
          {kind === "close" && <p>{first.name} has {has(first)}. {second.name} has {has(second)}.</p>}
          <Only show={first} finds={firstOnly} lead={`Only ${first.name} has`} />
          <Only show={second} finds={secondOnly} lead={`Only ${second.name} has`} />
          {!secondOnly.length && <p className="mt-2">Everything {second.name} has for you is at {first.name} too.</p>}
        </>
      )}
      {early && <p className="mt-2 text-sm text-muted">Few vendors have posted at one of them, so this can still turn around.</p>}
    </Panel>
  );
}
