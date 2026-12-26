// "Lost something, or a problem?": where to go with it, for anybody, without an account. No list of what was lost, and no promise that somebody answers.
import Link from "@/components/Link";
import { Button, Panel, buttonClass } from "@/components/ui";
import { Across } from "@/components/across/Across";
import { deskOnMap } from "@/components/desk";
import { Report } from "@/components/Report";
import { WordTick } from "@/components/ring/Ask";
import { WRONG_DAYS, helpingAt, myOpenReports, wordsToday } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { offlineEnabled } from "@/lib/pocket/worker";
import { SHOW_STAFF, STAFF_HASH } from "@/lib/across/cant-talk";
import { BOTHERED, LEAVE, LEAVING, SORRY, URGENT } from "@/lib/search/place";
import type { ReactNode } from "react";
import type { Show, User } from "@/lib/types";
import { LOST } from "./words";

/** Below, for whoever does not hear or speak. */
const NO_VOICE = "no-voice";
const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

export function Problem({ show, user }: { show: Show; user: User | null }) {
  const cannotCall = <a href={`#${NO_VOICE}`} className={LINK}>Cannot call? What to do without a voice</a>;
  const base = `/shows/${show.slug}`, runs = user?.id === show.organizer_id, past = showPhase(show) === "past";
  const desk = deskOnMap(show.id), where: ReactNode = show.help_desk ? <>the help desk: <b>{show.help_desk}</b></> : desk.drawn ? <>the <b>help desk</b>{desk.booth && <>, near booth <b>{desk.booth}</b></>}</> : <>the <b>entrance</b></>, helping = user && helpingAt(user.id, show.id);
  const wrote = past ? [] : wordsToday(show), reported = user && wrote.length ? myOpenReports(user.id, "show_word") : null;
  return (
    <div className="page-narrow">
      <p className="mb-1"><Link href={base} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
      <h1 className="type-display text-heading wrap-anywhere md:text-4xl">{LOST}</h1>
      {helping && <p className="mt-2"><Link href={`${base}/help?table=1`} className={LINK}>You help at {helping.vendor}’s table: open it</Link></p>}
      <div className="mt-5 space-y-5 text-lg leading-snug">
        {!past && (
          <Panel as="section">
            <h2 className="type-title text-xl">Missing a child?</h2>
            <div className="mt-2 space-y-2 wrap-anywhere" data-child>
              <p><b>Go to the nearest staff at once,</b> or to {where}. Say or show the child’s name, age and clothes.</p>
              <p>The rest of you stay together, and one waits where you saw the child last.</p>
              <p><b>Found a child alone?</b> {URGENT.found.first}. {URGENT.found.then} {URGENT.found.more}</p>
              <p>Nobody is missing? Agree now on a place where you all go if you lose each other.</p>
            </div>
          </Panel>
        )}
        {!past && (
          <div id={LEAVING} className="scroll-mt-20">
            <Panel as="section">
              <h2 className="type-title text-xl">{LEAVE.title}</h2>
              <div className="mt-2 space-y-2 wrap-anywhere">
                {LEAVE.lines.map((l) => <p key={l}>{l}</p>)}
                <p className="font-bold">{LEAVE.last}</p>
              </div>
            </Panel>
          </div>
        )}
        {!past && (
          <div id={BOTHERED} className="scroll-mt-20">
            <Panel as="section">
              <h2 className="type-title text-xl">{URGENT.bothered.title}</h2>
              <div className="mt-2 space-y-2 wrap-anywhere">
                <p>{show.help_desk || desk.drawn ? <><b>Go to</b> {where}. Or to the nearest staff, or the table next to you.</> : <><b>Go to the nearest staff, or the entrance.</b> Or to the table next to you.</>}</p>
                <p>Say: <b>“This person is bothering me. Please stay with me.”</b> Or show them this sentence.</p>
                <p>{URGENT.bothered.more}</p>
                <p>Under 18? Tell an adult you trust, too. In danger, call the emergency number.</p>
                <p>{cannotCall}</p>
                <p>Blocking stops messages. It does not stop somebody in the hall.</p>
                <p className="text-base text-muted">Nothing is sent to anybody when you open this page.</p>
              </div>
            </Panel>
          </div>
        )}
        {wrote.length > 0 && (
          <div id="written" className="scroll-mt-20">
            <Panel as="section">
              <h2 className="type-title text-xl">What the organizer wrote today</h2>
              <ul className="mt-2 space-y-3">
                {wrote.map((w) => (
                  <li key={w.id} className="wrap-anywhere"><b>{w.time}{w.corrected && ", corrected"}:</b> {w.text}{!runs && <Report kind="show_word" id={w.id} label="Report this" reported={reported?.has(w.id)} signInFrom={user ? undefined : `${base}/help`} />}</li>
                ))}
              </ul>
              <p className="mt-3 text-base text-muted">Not everything is written here. ShowSwap is not an alarm.</p>
            </Panel>
          </div>
        )}
        {!past && (
          <Panel as="section">
            <h2 className="type-title text-xl">{URGENT.hurt.title}</h2>
            <p className="mt-2 wrap-anywhere"><b>{URGENT.hurt.first},</b> or to {where}. {URGENT.hurt.then}</p>
            <p>{cannotCall}</p>
          </Panel>
        )}
        {!past && (
          <div id={NO_VOICE} className="scroll-mt-20">
            <Panel as="section">
              <h2 className="type-title text-xl">You do not hear or speak?</h2>
              <div className="mt-2 space-y-2 wrap-anywhere">
                <a href={STAFF_HASH} className={buttonClass({ size: "lg", block: true })} data-show-staff>{SHOW_STAFF}</a>
                {/* As the FCC says it: "only currently available in certain locations", and a "bounce-back" message where it is not. */}
                <p><b>Emergency in the United States:</b> you can text 911 in some places, but not everywhere. Write where you are and what has happened.</p>
                <p>Where it does not work, a message should come back that says so. Do not wait for it: show somebody near you this sentence: <b>“Please call 911 for me. I cannot call.”</b></p>
                {offlineEnabled() && (user ? <WordTick who={user.id} alone /> : <p>Your phone can ring when the organizer writes to everybody. It is not an alarm. <Link href={`/signin?next=${encodeURIComponent(`${base}/help`)}`} rel="nofollow" className={LINK}>Sign in for that</Link></p>)}
              </div>
            </Panel>
          </div>
        )}
        <Panel as="section">
          <h2 className="type-title text-xl">Lost or found something</h2>
          {past ? <p className="mt-2">This show is over. Write to the organizer and say what it is and where you had it last.</p> : (
            <>
              <div className="mt-2" data-help-desk>
                {show.help_desk ? <p className="wrap-anywhere">Go to the help desk: <b>{show.help_desk}</b></p>
                  : desk.drawn ? <p>Go to the <b>help desk</b>. It is on the floor map{desk.booth && <>, near booth <b>{desk.booth}</b></>}.</p>
                  : <p>This show has not named a help desk. <b>Ask at the entrance.</b></p>}
              </div>
              {desk.drawn && <p><Link href={`${base}/map`} className={LINK}>Open the floor map</Link></p>}
              <p className="mt-2">Lost a card? Ask at the last table you were at, too.</p>
            </>
          )}
        </Panel>
        <Panel as="section">
          <h2 className="type-title text-xl">Not happy with something you bought</h2>
          <ol className="mt-2 list-decimal space-y-2 pl-[1.4em]">
            <li>Speak to the vendor first. Have the booth number, the card and the time you bought it ready.</li>
            <li>{past ? "No answer? Write to the organizer." : `Still not settled? Speak to the show’s staff${show.help_desk || desk.drawn ? " at the help desk" : " at the entrance"}.`}</li>
          </ol>
          <p className="mt-3"><b>You got a wrong or a false slab in a trade?</b> <Link href="/trades" className={LINK}>Open the trade</Link> and tap “This is not the slab we agreed on”, until {WRONG_DAYS} days after the show. Then it says what to do now.</p>
          <p className="mt-3 text-base text-muted">You paid the vendor, not ShowSwap. ShowSwap takes no payments, so it cannot give money back.</p>
        </Panel>
        <div id={SORRY} className="scroll-mt-20">
          <Panel as="section">
            <h2 className="type-title text-xl">Sorry about a trade?</h2>
            <div className="mt-2 space-y-2">
              <p>{past ? "Write to the person you traded with" : <><b>Go back and ask, soon.</b> Take the card you got with you</>}. The two who traded decide: they may say yes, but they do not have to.</p>
              <p>A child made the trade? {past ? "Say so when you write." : `Go together, and say so. If you cannot agree, ask the show’s staff${show.help_desk || desk.drawn ? " at the help desk" : " at the entrance"} to talk with both of you.`}</p>
              <p><b>One says you swapped, the other says you did not?</b> <Link href="/trades" className={LINK}>Open the trade</Link> and answer there. Then it says what to do now.</p>
              <p className="text-base text-muted">ShowSwap cannot undo a trade.</p>
            </div>
          </Panel>
        </div>
        {runs ? (
          <p data-write>You run this show. <Link href={`${base}/edit`} className={LINK}>{show.help_desk ? "Change where your help desk is" : "Say where your help desk is"}</Link></p>
        ) : (
          <div data-write>
            <Button href={`/inbox/new?organizer=${show.id}`} variant="secondary" size="lg" block>Write to the organizer</Button>
            <p className="mt-2 text-base text-muted">{user ? "" : "This needs a free account. "}It can take a while until they read it.{!past && " For something urgent, walk over."}</p>
          </div>
        )}
      </div>
      {!past && <Across slug={show.slug} />}
    </div>
  );
}
