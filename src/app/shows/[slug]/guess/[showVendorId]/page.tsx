// "Guess the grade" at one table: where the code on its sign leads. The address names the table and never a card, so the sign stays when the slab
// under the note is another one, and nothing of what is sent before a guess says what the label does.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { myGuesses, toldOf } from "@/app/_lib/eye";
import { toId } from "@/app/cards/_lib/options";
import { GuessGame } from "@/components/guess/GuessGame";
import Link from "@/components/Link";
import { Button, EmptyState } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { answerTo, getShowBySlug, tableToGuess } from "@/lib/data";
import { showPhase } from "@/lib/format";

type Props = { params: Promise<{ slug: string; showVendorId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export const metadata: Metadata = { title: "Guess the grade", robots: { index: false } };

async function GuessTablePage({ params, searchParams }: Props) {
  const { slug, showVendorId } = await params, show = getShowBySlug(slug), id = toId(showVendorId);
  if (!show || !id) notFound();
  const user = await getCurrentUser(), table = tableToGuess(show, id, user?.id ?? null);
  if (!table) notFound();
  const base = `/shows/${show.slug}`, here = `${base}/guess/${table.id}`, mine = await myGuesses(user), k = (await searchParams).k;
  const done = new Map(mine.map((g) => [g.key, g])), open = table.slabs.filter((s) => !done.has(s.key));
  // Not the way to their case: there the same slab stands with its grade.
  const slab = table.slabs.find((s) => s.key === k) ?? (table.slabs.length === 1 ? table.slabs[0] : open.length === 0 ? table.slabs[0] : null);
  // The one they guessed here before the note came off, or before the show ended.
  const earlier = table.slabs.length ? [] : mine.filter((g) => g.table === table.id).map(answerTo);
  const at = [table.vendor, table.booth && `booth ${table.booth}`].filter(Boolean).join(", ");
  return (
    <div className="page max-w-2xl!">
      <p className="mb-1 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4 wrap-anywhere">{show.name}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Guess the grade</h1>
      <p className="mt-1 mb-4 font-semibold wrap-anywhere">{at}</p>
      {table.own ? (
        <EmptyState title="This is your own table" action={<Button href={`/my-shows/${show.slug}/guess`}>Your covered slabs</Button>}>Visitors see the grades to pick from here. You know the answers.</EmptyState>
      ) : table.slabs.length === 0 ? (
        <EmptyState title={showPhase(show) === "past" ? "This show is over" : "No covered slab here right now"} action={<Button href={showPhase(show) === "live" ? `${base}/guess` : base}>{showPhase(show) === "live" ? "Tables that have one" : "Back to the show"}</Button>}>
          {earlier.length ? earlier.map((a) => <p key={a.key}>{a.label}. You said {a.said}.</p>) : "The vendor covers the label of a slab, and you say what is under the note."}
        </EmptyState>
      ) : slab ? (
        <GuessGame
          key={slab.key} who={user?.id ?? 0} slug={show.slug} table={table.id} slab={slab} before={done.has(slab.key) ? toldOf(user, show, mine, done.get(slab.key)!) : null}
          all={table.slabs.length > 1 ? { href: here, n: table.slabs.length } : null}
        />
      ) : (
        <section aria-label="Slabs with a covered label">
          <p className="mb-3 text-lg">Which one are you looking at?</p>
          <ul className="space-y-3">
            {table.slabs.map((s) => (
              <li key={s.key}>
                <Link href={`${here}?k=${s.key}`} prefetch={false} className="flex min-h-16 items-center justify-between gap-3 rounded-xl border-2 border-line-strong bg-surface px-4 py-3 hover:border-ink">
                  <span className="min-w-0 leading-snug wrap-anywhere"><b className="block text-lg">{s.name}</b><span className="text-muted">{[s.company, s.line].filter(Boolean).join(" · ")}</span></span>
                  <span className="shrink-0 text-sm font-bold">{done.has(s.key) ? "Guessed" : <span aria-hidden="true">→</span>}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default withWord(GuessTablePage);
