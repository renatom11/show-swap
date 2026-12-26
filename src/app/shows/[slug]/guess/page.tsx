// "Guess the grade": the tables that have a slab with its label covered, and what somebody's guesses say about their eye.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { myGuesses } from "@/app/_lib/eye";
import { BoothTag } from "@/components/BoothTag";
import { plural } from "@/components/format";
import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState, Panel } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug, guessTables } from "@/lib/data";
import { eyeWords } from "@/lib/guess/eye";

type Props = { params: Promise<{ slug: string }> };
export const metadata: Metadata = { title: "Guess the grade", robots: { index: false } };

async function GuessPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser(), mine = await myGuesses(user), done = new Set(mine.map((g) => g.key)), base = `/shows/${show.slug}`;
  const tables = guessTables(show, new Date(), undefined, user?.id ?? null).filter((t) => t.owner !== user?.id).map((t) => ({ ...t, left: t.keys.filter((k) => !done.has(k)).length }));
  return (
    <div className="page max-w-2xl!">
      <p className="mb-1 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4 wrap-anywhere">{show.name}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Guess the grade</h1>
      <p className="mt-2 mb-5 text-lg leading-snug text-muted">These tables have a slab with a note over its label. Go there, look at the card, and say what is under the note.</p>
      {mine.length > 0 && (
        <Panel title="Your eye" className="mb-5">
          <p className="-mt-2 text-lg leading-snug">{eyeWords(mine)}</p>
          <p className="mt-1 text-sm text-muted">Only you see this.{!user && <> It is on this phone. <Link href={`${ROUTES.signUp}?next=${encodeURIComponent(`${base}/guess`)}`} className="font-bold underline underline-offset-4">Sign up to keep it</Link>.</>}</p>
        </Panel>
      )}
      {tables.length ? (
        <ul className="space-y-3">
          {tables.map((t) => (
            <li key={t.id}>
              <Link href={`${base}/guess/${t.id}`} prefetch={false} className="flex min-h-16 items-center gap-4 rounded-xl border border-line-strong bg-surface px-4 py-3 hover:border-ink">
                <BoothTag booth={t.booth} />
                <span className="min-w-0 flex-1 leading-snug wrap-anywhere"><b className="block text-lg">{t.vendor}</b><span className="text-muted">{t.left ? plural(t.left, "covered slab") : "You have guessed here"}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No covered slab right now" action={<Button href={base}>Back to the show</Button>}>Vendors cover one while the doors are open.</EmptyState>}
    </div>
  );
}

export default withWord(GuessPage);
