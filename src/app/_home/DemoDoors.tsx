// Only on the demo site: walk through a show day as one of its people (src/lib/demo/story.ts). The password is never on the page. Whoever
// shares the demo gives it out.
import Link from "@/components/Link";
import { Button } from "@/components/ui";
import { ROUTES } from "@/components/routes";
import { demoDoor, isDemoSite, usableDemoPassword } from "@/lib/demo/site";
import { startOf, STORIES, storyFor } from "@/lib/demo/story";

export function DemoDoors({ slug, user = null }: { /** The show that is on. */ slug: string | null; user?: { name: string; email: string } | null }) {
  if (!isDemoSite()) return null;
  const show = slug ? `/shows/${slug}` : ROUTES.shows;
  const open = usableDemoPassword(process.env.DEMO_PASSWORD);
  const look = <Link href={show} prefetch={false} className="font-bold text-ink underline underline-offset-4">look through the show</Link>;
  return (
    <section aria-labelledby="demo-doors" className="border-b border-line bg-surface">
      <div className="page-x flex flex-col gap-x-10 gap-y-4 py-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <h2 id="demo-doors" className="type-title text-xl">{open ? "A show day in two minutes. Who are you?" : "This is a demo of a show day."}</h2>
          <p className="mt-1 text-muted">
            {!open ? "The show is open to look through. To stand behind a table, make an account with any name and join the show."
              : user ? "Five pages each, with a line on every page that says what to look at."
              : <>Five pages of this demo, with a line on each that says what to look at. You need the password from whoever sent you the link. Without it you can still {look}.</>}
          </p>
          {open && user && !storyFor(user.email) && <p className="mt-1 text-muted">You are signed in as <b className="text-ink wrap-anywhere">{user.name}</b>. The stories use made-up accounts, so you would be signed out of yours. You are asked first.</p>}
        </div>
        <div className="flex flex-wrap gap-3">
          {open ? STORIES.map((s) => (
            <Button key={s.key} href={demoDoor(s.key)?.email === user?.email ? startOf(s) : `${ROUTES.signIn}?${new URLSearchParams({ as: s.key, next: startOf(s) })}`} prefetch={false}>{s.label}</Button>
          )) : (
            <>
              <Button href={show} prefetch={false}>Look through the show</Button>
              {!user && <Button href={`${ROUTES.signUp}?next=${ROUTES.myShows}`} variant="secondary" prefetch={false}>Make an account</Button>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
