import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { toId, type RouteProps } from "@/app/cards/_lib/options";
import { tidyEyesLater } from "@/app/_lib/eyes";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { Report } from "@/components/Report";
import { ReportCard } from "@/components/eyes/ReportCard";
import { Button, Notice, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { NoNew } from "@/components/FirstFrom";
import { whyNoWords, eyesCount, getEyes, type EyesView } from "@/lib/data";
import { itemsText } from "@/lib/eyes/items";
import { cancelEyesAction, giveBackAction } from "../actions";
import { LookForm } from "./LookForm";

export const metadata: Metadata = { title: "A second pair of eyes", robots: { index: false } };

const messageHref = (v: EyesView) => `/inbox/new?vendor=${v.vendor_id}&show=${v.show.id}${v.card ? `&card=${v.card.show_card_id}` : ""}`;

async function EyesPage({ params }: RouteProps<"id">) {
  const { id } = await params;
  const user = await requireUser(`/eyes/${toId(id) ?? ""}`);
  const view = getEyes(user.id, toId(id) ?? 0);
  if (!view) notFound();
  tidyEyesLater();
  const { role, card, show } = view;
  const back = role === "vendor" ? { href: `/my-shows/${show.slug}/eyes`, text: "Second looks at your case" } : role === "looker" ? { href: `/shows/${show.slug}/walk`, text: "My walk" } : { href: "/eyes", text: "Your second looks" };
  const title = role === "asker" ? `A second look at ${view.name}` : view.can_answer && role === "looker" ? `Take a look at ${view.name}` : view.name;
  return (
    <div className="page max-w-2xl!">
      <p className="mb-2"><Link href={back.href} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{back.text}</Link></p>
      <h1 className="type-display text-heading wrap-anywhere md:text-4xl">{title}</h1>
      <div className="mt-4 mb-6 flex gap-4">
        {card && <div className="w-20 shrink-0"><CardFace card={card} /></div>}
        <div className="min-w-0">
          {card ? (
            <>
              <p className="font-bold wrap-anywhere"><Link href={`/shows/${show.slug}/cards/${card.show_card_id}`} className="underline underline-offset-4">{card.name}</Link></p>
              <p className="text-muted wrap-anywhere">{[cardSetLine(card), cardGradeLine(card)].filter(Boolean).join(" · ")}</p>
              <p className="mt-2 flex flex-wrap items-center gap-2"><BoothTag card booth={card.booth} /><span className="font-semibold wrap-anywhere">{view.vendor_name}</span></p>
              {view.can_answer && card.location === "behind_case" && role === "looker" && <p className="mt-1">It is behind the case: ask to see it.</p>}
            </>
          ) : <p className="font-bold wrap-anywhere">{view.title}</p>}
        </div>
      </div>
      {role === "asker" ? <Asker view={view} me={user.id} /> : <Looker view={view} times={role === "looker" ? eyesCount(user.id) : 0} />}
      {role === "asker" && <AutoRefresh everyMs={20_000} />}
    </div>
  );
}

function Asker({ view: v, me }: { view: EyesView; me: number }) {
  const open = v.status === "open";
  const shown = v.answers.filter((a) => !a.hidden);
  const shut = whyNoWords(me, v.vendor_id, { showId: v.show.id, showCardId: v.card?.show_card_id });
  const message = shut ? <NoNew why={shut} /> : <Button href={messageHref(v)} prefetch={false} variant="secondary">Message {v.vendor_name}</Button>;
  const canHold = v.card && v.card.status === "available" && v.card.intent !== "pc" && v.card.location !== "off_site";
  const [headline, text] = waiting(v);
  return (
    <div className="space-y-5">
      {headline && (
        <div id="eyes-now" className="rounded-xl bg-sunken p-4" role="status">
          <h2 className="type-title text-xl">{headline}</h2>
          <p className="mt-1">{text}</p>
        </div>
      )}
      {v.answers.map((a) => <ReportCard key={a.id} view={v} answer={a} />)}
      {shown.length > 0 && (
        <p className="text-sm text-muted">This is what one person saw at a busy table, not a grade. Nobody is holding the card for you because of it.</p>
      )}
      <div className="flex flex-wrap gap-3">
        {canHold && shown.length > 0 && <Button href={`/shows/${v.show.slug}/cards/${v.card!.show_card_id}#hold`}>Ask for a hold</Button>}
        {message}
      </div>
      <section className="border-t border-line pt-4">
        <h2 className="text-sm font-bold">What you asked</h2>
        {v.items.length > 0 && <p className="mt-1">A look at {itemsText(v.items)}.</p>}
        {v.question && <p className="mt-1 wrap-anywhere">“{v.question}”</p>}
        {open && (
          <ActionForm action={cancelEyesAction.bind(null, v.id)} className="mt-2">
            <SubmitButton variant="ghost" size="sm" className="-ml-3" pendingLabel="Taking it back…">I don’t need it any more</SubmitButton>
          </ActionForm>
        )}
      </section>
    </div>
  );
}

/** Where it stands, honestly. */
function waiting(v: EyesView): [string, string] {
  const gone: Record<string, string> = { sold: "It was sold.", traded: "It was traded.", home: "It is no longer at the booth.", out: "It is no longer in that case." };
  switch (v.status) {
    case "answered": return ["", ""];
    case "cancelled": return ["You took this back", "Nobody is asked about it any more."];
    case "gone": return ["The card has gone", `${gone[v.ended] ?? gone.out} Nobody can look at it for you any more.`];
    case "declined": return ["The vendor would rather not", `${v.vendor_name} does not want this card looked at for somebody else. You can still ask them about it.`];
    case "closed": return ["The doors have closed", v.answers.length ? "Nobody else got to it." : `Nobody got to it. ${v.vendor_name} knows the card best: send them a message.`];
    case "hidden": return ["This was taken down", "Somebody who read your question reported it."];
  }
  if (v.taken) return ["Somebody is taking a look", "They said yes a moment ago. You get an alert when they have written down what they saw."];
  if (v.doors?.state === "before") return ["Waiting for the doors to open", "People who offered to look see your question when they are about to pass the booth."];
  if (v.passing) return ["Somebody is headed that way", "Somebody who offered to look has this booth on their route. They see your question when they are about to pass it. They may still say no."];
  return ["Nobody is headed that way right now", `None of the people who offered to look has this booth on their route. That can change until the doors close. ${v.vendor_name} was told that somebody asked, and a message reaches them directly.`];
}

function Looker({ view: v, times }: { view: EyesView; times: number }) {
  const vendor = v.role === "vendor";
  const mine = v.answers.find((a) => a.mine);
  const reports = v.answers.map((a) => <ReportCard key={a.id} view={v} answer={a} />);
  const why: Partial<Record<EyesView["status"], string>> = {
    cancelled: "They no longer need it.", gone: "The card has gone in the meantime.", declined: vendor ? "You said you would rather not have it looked at." : "The vendor would rather not.",
    closed: "The doors have closed.", hidden: "The question was reported and taken down.",
  };
  return (
    <div className="space-y-5">
      {mine && !mine.hidden && (
        <Notice tone="success">
          {mine.thanked ? `${v.asker_name} says thank you.` : `Thank you! ${v.asker_name} has it now.`}
          {times > 0 && ` You’ve been someone’s eyes ${times === 1 ? "once" : plural(times, "time")}.`}
        </Notice>
      )}
      {!v.can_answer && !mine && <Notice>{why[v.status] ?? "The doors have closed."}{!vendor && " Thank you for offering."}</Notice>}
      {vendor && reports}
      {v.can_answer && (
        <>
          <p className="text-lg leading-snug">
            {vendor ? "Somebody who can’t be at the show is thinking about this card." : "Somebody who can’t be here is dreaming about this card."}{" "}
            {v.items.length > 0 ? <>They would like to know about <b>{itemsText(v.items)}</b>.</> : "They have one question."}
          </p>
          {v.question && <blockquote className="rounded-xl bg-sunken p-4 text-lg leading-snug wrap-anywhere">“{v.question}”</blockquote>}
          {v.after_it && !vendor && <Notice>This card is on your own list too. They will read that next to your answer.</Notice>}
          <LookForm key={v.id} id={v.id} items={v.items} question={Boolean(v.question)} cert={v.card?.cert_number ?? ""} vendor={vendor} />
          <p className="text-sm text-muted">{vendor ? "Whoever asked sees that the answer is yours." : `They see your name, and you see theirs, once you have sent it. ${v.vendor_name} can read it too, without your name.`}</p>
        </>
      )}
      {!vendor && reports}
      {v.can_answer && !vendor && (
        <ActionForm action={giveBackAction.bind(null, v.id, v.show.slug)}><SubmitButton variant="ghost" size="sm" className="-ml-3">I can’t after all</SubmitButton></ActionForm>
      )}
      {!vendor && mine && <Button href={`/shows/${v.show.slug}/walk`} size="lg" block>Back to my walk</Button>}
      {v.question && <Report kind="eyes_question" id={v.id} label="Report the question" hides />}
    </div>
  );
}

export default withWordAlong(EyesPage);
