import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";
import { FullFace } from "@/components/signs/Sign";
import { Button } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { doorsNow, homeHall, homeShowFor, homeShows, listMyShows, onlyVisits } from "@/lib/data";
import { isDemoSite } from "@/lib/demo/site";
import { showPhase } from "@/lib/format";
import { ask } from "@/lib/home/scene";
import { siteOrigin } from "@/lib/origin";
import { AskTheHall } from "./_home/AskTheHall";
import { DemoDoors } from "./_home/DemoDoors";
import { HomeShow } from "./_home/HomeShow";
import { ListWalk } from "./_home/ListWalk";
import { ShowList } from "./_home/ShowList";
import { SpareLine } from "./_home/SpareLine";
import { TryFile } from "./_home/TryFile";
import { one } from "./_lib/form";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TITLE = "“Do you have this card?” Ask the whole show at once";
const DESCRIPTION =
  "Search every table at a card show, even what is behind the case, and get the booth to walk to. Vendors bring their collection in once. No prices: that is what the table is for.";

/** How the link looks in a message. The picture is a file in public/, because drawing one on the server would cost more than the page. */
export async function generateMetadata(): Promise<Metadata> {
  const origin = siteOrigin(await headers());
  const image = { url: "/og.png", width: 1200, height: 630, alt: "A card show hall from above. One table is lit, and a line leads to it from the door." };
  return {
    title: { absolute: `ShowSwap: ${TITLE}` },
    description: DESCRIPTION,
    ...(origin && {
      metadataBase: new URL(origin),
      alternates: { canonical: "/" },
      openGraph: { type: "website", siteName: "ShowSwap", title: TITLE, description: DESCRIPTION, url: "/", images: [image] },
      twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [image] },
    }),
  };
}

function Person({ title, yes, children, action, show, try: trial }: { title: string; /** The one thing that makes them say yes. */ yes: string; children: ReactNode; action: ReactNode; show: ReactNode; /** The picture beside the words. On a phone only where it is something to try. */ try?: boolean }) {
  return (
    <section className="grid items-start gap-x-14 gap-y-6 border-t-2 border-ink pt-6 pb-10 md:grid-cols-[1fr_1.15fr] md:pt-8 md:pb-20">
      <div>
        <p className="type-title text-xl">{title}</p>
        <h2 className="type-display mt-1.5 text-[min(1.875rem,12vw)] md:text-4xl">{yes}</h2>
        <div className="mt-4 max-w-prose space-y-3 text-lg leading-relaxed">{children}</div>
        <div className="mt-6 flex flex-wrap gap-3">{action}</div>
      </div>
      <div className={cx("min-w-0", !trial && "max-md:hidden")}>{show}</div>
    </section>
  );
}

/** For somebody with an attic full of cards: the one show that is on, or else the choice of all of them. */
function FoundLine() {
  const shows = homeShows(), live = shows.filter((s) => showPhase(s) === "live"), doors = live.length === 1 ? doorsNow(live[0]) : null;
  if (!shows.length) return null;
  const box = live.length === 1 && !(doors?.state === "closed" && doors.day >= live[0].ends_on) ? `/shows/${live[0].slug}/sell/box` : `${ROUTES.search}?q=inherited`;
  return <p className="mt-3 leading-snug"><Link href={box} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Found or inherited cards? See which tables to ask.</Link></p>;
}

async function Home({ searchParams }: Props) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const q = one(sp.q).trim().slice(0, 60);
  // Somebody with an account knows what this is. With ?about=1 they can still show it to others.
  if (user && !q && !one(sp.about)) {
    const mine = homeShowFor(user.id);
    if (mine) return <><SpareLine userId={user.id} email={user.email} /><HomeShow user={user} show={mine.show} others={mine.others} found={onlyVisits(user.id) && <FoundLine />} />{isDemoSite() && <DemoDoors slug={mine.show.slug} user={user} />}</>;
  }

  const scene = homeHall();
  const shows = homeShows();
  const origin = siteOrigin(await headers());
  const to = (path: string) => (user ? path : `${ROUTES.signUp}?next=${encodeURIComponent(path)}`);
  // Boxes stand at a table: whoever has none yet takes one first, and finds the way to them there.
  const table = user && listMyShows(user.id).find((s) => showPhase(s) !== "past"), boxes = table ? `/my-shows/${table.slug}/boxes#nobody-lists` : to("/my-shows");
  return (
    <>
      {user && !q && !one(sp.about) && <SpareLine userId={user.id} email={user.email} />}
      <section className="felt overflow-hidden">
        <div className="page-x pt-6 pb-6 md:py-12">
          <AskTheHall scene={scene} q={q} first={q ? ask(scene, q) : undefined} booth={one(sp.at)} coming={shows.length > 0}>
            <h1 className="type-display text-[2.1rem] md:text-[2.4rem] lg:text-[2.9rem]">“Do you have this card?”</h1>
            <p className="mt-2.5 text-[1.0625rem] leading-snug text-pretty text-on-felt md:mt-4 md:text-xl">
              Ask a whole card show at once, even for what is behind the case. Then go over and talk.
            </p>
          </AskTheHall>
          {(!user || onlyVisits(user.id)) && <FoundLine />}
        </div>
      </section>
      {isDemoSite() && <DemoDoors slug={scene.show?.slug ?? null} user={user} />}

      {shows.length > 0 && <div className="page pb-4! md:pb-6!"><ShowList title="Shows on ShowSwap" shows={shows} /></div>}
      {!shows.length && <p className="page pb-0!">No show is coming up on ShowSwap right now, so the hall above is only an example. Do you run one? <Link href={to(ROUTES.newShow)} prefetch={false} className="font-bold underline decoration-2 underline-offset-4">List your show</Link></p>}

      <div className="page pt-6! md:pt-10!">
        <Person
          title="You have a table"
          yes="People walk up already knowing what you have."
          action={<Button href={to("/my-shows")} prefetch={false}>Set up your case</Button>}
          try
          show={<TryFile signUp={to("/cards/import")} />}
        >
          <p><b>Your cards are in an app?</b> Bring them in once, as a file from that app, such as Collectr.</p>
          <p><b>No app?</b> Type a few cards and <Link href={boxes} prefetch={false} className="font-bold underline decoration-2 underline-offset-4">say what is in your boxes</Link>.</p>
          <p>For each show, pick what comes along and give your booth number.</p>
          <p className="text-sm text-muted">ShowSwap only reads the file. It is not connected to any of those apps.</p>
        </Person>
        <Person
          title="You have a want list"
          yes="One walk past every table that has something on it."
          action={<Button href={to(ROUTES.wants)} prefetch={false}>Start a want list</Button>}
          show={<ListWalk scene={scene} />}
        >
          <p>Write down what you are after. You hear about it when a vendor brings it, and at the show you get the tables in walking order.</p>
        </Person>
        <Person
          title="You run a show"
          yes="People see which cards will be there before they buy a ticket."
          action={<Button href={to(ROUTES.newShow)} prefetch={false}>List your show</Button>}
          show={origin && (
            <div className="mx-auto aspect-[8.5/11] w-full max-w-72 overflow-hidden border border-line-strong bg-white text-black shadow-case [container-type:inline-size]">
              <FullFace
                rail={scene.show?.name ?? "Your show, your dates"} title="Is that card at the show?" invite="Search every booth. Scan to look up a card and get the booth number."
                url={`${origin}${scene.show ? `/shows/${scene.show.slug}` : ROUTES.shows}`}
              />
            </div>
          )}
        >
          <p>Opt your show in, and vendors add themselves with their booth numbers. You get a page to share and this sign for the door.</p>
          <p>Afterwards you see what people looked for and nobody had. That tells you what your next tables should bring.</p>
        </Person>
      </div>

      <section className="felt">
        <div className="page-x py-12 md:py-20">
          <h2 className="type-display text-[2rem] md:text-6xl"><span className="block">There are no prices here.</span> <span className="block">That is on purpose.</span></h2>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-on-felt md:text-xl">
            A card shows what it has been selling for elsewhere, and where that number is from. The price itself you find out the way you always have: by going over and talking.
          </p>
        </div>
      </section>

    </>
  );
}

export default withWord(Home);
