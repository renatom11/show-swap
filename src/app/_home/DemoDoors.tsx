// Only on the demo site: look around as one of its people. The password is never on the page. Whoever shares the demo gives it out.
import Link from "@/components/Link";
import { Button } from "@/components/ui";
import { ROUTES } from "@/components/routes";
import { UPCOMING_SLUG, usableDemoPassword } from "@/lib/demo/site";

export function DemoDoors({ slug }: { /** The show that is on. */ slug: string | null }) {
  const show = slug ? `/shows/${slug}` : ROUTES.shows;
  const open = usableDemoPassword(process.env.DEMO_PASSWORD);
  const signIn = (as: string, next: string) => `${ROUTES.signIn}?${new URLSearchParams({ as, next })}`;
  return (
    <section aria-labelledby="demo-doors" className="border-b border-line bg-surface">
      <div className="page-x flex flex-col gap-x-10 gap-y-4 py-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <h2 id="demo-doors" className="type-title text-xl">This is a demo. Try it from either side of the table.</h2>
          <p className="mt-1 text-muted">
            {open
              ? <>You need the demo password from whoever sent you the link. Without it you can still <Link href={show} prefetch={false} className="font-bold text-ink underline underline-offset-4">look through the show</Link>.</>
              : "The show is open to look through. To stand behind a table, make an account with any name and join the show."}
          </p>
          {open && <p><Link href={signIn("vendor", `/my-shows/${UPCOMING_SLUG}/before`)} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Or see the hour before the doors open</Link></p>}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button href={open ? signIn("vendor", slug ? `/my-shows/${slug}` : ROUTES.myShows) : `${ROUTES.signUp}?next=${ROUTES.myShows}`} prefetch={false}>As a vendor</Button>
          <Button href={open ? signIn("collector", "/") : show} variant="secondary" prefetch={false}>As a collector</Button>
        </div>
      </div>
    </section>
  );
}
