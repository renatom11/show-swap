import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { one } from "@/app/_lib/form";
import { plural } from "@/components/format";
import { QrCode } from "@/components/signs/QrCode";
import { NightClock } from "@/components/trade-night/NightClock";
import { Button, Checkbox, EmptyState, Input, Notice, Panel, Select, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { getNight, getShowBySlug, listNightPeople, MAX_NIGHT_NAME, type MyNight, type NightView } from "@/lib/data";
import { siteOrigin } from "@/lib/origin";
import type { SearchParams } from "@/app/cards/_lib/options";
import { changeAction, friendAction, joinAction, seatAction, type SeatMove } from "./actions";
import { OrganizerDesk } from "./OrganizerDesk";
import { KeepAway, Tablemates } from "./Tablemates";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Trade night at ${show.name}` : "Show not found", robots: { index: false } };
}

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

async function TradeNightPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser();
  const code = (one((await searchParams).with) ?? "").slice(0, 12);
  const night = getNight(show.id, user?.id ?? null, { code });
  const base = `/shows/${show.slug}`, here = `${base}/trade-night`;
  const runs = user !== null && show.organizer_id === user.id;
  if (!night) {
    return (
      <div className="page-narrow">
        <h1 className="type-display mb-6 text-heading md:text-4xl">Trade night</h1>
        <EmptyState title="No trade night at this show" action={runs ? <Button href={`${base}/edit/trade-night`}>Set one up</Button> : <Button href={base}>Back to the show</Button>}>
          {runs ? "All it takes is a time, a room and a number of tables." : `The organizer of ${show.name} has not planned one.`}
        </EmptyState>
      </div>
    );
  }
  const { info, me } = night;
  const inside = me !== null && me.status !== "left" && me.status !== "removed" && info.state !== "over";
  return (
    <div className="page-narrow">
      <p className="mb-1"><Link href={base} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Trade night</h1>
      <p className="mt-1 mb-5 text-muted">{info.demo ? `Tonight${info.place && `, ${info.place}`}` : info.when}</p>
      {runs && <OrganizerDesk showId={show.id} base={base} info={info} people={listNightPeople(user.id, show.id)} />}
      {info.state === "over" ? <Over me={me} />
        : me?.status === "removed" ? <Notice>The organizer has taken you off this trade night, so you have no table tonight. Talk to them if you think that is a mistake.</Notice>
        : inside ? <Inside me={me} night={night} showId={show.id} who={user!.id} here={here} live={`/shows/${show.slug}/live?of=night`} origin={siteOrigin(await headers())} />
        : <Join night={night} showId={show.id} name={user ? (me?.name ?? user.name) : null} back={me?.status === "left"} here={here} code={night.friend ? code : ""} />}
    </div>
  );
}

function Join({ night: { info, people, friend, party_limit }, showId, name, back, here, code }: { night: NightView; showId: number; name: string | null; back: boolean; here: string; code: string }) {
  const next = code ? `${here}?with=${code}` : here;
  return (
    <>
      {back && <Notice className="mb-5">You have left. Your chair is free for somebody else, and you can come back any time.</Notice>}
      <p className="text-lg">Bring your binder. Every {info.round_minutes} minutes you get a table with people who have a card you want, or want one of yours, and your phone says who to start with.</p>
      <p className="mt-2 text-muted">{info.round > 0 ? `Round ${info.round} of ${info.rounds} is on. ` : ""}{people > 0 && `${plural(people, "person is", "people are")} in. `}You need no booth, and you can leave whenever you like.</p>
      <Panel className="mt-5">
        {friend && <p className="mb-3 text-lg"><b>{friend}</b> wants you at the same table.</p>}
        <p className="mb-3">You sit with people you do not know. If you are a child, come with a parent.</p>
        {name === null ? (
          <>
            <Button href={`/signin?next=${encodeURIComponent(next)}`} size="lg" block>Sign in to join</Button>
            <p className="mt-3 text-muted">ShowSwap needs your cards and your want list to find you a table.</p>
          </>
        ) : (
          <ActionForm action={joinAction.bind(null, showId, code)}>
            <SubmitButton size="lg" block pendingLabel="Finding you a chair…">I’m in, with my binder</SubmitButton>
            <details className="mt-2">
              <summary className="flex min-h-11 cursor-pointer items-center py-1 underline underline-offset-4"><span className="min-w-0">You go by <b className="wrap-anywhere">{name}</b> tonight. Change that, or bring friends</span></summary>
              <Settings name={name} guests={0} on_screen={false} limit={party_limit} />
            </details>
            <p className="mt-2 text-sm text-muted">We bring the cards you marked for trade, and you can change which. The people at your table, and only they, see the name you go by and which of these cards fit what they look for. If somebody there wants a card of yours, or you want one of theirs, both of you are told. All of it stops when the evening is over.</p>
          </ActionForm>
        )}
      </Panel>
    </>
  );
}

function Settings({ name, guests, on_screen, limit }: { name: string; guests: number; on_screen: boolean; limit: number }) {
  const most = Math.max(0, Math.min(3, limit - 1));
  return (
    <div className="space-y-4 pb-2">
      <Input name="name" label="Name for tonight" defaultValue={name} maxLength={MAX_NIGHT_NAME} autoComplete="off" hint="A first name or a nickname is enough. It is on your tablemates’ phones." />
      {most > 0 && (
        <Select name="guests" label="Friends with you who are not using ShowSwap" defaultValue={String(guests)} options={Array.from({ length: most + 1 }, (_, n) => ({ value: String(n), label: n ? plural(n, "friend") : "None" }))} hint="They get chairs next to you. Friends with a phone join on their own and use your code." />
      )}
      <Checkbox name="on_screen" value="1" defaultChecked={on_screen} label="Show my name on the big screen" hint="Next to the number of your table. Without it, the screen only counts you." />
    </div>
  );
}

function Move({ showId, move, children, variant = "secondary", size = "md", block }: { showId: number; move: SeatMove; children: string; variant?: "primary" | "secondary" | "ghost"; size?: "md" | "lg"; block?: boolean }) {
  return <ActionForm action={seatAction.bind(null, showId, move)}><SubmitButton variant={variant} size={size} block={block} pendingLabel="One moment…">{children}</SubmitButton></ActionForm>;
}

function Inside({ me, night, showId, who, here, live, origin }: { me: MyNight; night: NightView; showId: number; who: number; here: string; live: string; origin: string | null }) {
  const { info } = night;
  const seated = me.table !== null && me.table > 0;
  const paused = info.state === "paused";
  const apart = seated ? me.friends.filter((f) => !me.mates.some((m) => m.person_id === f.id)) : [];
  const clock = (
    <NightClock
      href={live} v={night.pulse} left={info.left} running={!paused && info.state !== "soon"} seat={seated ? `${info.round}:${me.table}` : ""}
      label={info.round ? (paused ? "left when it goes on" : "left in this round") : "until round 1"}
      kept={seated ? { path: here, who, table: me.table!, round: info.round, start: me.start } : null}
    />
  );
  return (
    <>
      <section aria-live="polite" className="felt rounded-2xl p-5 md:p-6">
        {me.status === "away" ? (
          <>
            <h2 className="type-display text-heading">Are you still here?</h2>
            <p className="mt-2 mb-4 text-lg">Somebody at your table says your chair is empty. Until you say otherwise you get no new table.</p>
            <Move showId={showId} move="here" variant="primary" size="lg" block>I’m still here</Move>
          </>
        ) : me.status === "coming" ? (
          <>
            <h2 className="type-display text-heading">You’re in</h2>
            <p className="mt-2 text-lg">{info.state === "soon" ? "Come back to this page when you are in the room, from an hour before the start, and tap that you are here. Then you get a table." : "Are you in the room? Then say so, and you get a table."}</p>
            {info.state !== "soon" && <div className="mt-4"><Move showId={showId} move="here" variant="primary" size="lg" block>I’m here</Move></div>}
          </>
        ) : info.round === 0 ? (
          <>
            <h2 className="type-display text-heading">You’re in</h2>
            <p className="mt-2 text-lg">Your table is on this page as soon as round 1 begins. You can put the phone away until then.</p>
            {paused ? <p className="mt-2 font-bold">The organizer is waiting a moment before the first round.</p> : clock}
          </>
        ) : seated ? (
          <>
            <h2 className="font-bold">Round {info.round} of {info.rounds}{paused && ", paused"}</h2>
            <p className="type-display text-[min(3.75rem,16vw)] leading-none">Table {me.table}</p>
            {me.start ? <p className="mt-3 text-xl leading-snug wrap-anywhere">{me.start}</p>
              : <p className="mt-3 text-lg">{me.mates.length ? "Nobody new is at this table yet." : "You are the first at this table."} Somebody may still come. You can also ask for another one.</p>}
            {clock}
          </>
        ) : (
          <>
            <h2 className="font-bold">Round {info.round} of {info.rounds}{paused && ", paused"}</h2>
            <p className="type-display text-4xl">No free chair yet</p>
            <p className="mt-2 text-lg">You get one as soon as somebody leaves, and you come first in the next round.</p>
            {clock}
          </>
        )}
      </section>

      {seated && me.status === "here" && (
        <>
          <div className="mt-3 flex flex-wrap gap-3">
            <Move showId={showId} move="other">Another table</Move>
            {me.keep ? <Move showId={showId} move="unkeep">Stop keeping this seat</Move> : <Move showId={showId} move="keep">I’ll keep this seat</Move>}
          </div>
          {me.keep && <p role="status" className="mt-2 font-bold">You stay at table {me.table} and the others change.</p>}
          {apart.length > 0 && <p role="status" className="mt-2">{apart.map((f) => f.name).join(" and ")} had no chair free here. From the next round you sit together, if both of you are in the room.</p>}
          {me.mates.length > 0 && <h2 className="type-title mt-7 mb-3 text-xl">At your table</h2>}
          <Tablemates mates={me.mates} showId={showId} />
          {me.mates.length > 0 && <p className="mt-2"><Link href={here.replace(/trade-night$/, "binders")} className={LINK}>Ready to swap with one of them? Open Two binders</Link></p>}
        </>
      )}

      <h2 className="type-title mt-8 mb-3 text-xl">You tonight</h2>
      <Panel>
        <p className="flex flex-wrap items-center justify-between gap-x-4">
          <span><b>{plural(me.cards, "card")}</b> in your binder</span>
          <Link href={`${here}/cards`} className={LINK}>Choose which</Link>
        </p>
        {me.cards === 0 && <p className="mb-1 text-muted">With no cards along, we can only match what you want.</p>}
        <div className="divide-y divide-line border-t border-line">
          <details>
            <summary className="flex min-h-12 cursor-pointer items-center font-bold">{me.friends.length ? `With ${me.friends.map((f) => f.name).join(" and ")}` : "Sit with a friend"}</summary>
            <div className="space-y-4 pb-4">
              <p>Your friend joins with this code, or scans it:</p>
              <div className="flex flex-wrap items-center gap-5">
                {origin && <QrCode value={`${origin}${here}?with=${me.code}`} label="Code to sit with you" className="w-36" />}
                <p className="type-number text-3xl tracking-wider">{me.code}</p>
              </div>
              <ActionForm action={friendAction.bind(null, showId)} className="flex flex-wrap items-end gap-3">
                <Input name="code" label="Or enter your friend’s code" maxLength={8} autoComplete="off" autoCapitalize="characters" className="min-w-0 flex-1 basis-40" />
                <SubmitButton variant="secondary" pendingLabel="One moment…">Sit together</SubmitButton>
              </ActionForm>
              <p className="text-sm text-muted">Up to {night.party_limit} of you, so that there is a chair for somebody new.</p>
              {me.friends.length > 0 && <Move showId={showId} move="alone">Sit on my own from the next round</Move>}
            </div>
          </details>
          <details>
            <summary className="flex min-h-12 cursor-pointer items-center py-2 font-bold"><span className="min-w-0 wrap-anywhere">You go by {me.name}{me.on_screen ? ", also on the big screen" : ""}</span></summary>
            <ActionForm action={changeAction.bind(null, showId)} className="pb-4"><Settings name={me.name} guests={me.guests} on_screen={me.on_screen} limit={night.party_limit} /><SubmitButton variant="secondary" pendingLabel="Saving…">Save</SubmitButton></ActionForm>
          </details>
        </div>
      </Panel>
      <div className="mt-4"><Move showId={showId} move="leave" variant="ghost">I’m leaving</Move></div>
      <p className="text-sm text-muted">Nobody is told. Your chair is free, and your cards are off everybody’s phone at once.</p>
    </>
  );
}

function Over({ me }: { me: MyNight | null }) {
  return (
    <>
      <EmptyState title="This trade night is over" action={<Button href="/cards" variant="secondary">My cards</Button>}>
        {me ? "Nobody sees your cards or your name from tonight any more. If you traded something, bring your collection up to date while you remember." : "There may be another one at the next show."}
      </EmptyState>
      {me && me.sat_with.length > 0 && (
        <details className="mt-6">
          <summary className="flex min-h-11 cursor-pointer items-center text-muted underline underline-offset-4">Something was not right with somebody at a table</summary>
          <p className="mb-2 text-muted">These are the people you sat with. The list is gone a day after the evening.</p>
          <ul className="divide-y divide-line">
            {me.sat_with.map((p) => (
              <li key={p.person_id}>
                <details><summary className="flex min-h-11 cursor-pointer items-center font-bold wrap-anywhere">{p.name}</summary><div className="pb-3"><KeepAway id={p.person_id} name={p.name} /></div></details>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export default withWord(TradeNightPage);
