import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { one } from "@/app/_lib/form";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import type { SearchParams } from "@/app/cards/_lib/options";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { CopyList } from "@/app/sets/_components/CopyList";
import { BoothTag } from "@/components/BoothTag";
import { FoundForYou } from "@/components/hunt/HuntCards";
import { MeetForm } from "@/components/hunt/MeetForm";
import { plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { QrCode } from "@/components/signs/QrCode";
import { Button, Checkbox, EmptyState, Input, Notice, Panel, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { andList } from "@/lib/along/words";
import { getCurrentUser } from "@/lib/auth";
import { HUNT_LINK_OFF, MAX_HUNT_NAME, MAX_HUNT_PEOPLE, MAX_HUNT_WANTS, firstName, getHunt, getShowBySlug, huntSets, huntWants, isOwnHunt, meetingPlaces, peekHunt, type HuntSet, type HuntView } from "@/lib/data";
import { LANDMARK_LABEL } from "@/lib/floormap";
import { showPhase } from "@/lib/format";
import { shortList, slotLabel } from "@/lib/sets/checklist";
import { siteOrigin } from "@/lib/origin";
import { joinAction, leaveAction, linkAction, meetAction, meetAnswerAction, myselfAction, soloAction, wantsAction } from "./actions";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  // The address may have the group's code in it: nobody lists it, and no other site is told.
  return { title: show ? `Hunt together at ${show.name}` : "Show not found", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const NUMBER = ["", "one", "two", "three", "four", "five"];

async function TogetherPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser();
  const base = `/shows/${show.slug}`, here = `${base}/together`, phase = showPhase(show);
  const code = (one((await searchParams).with) ?? "").slice(0, 40);
  const hunt = user && getHunt(user.id, show.id);
  // A friend's link asks its question also in a group. One to their own group just opens it.
  const asked = code && phase !== "past" && user && !(hunt && isOwnHunt(user.id, show.id, code)) ? { names: peekHunt(user.id, show.id, code) } : null;
  let body: ReactNode;
  if (phase === "past") {
    body = <EmptyState title="This show is over" action={<Button href={ROUTES.shows}>Find the next one</Button>}>A group is for one show, and ends with it. Nothing of it is left.</EmptyState>;
  } else if (hunt && !asked?.names) {
    body = <>{asked && <Notice className="mt-4">{HUNT_LINK_OFF}. This is the group you are in.</Notice>}<Group hunt={hunt} showId={show.id} base={base} link={hunt.code ? `${siteOrigin(await headers()) ?? ""}${here}?with=${hunt.code}` : null} live={phase === "live"} /></>;
  } else if (!user) {
    body = (
      <>
        <p className="mt-3 text-lg">
          {code ? "A friend wants to walk this show with you. " : ""}You split the tables between you, look for each other’s cards, and tell each other what you found.
        </p>
        <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(code ? `${here}?with=${encodeURIComponent(code)}` : here)}`} size="lg" block className="mt-5">{code ? "Sign in to join" : "Sign in to start"}</Button>
        <p className="mt-3 text-muted">No account yet? <Link href={`${ROUTES.signUp}?next=${encodeURIComponent(code ? `${here}?with=${encodeURIComponent(code)}` : here)}`} className={LINK}>Create one</Link></p>
      </>
    );
  } else {
    const names = asked?.names ?? null, me = hunt?.me, leaves = hunt?.others.map((o) => o.name) ?? [];
    body = (
      <>
        {code && !names && <Notice className="mt-4">{HUNT_LINK_OFF}, or start a group yourself.</Notice>}
        <p className="mt-3 text-lg">{names ? <><b className="wrap-anywhere">{andList(names)}</b> {names.length > 1 ? "want" : "wants"} to walk this show with you.</> : "Here with two or three friends? Each table needs only one of you. You split the hall, look for each other’s cards, and tell each other what you found."}</p>
        <Join
          showId={show.id} code={names ? code : ""} name={me?.name ?? firstName(user.name)} joining={names !== null} leaves={leaves} fresh={!me} sets={me?.sets ?? huntSets(user.id)}
          wants={me?.wants ?? huntWants(user.id, show.id).map((w, i) => ({ ...w, shared: i < MAX_HUNT_WANTS }))}
        />
      </>
    );
  }
  return (
    <div className="page-narrow">
      <p className="mb-1"><Link href={base} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Hunt together</h1>
      {body}
      {hunt && !asked?.names && phase === "live" && <AutoRefresh everyMs={60_000} />}
    </div>
  );
}

function Wants({ wants }: { wants: { id: number; query: string; shared: boolean }[] }) {
  return (
    <fieldset>
      <legend className="sr-only">Wants your friends may see</legend>
      <div className="divide-y divide-line">
        {wants.map((w) => <Checkbox key={w.id} name="want" value={String(w.id)} defaultChecked={w.shared} label={<span className="wrap-anywhere">{w.query}</span>} />)}
      </div>
    </fieldset>
  );
}

/** More numbers than this on one page have no tick each: they are shared set by set. */
const MAX_TICKS = 300;
/** Each set with a tick for all of it, and one for each missing number under it. `fresh`: nothing has been chosen yet, and all are ticked. */
function Sets({ sets, fresh }: { sets: HuntSet[]; fresh: boolean }) {
  return (
    <fieldset>
      <legend className="sr-only">Missing cards your friends may see</legend>
      <div className="divide-y divide-line">
        {sets.map((s, i) => {
          const any = s.missing.some((m) => m.shared), each = sets.slice(0, i + 1).reduce((n, o) => n + o.missing.length, 0) <= MAX_TICKS;
          return (
            <div key={s.id}>
              <Checkbox name="set" value={String(s.id)} defaultChecked={fresh || any} label={<span className="wrap-anywhere">{plural(s.missing.length, "missing card")} of {s.name}</span>} />
              {each ? (
                <details className="pl-9">
                  <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4">Which ones</summary>
                  {s.missing.map((m) => <Checkbox key={m.slot} name="number" value={`${s.id}:${m.slot}`} defaultChecked={m.shared || !any} label={<span className="wrap-anywhere">#{slotLabel(m.slot)}{m.name && ` ${m.name}`}</span>} />)}
                </details>
              ) : <><input type="hidden" name="whole" value={s.id} /><p className="pb-2 pl-9 text-sm text-muted wrap-anywhere">{shortList(s.missing.map((m) => m.slot))}</p></>}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/** `leaves`: who is in the group they are in now. `fresh`: they have not chosen yet what to share; whoever comes from another group keeps their ticks. */
function Join({ showId, code, name, wants, sets, joining, leaves, fresh }: { showId: number; code: string; name: string; wants: { id: number; query: string; shared: boolean }[]; sets: HuntSet[]; joining: boolean; leaves: string[]; fresh: boolean }) {
  const missing = sets.reduce((n, s) => n + s.missing.filter((m) => fresh || m.shared).length, 0), some = wants.length > 0 || sets.length > 0, shares = wants.filter((w) => w.shared).length;
  const share = [shares > 0 && plural(shares, "want"), missing > 0 && plural(missing, "missing card")].filter(Boolean).join(" and ") || (some ? "no wants" : "no wants yet");
  return (
    <Panel className="mt-5">
      <ActionForm action={joinAction.bind(null, showId, code)}>
        <p className="mb-4">
          {joining ? "They see" : "Your friends will see"} your name, the {missing > 0 ? "cards" : "wants"} you leave ticked and which stop you are going to next, and nothing else.
        </p>
        {leaves.length > 0 && <><input type="hidden" name="leave" value="1" /><p className="mb-4 font-bold wrap-anywhere">You leave your group with {andList(leaves)}.</p></>}
        <SubmitButton size="lg" block pendingLabel="One moment…">{joining ? "Yes, hunt together" : "Start a group"}</SubmitButton>
        <details className="mt-2" open={missing > 0}>
          <summary className="flex min-h-11 cursor-pointer items-center py-1 underline underline-offset-4">
            <span className="min-w-0 wrap-anywhere">You go by {name} and share {share}. Change that</span>
          </summary>
          <div className="space-y-3 pb-2">
            <Input name="name" label="First name" defaultValue={name} maxLength={MAX_HUNT_NAME} autoComplete="off" />
            {some ? (
              <>
                <p className="font-bold">Untick what you keep to yourself</p>
                {wants.length > 0 && <Wants wants={wants} />}
                {sets.length > 0 && <Sets sets={sets} fresh={fresh} />}
              </>
            )
              : <p><Link href={ROUTES.wants} className={LINK}>Write a want list</Link> so your friends know what to look for.</p>}
          </div>
        </details>
      </ActionForm>
      <p className="mt-2 text-sm text-muted">What you have, hold, trade and write stays yours. Leaving is one tap, and the group ends with the show.</p>
    </Panel>
  );
}

const FOLD = "flex min-h-12 cursor-pointer items-center py-2 font-bold";
function Move({ action, children, variant = "secondary" }: { action: Parameters<typeof ActionForm>[0]["action"]; children: string; variant?: "secondary" | "ghost" }) {
  return <ActionForm action={action}><SubmitButton variant={variant} pendingLabel="One moment…">{children}</SubmitButton></ActionForm>;
}

function Group({ hunt, showId, base, link, live }: { hunt: HuntView; showId: number; base: string; link: string | null; live: boolean }) {
  const { me, others, waiting, count, quiet, elsewhere, self, meeting } = hunt, alone = others.length === 0;
  const you = `You ${NUMBER[others.length + 1]}`;
  const invite = link && (
    <div className="space-y-4">
      <p>Your friends scan this, or open the link:</p>
      <div className="flex flex-wrap items-center gap-4">
        <QrCode value={link} label="Code to join your group" className="w-40" />
        <CopyList text={link} label="Copy the link" variant={alone ? "primary" : "secondary"} />
      </div>
      <p className="text-sm text-muted">Room for {MAX_HUNT_PEOPLE - others.length - 1} more. The link shows them your first name before they say yes.</p>
    </div>
  );
  return (
    <>
      {!alone && <Meeting showId={showId} meeting={meeting} live={live} />}
      {waiting.length > 0 && (
        <Panel as="section" title={waiting.length > 1 ? "Your friends found something" : `${waiting[0].by} found something`} className="mt-5">
          <ul className="space-y-5">{waiting.map((f) => <li key={f.entry.show_card_id}><FoundForYou found={f} showId={showId} base={base} /></li>)}</ul>
        </Panel>
      )}
      {alone ? <Panel className="mt-5">{invite || <Move action={linkAction.bind(null, showId, true)}>Make a link to share</Move>}</Panel> : (
        <section aria-live="polite" className="felt mt-5 rounded-2xl p-5 md:p-6">
          <p className="text-xl leading-snug font-bold">
            {me.solo ? "You are walking your own list, all of it."
              : !count.all ? "There is nothing left to look at together. A new card for one of you brings a table back."
              : `${you} have ${plural(count.all, "table")} left. ${count.mine ? `${count.all === 1 ? "It is" : count.mine === count.all ? "All of them are" : `${count.mine} ${count.mine > 1 ? "are" : "is"}`} yours${count.alone > count.mine ? `, instead of ${count.alone} on your own` : ""}.` : `${others.length === 1 ? `${others[0].name} sees` : "The others see"} to ${count.all === 1 ? "it" : "them"}.`}`}
            {!me.solo && count.only > 0 && ` Your walk has ${count.only}${count.all ? " more" : ""} that ${count.only > 1 ? "are" : "is"} only for you.`}
          </p>
          {hunt.news && <p className="mt-2 leading-snug wrap-anywhere">{hunt.news}</p>}
          <Button href={`${base}/walk`} size="lg" block className="mt-4">{live ? "Go on with my walk" : "See my walk"}</Button>
        </section>
      )}
      {quiet.length > 0 && (
        <Panel as="section" title="No answer about these" className="mt-5">
          <p>A friend was there and said nothing about them. It is no stop of yours unless you want to look.</p>
          <ul className="mt-2 divide-y divide-line">
            {quiet.map((t) => (
              <li key={t.show_vendor_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                <p className="flex min-w-0 flex-1 basis-48 flex-wrap items-center gap-2"><BoothTag booth={t.booth} /><span className="min-w-0 wrap-anywhere">{[...new Set(t.cards)].join(", ")}</span></p>
                <Move action={myselfAction.bind(null, showId, t.show_vendor_id, true)}>I’ll go myself</Move>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {!alone && (
        <>
          <h2 className="type-title mt-7 mb-2 text-xl">With you</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {others.map((o) => (
              <li key={o.name} className="px-4 py-2">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
                  <b className="min-w-0 wrap-anywhere">{o.name}</b>
                  {o.next ? <span className="flex min-w-0 flex-wrap items-center gap-2 text-muted">next at <BoothTag booth={o.next.booth} /></span> : <span className="text-muted">has not set off yet</span>}
                </p>
                {(o.wants.length > 0 || o.sets) && (
                  <details>
                    <summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm underline underline-offset-4">Looks for {plural(o.wants.length + (o.sets ?? []).reduce((n, s) => n + s.count, 0), "card")}</summary>
                    <ul className="pb-2">{o.wants.map((w) => <li key={w} className="wrap-anywhere">{w}</li>)}
                      {o.sets?.map((s) => <li key={s.name} className="wrap-anywhere">{s.name}: {s.numbers}</li>)}
                    </ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-6 divide-y divide-line border-y border-line">
        {!alone && !hunt.full && (
          <details>
            <summary className={FOLD}>Let somebody else in</summary>
            <div className="space-y-3 pb-4">
              {invite || <p>The link is off. A new one does not work for whoever has the old one.</p>}
              <Move action={linkAction.bind(null, showId, !link)}>{link ? "That is everybody, switch the link off" : "Make a new link"}</Move>
            </div>
          </details>
        )}
        {elsewhere.length + self.length > 0 && (
          <details>
            <summary className={FOLD}><span className="min-w-0">Tables your friends see to for you{elsewhere.length > 0 && ` (${elsewhere.length})`}</span></summary>
            <ul className="divide-y divide-line pb-3">
              {[...elsewhere.map((t) => ({ ...t, mine: false })), ...self.map((t) => ({ ...t, cards: ["You go there yourself"], mine: true }))].map((t) => (
                <li key={t.show_vendor_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="flex flex-wrap items-center gap-2"><BoothTag booth={t.booth} /><span className="min-w-0 font-bold wrap-anywhere">{t.vendor_name}</span></p>
                    <p className="mt-1 line-clamp-2 text-sm text-muted wrap-anywhere">{[...new Set(t.cards)].join(", ")}</p>
                  </div>
                  <Move action={myselfAction.bind(null, showId, t.show_vendor_id, !t.mine)} variant="ghost">{t.mine ? "A friend can go" : "I’ll go myself"}</Move>
                </li>
              ))}
            </ul>
          </details>
        )}
        <details>
          <summary className={FOLD}>What they see of you</summary>
          <div className="pb-4">
            <p>You go by {me.name}. They see {me.sets.length > 0 ? "what is" : "the wants"} ticked here, which stop you are going to next, what you answer when they ask you to meet, and nothing else. A want you write from now on{me.sets.length > 0 && ", or a new missing number,"} stays private until you tick it.</p>
            {me.wants.length + me.sets.length > 0 ? (
              <ActionForm action={wantsAction.bind(null, showId)} className="mt-2">
                {me.wants.length > 0 && <Wants wants={me.wants} />}
                {me.sets.length > 0 && <Sets sets={me.sets} fresh={false} />}
                <SubmitButton variant="secondary" className="mt-3" pendingLabel="Saving…">Save</SubmitButton>
              </ActionForm>
            ) : <p className="mt-1"><Link href={ROUTES.wants} className={LINK}>Write a want list</Link></p>}
          </div>
        </details>
        {!alone && (
          <details>
            <summary className={FOLD}>{me.solo ? "Split the tables again" : "Put my own walk back"}</summary>
            <div className="space-y-3 pb-4">
              <p>{me.solo ? "Your friends take some of your tables again, and you some of theirs." : "You go to all of your tables yourself, and your friends to theirs. You stay in the group."}</p>
              <Move action={soloAction.bind(null, showId, !me.solo)}>{me.solo ? "Split them with my friends" : "Walk my own list"}</Move>
            </div>
          </details>
        )}
      </div>
      <div className="mt-4"><Move action={leaveAction.bind(null, showId)} variant="ghost">Leave the group</Move></div>
      <p className="text-sm text-muted">Your friends stop seeing your wants and your stops at once, and what you told them goes too. Your own walk is as it was.</p>
    </>
  );
}

/** First on the page of a group: where they meet and who comes, or the form that asks. */
function Meeting({ showId, meeting: m, live }: { showId: number; meeting: HuntView["meeting"]; live: boolean }) {
  const form = <MeetForm key={m?.key ?? ""} action={meetAction.bind(null, showId)} live={live} places={meetingPlaces(showId).map((k) => ({ value: k, label: k === "food" ? "Food court" : LANDMARK_LABEL[k] }))} set={m && { where: m.where, booth: m.booth, minute: m.now ? null : m.minute }} />;
  if (!m) return <Panel as="section" title="Agree where to meet" className="mt-5">{form}</Panel>;
  return (
    <section aria-label="Where you meet" className="mt-5 rounded-xl border-2 border-line-strong bg-surface p-4 md:p-5" data-meeting>
      <h2 className="type-title text-xl leading-snug wrap-anywhere">{m.text}</h2>
      {m.by && <p className="mt-1 wrap-anywhere">{m.by} asks you.</p>}
      {(m.mine || m.answers.length > 0) && <ul className="mt-2 text-lg leading-snug" role="status" data-answers>{[...(m.mine ? [m.mine.text] : []), ...m.answers].map((a) => <li key={a} className="py-0.5 wrap-anywhere">{a}</li>)}</ul>}
      {!m.asked && (
        <ActionForm action={meetAnswerAction.bind(null, showId, m.key)} className="mt-3 flex flex-wrap gap-3">
          {m.mine?.says !== "way" && <SubmitButton name="says" value="way" size={m.mine ? "md" : "lg"} variant={m.mine ? "secondary" : "primary"} className="flex-1" pendingLabel="Telling them…">On my way</SubmitButton>}
          {m.mine?.says !== "later" && <SubmitButton name="says" value="later" size={m.mine ? "md" : "lg"} variant="secondary" className="flex-1" pendingLabel="Telling them…">Later</SubmitButton>}
        </ActionForm>
      )}
      <details key={m.key} className="mt-2"><summary className={FOLD}>Meet somewhere else</summary>{form}</details>
    </section>
  );
}

export default withWord(TogetherPage);
