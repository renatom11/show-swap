import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { timeAgo } from "@/app/inbox/_lib/time";
import { Badge, EmptyState, PageHeader, Panel, SubmitButton, Textarea } from "@/components/ui";
import { atDesk } from "@/lib/auth";
import { getDesk, type DeskReport, type ReportKind } from "@/lib/data";
import { photoElsewhere, photoSrc } from "@/lib/photo-hosts";
import { WayBack } from "./WayBack";
import { decideAction, pauseAction, undoAction, unpauseAction } from "./actions";

export const metadata: Metadata = { title: "Owner’s desk", robots: { index: false } };

const KIND: Record<ReportKind, string> = {
  eyes_answer: "Second look: an answer", eyes_question: "Second look: a question", message: "Message", hold_note: "Words with a hold", vendor: "Case and profile", photo: "Card photo", story: "Card story", show: "Show", missing: "Missing notice", night_person: "Somebody at a trade night", day: "Shared day", case_photo: "Photo of a case", show_word: "Word to everybody at a show",
};
/** What "Take it down" does, so that nobody has to guess. */
const DOWN: Record<ReportKind, string> = {
  eyes_answer: "It stays hidden.", eyes_question: "It stays hidden.", message: "Both people see that a message was taken down.", hold_note: "The words go from the request. The hold itself stays as it is. For a name, pause the account.",
  vendor: "The case leaves this show’s pages and the profile text is emptied. Holds on its cards stay.",
  photo: "The photo goes from all their cards, and an import does not bring it back.", story: "The story goes. The card stays.",
  show: "The show and every case at it leave the site.",
  day: "The link stops working, and they cannot make another one for that day.",
  case_photo: "The photo and the dots on it go from every page. The case stays.",
  show_word: "The line goes from every page. The organizer can write another one.",
  missing: "Everybody who was told hears that it is over, and its owner cannot put up another for this slab for 90 days. Leaving it up shows a paused one again.",
  night_person: "They lose their chair and the name they used, and cannot join that evening again. For more than that, pause the account.",
};
const LOGGED: Record<string, string> = { claimed: "opened the desk with the key", left: "left it", removed: "took it down", undone: "took the decision back", paused: "paused the account", unpaused: "ended the pause", link: "made a link back in", "back-in": "got back in with that link" };

export default async function DeskPage() {
  const user = await atDesk();
  if (!user) notFound();
  const desk = getDesk(user.id);
  return (
    <div className="page-narrow">
      <PageHeader title="Owner’s desk" subtitle="What people reported, oldest first. You see the one thing that was reported and nothing else of theirs." />
      <div className="space-y-10">
        <section aria-labelledby="waiting">
          <h2 id="waiting" className="type-title mb-3 text-xl">Waiting{desk.waiting.length > 0 && ` (${desk.waiting.length})`}</h2>
          {desk.waiting.length === 0 ? <EmptyState title="Nothing is waiting">You get an alert when somebody reports something.</EmptyState> : (
            <ul className="space-y-5">{desk.waiting.map((r) => <Item key={`${r.kind}:${r.target_id}`} r={r} />)}</ul>
          )}
        </section>

        {desk.paused.length > 0 && (
          <section aria-labelledby="paused">
            <h2 id="paused" className="type-title mb-3 text-xl">Paused accounts</h2>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {desk.paused.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0"><p className="font-bold wrap-anywhere">{p.name}</p><p className="text-sm text-muted wrap-anywhere">Since {timeAgo(p.at)}{p.note && `. You wrote: “${p.note}”`}</p></div>
                  <ActionForm action={unpauseAction.bind(null, p.id)}><SubmitButton variant="secondary" size="sm" pendingLabel="One moment…">End the pause</SubmitButton></ActionForm>
                </li>
              ))}
            </ul>
          </section>
        )}

        {desk.decided.length > 0 && (
          <section aria-labelledby="decided">
            <h2 id="decided" className="type-title mb-3 text-xl">Decided</h2>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {desk.decided.map((r) => (
                <li key={`${r.kind}:${r.target_id}`} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="wrap-anywhere"><b>{r.status === "left" ? "Left" : "Taken down"}</b>: {KIND[r.kind]}, {r.about.name}</p>
                    <p className="line-clamp-2 text-sm text-muted wrap-anywhere">{r.shown.text || r.shown.title}</p>
                  </div>
                  <ActionForm action={undoAction.bind(null, r.kind, r.target_id)}><SubmitButton variant="secondary" size="sm" pendingLabel="One moment…">Undo</SubmitButton></ActionForm>
                </li>
              ))}
            </ul>
          </section>
        )}

        <WayBack />

        {desk.log.length > 0 && (
          <details>
            <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">What was done here</summary>
            <ol className="mt-2 space-y-1.5 text-sm">
              {desk.log.map((l) => (
                <li key={l.id} className="wrap-anywhere"><span className="text-muted">{timeAgo(l.at)}:</span> {l.owner} {LOGGED[l.action] ?? l.action}{l.about && ` (${l.kind ? `${KIND[l.kind as ReportKind] ?? l.kind}, ` : ""}${l.about})`}</li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </div>
  );
}

function Item({ r }: { r: DeskReport }) {
  const src = r.shown.photo ? photoSrc(r.shown.photo) : null;
  const elsewhere = r.shown.photo ? photoElsewhere(r.shown.photo) : null;
  const quote = r.kind === "message" || r.kind === "hold_note" || r.kind.startsWith("eyes") || r.kind === "story";
  return (
    <Panel as="li">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted"><Badge>{KIND[r.kind]}</Badge> Reported {timeAgo(r.since)}{r.hidden && <b className="text-ink">Hidden until you decide</b>}</p>
      <h3 className="type-title mt-2 text-lg wrap-anywhere">{r.kind === "message" || r.shown.title === "Words with a hold" ? `${r.about.name} wrote` : r.shown.title}</h3>
      {r.shown.where && <p className="text-sm text-muted wrap-anywhere">{r.shown.where}</p>}
      {r.shown.text && <p className={`mt-3 rounded-xl bg-sunken p-4 whitespace-pre-wrap wrap-anywhere ${quote ? "text-lg leading-snug" : ""}`}>{r.shown.text}</p>}
      {/* Straight from its own source or private: not through the image optimizer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="The reported photo" referrerPolicy="no-referrer" className="mt-3 max-h-80 max-w-full rounded-lg border border-line" />}
      {elsewhere && <p className="mt-3 text-sm wrap-anywhere">The photo is on {elsewhere.host}, so it does not load by itself. <a href={elsewhere.href} target="_blank" rel="noopener noreferrer nofollow" className="font-bold underline underline-offset-4">Open it</a></p>}
      {r.casePhotos.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt={`Photo ${i + 1} of the case, as it is now`} className="mt-3 max-h-[32rem] max-w-full rounded-lg border border-line" />
      ))}
      {r.photos.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-3">
          {r.photos.map((id, i) => (
            <li key={id}><a href={`/desk/photo/${id}`} target="_blank" rel="noopener">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/desk/photo/${id}`} alt={`Photo ${i + 1} of the answer`} className="h-40 w-auto max-w-full rounded-lg border border-line object-contain" />
            </a></li>
          ))}
        </ul>
      )}
      {r.shown.href && !r.hidden && <p className="mt-2"><Link href={r.shown.href} className="inline-flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">See it on its page</Link></p>}

      <dl className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
        <div>
          <dt className="font-bold">Whose it is</dt>
          <dd className="wrap-anywhere">
            {r.about.name}, here since {r.about.joined.slice(0, 10)}. {r.about.removed === 0 ? "Nothing of theirs was taken down before." : `${r.about.removed === 1 ? "One thing" : `${r.about.removed} things`} of theirs ${r.about.removed === 1 ? "was" : "were"} taken down before.`}{r.about.paused && " Their account is paused."}
          </dd>
        </div>
        <div>
          <dt className="font-bold">Who reported it (only you see this)</dt>
          {r.said.map((s, i) => <dd key={i} className="wrap-anywhere">{s.name}{s.words ? `: “${s.words}”` : ", without saying why"}. <span className="text-muted">Here since {s.joined.slice(0, 10)}, {s.sent === 1 ? "their first report" : `${s.sent} reports in all`}</span></dd>)}
        </div>
      </dl>

      <ActionForm action={decideAction.bind(null, r.kind, r.target_id)} className="mt-4">
        <div className="flex flex-wrap gap-3">
          <SubmitButton name="what" value="left" variant="secondary" pendingLabel="One moment…">{r.hidden ? "Leave it, show it again" : "Leave it"}</SubmitButton>
          <SubmitButton name="what" value="removed" variant="danger" pendingLabel="One moment…">Take it down</SubmitButton>
        </div>
        <p className="mt-2 text-sm text-muted">If you take it down: {DOWN[r.kind]} They hear that it was taken down, not who reported it. You can undo either.</p>
      </ActionForm>
      {!r.about.paused && !r.about.gone && (
        <details className="mt-2 text-sm">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4">Pause {r.about.name}’s account</summary>
          <ActionForm action={pauseAction.bind(null, r.about.id)} className="space-y-3">
            <p>They can’t post, message, publish or ask until you end the pause. They can still sign in, read, say no to things and download their cards. What they are asking right now is taken back.</p>
            <Textarea name="note" rows={2} maxLength={300} label="A few words to them" optional hint="They read this on their account page." />
            <SubmitButton variant="danger" size="sm" pendingLabel="Pausing…">Pause the account</SubmitButton>
          </ActionForm>
        </details>
      )}
    </Panel>
  );
}
