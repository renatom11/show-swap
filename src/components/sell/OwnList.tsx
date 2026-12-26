import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";

/** For whoever has their cards written down: straight to the field for a list, for somebody new by way of an account. */
export function OwnList({ slug, signedIn }: { slug: string; signedIn: boolean }) {
  const field = `/cards/import?sell=${slug}`;
  return (
    <p className="mt-6 max-w-2xl leading-snug" data-own-list>
      Did you write your cards down, on paper or on your phone?{!signedIn && " With a free account you can put the whole list in."}<br />
      <Link href={signedIn ? field : `${ROUTES.signUp}?next=${encodeURIComponent(field)}`} className="inline-flex min-h-11 items-center text-left font-bold underline decoration-2 underline-offset-4">Put your list in</Link>
    </p>
  );
}
