// Two answers about one trade that do not fit. The same words for everybody in it, in a trade between two and between three: nobody is
// addressed as the guilty one, the site decides nothing, marks nobody and writes to nobody.
import type { ReactNode } from "react";
import Link from "@/components/Link";
import { minuteAt, type Out, type Said } from "@/lib/data";
import { DEFAULT_TIMEZONE, dayText, showPhase, showToday } from "@/lib/format";
import { clockText } from "@/lib/route";
import type { Show } from "@/lib/types";
import { deskOnMap } from "./desk";

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const SAYS: Record<Said["said"], string> = { yes: "says you swapped the cards", no: "says you did not swap", back: "took back that you swapped", "": "has not answered",
  agreed: "agreed to the trade", stopped: "stopped the trade", has: "says that", has_it: "says yes, they have", has_not: "says no, they do not have", got_back: "has",
  wrong: "says that", wrong_yes: "says yes, it was another card", wrong_no: "says no, it was the right card", settled: "says that it is settled",
  gave_back: "gave", both_back: "says that you both have your own cards again",
  says_gave: "says that", have_again: "says yes,", not_again: "says no,", claim_off: "took that back", have_own: "says that they have their own again" };
const END: Partial<Record<Said["said"], string>> = { got_back: " back" };

export interface DisagreeProps {
  people: number;
  /** Null: that show is gone. */
  show: Show | null;
  me: number;
  answers: readonly Said[];
  /** False: somebody has taken their answer back. Then only what was said stands here. */
  split: boolean;
  /** There is a slab in it. */
  graded: boolean;
  /** What "I still have it" does, for whoever has that button. */
  still?: { label: string; does: string } | false;
  /** It was stopped, and somebody says that somebody else has their card. */
  out?: Pick<Out, "mine" | "asked" | "denied">;
  /** It took place, and somebody says that they got another card. */
  wrong?: Pick<Out, "mine" | "asked" | "denied">;
  /** You all say that it was another card. */
  agreed?: boolean;
  /** Somebody says that a card was given back, and not everybody has said yes to it: how it stands, and what is asked. */
  back?: ReactNode;
  /** Somebody has said no to that. */
  denied?: boolean;
  /** Somebody else in it has deleted their account. */
  left?: boolean;
  /** Whoever is looking has not said anything yet. */
  asked?: boolean;
  level?: "h2" | "h3" | "h4";
  /** The buttons that change the answer of whoever is looking. */
  children?: ReactNode;
}
export function Disagree({ people, show, me, answers, split, graded, still, asked, out, wrong, left, agreed: another, back, denied, level: Heading = "h4", children }: DisagreeProps) {
  const agreed = another && !back, open = back ? { denied } : out ?? wrong, over = show !== null && showPhase(show) === "past", them = graded ? "slabs" : "cards";
  const said = (
    <ul className="space-y-1" aria-label="Who said what">
      {answers.map((a, i) => (
        <li key={i} className="wrap-anywhere"><b>{a.name}</b> {SAYS[a.said]}{a.what && ` ${a.what}`}{END[a.said]}{a.at && <span className="text-muted">, <time dateTime={a.at}>{when(show, a.at)}</time></span>}</li>
      ))}
    </ul>
  );
  if (!split) return <div className="text-sm" data-said>{said}</div>;
  return (
    <section className="space-y-3 rounded-lg border-2 border-line-strong p-3" data-disagree>
      {said}
      <Heading className="type-title text-lg">{agreed || (open && !open.denied) ? (back ? "Has everybody their own card again?" : out ? "A card is not back yet. What now?" : "Not the card you agreed on? What now?") : `${people === 2 ? "You two" : "You three"} do not agree. What now?`}</Heading>
      {agreed && <p data-agreed><b>You {people === 2 ? "both say" : "agree"} that it was another card.</b> {over ? `Give each other the ${people === 2 ? `two ${them}` : them} back` : `Bring ${people === 2 ? "both" : "the"} ${them} back to the table`}, or swap the right one. Then say here which it was.</p>}
      {back && <p className="wrap-anywhere" data-gave>{back}</p>}
      {!agreed && <p>ShowSwap does not know {back ? "where the cards are" : out ? "where the card is" : wrong ? "which card it was" : "what happened"} and does not decide who is right.{wrong && ` The trade stays as it is. Only you ${people === 2 ? "two" : "three"} can read this.`}</p>}
      {left && <Left people={people} />}
      <div>
        {back ? null : wrong ? (wrong.mine || wrong.asked !== null) && <p><b>{wrong.mine ? "Is it settled?" : wrong.asked ? "Pressed the wrong answer?" : "Is that right?"}</b> {wrong.mine ? "Then say so here." : wrong.asked ? "Change it here." : "Answer here."}</p> : out ? (out.mine || out.asked !== null) && <p><b>{out.mine ? "Do you have it again?" : out.asked ? "Pressed the wrong answer?" : "Is that right?"}</b> {out.mine ? "Then say so here." : out.asked ? "Change it here." : "Answer here."}</p> : asked ? <p><b>Did you swap?</b> You have not answered yet.</p> : <p><b>Pressed the wrong answer?</b> {children ? "Change it here." : left ? "You cannot change it here any more." : "Tell the other one in the conversation."}</p>}
        {children && <div className="mt-2">{children}</div>}
        {still && <p className="mt-1 text-sm text-muted">“{still.label}” takes your own answer back, and {still.does}</p>}
      </div>
      {show && over ? (
        show.organizer_id === me ? null : <p><b>The show is over.</b> <Link href={`/inbox/new?organizer=${show.id}`} className={LINK}>Write to the organizer</Link></p>
      ) : (
        <p className="wrap-anywhere"><b>Still in the hall?</b> Go to {desk(show)} Show them this page. It has the cards{graded && ", the cert numbers"}, and who said what and when.</p>
      )}
      <p><b>Stay where people are.</b> Do not follow anybody, and do not take a card back yourself.</p>
      {wrong && !back && graded && <p><b>Compare the numbers.</b> The label on each slab must say the number on this page. Keep a slab as it is: do not open it.</p>}
      <p><b>{wrong ? "It is not settled?" : "A card is gone and it is not settled?"}</b> Report it to the police.{graded && " They will want the cert number. Tell the grading company too."}</p>
    </section>
  );
}

/** No answer comes any more. What the one who stays can do does not need the other one. */
export function Left({ people = 2 }: { people?: number }) {
  return <p data-left><b>{people === 2 ? "This person has" : "Somebody in this trade has"} left ShowSwap.</b> They cannot answer here or read this. You can still give or change your own answer, and show this page to staff or the police.</p>;
}

function desk(show: Show | null): ReactNode {
  if (show?.help_desk) return <>the help desk now: <b>{show.help_desk.replace(/[.\s]+$/, "")}</b>.</>;
  const map = show ? deskOnMap(show.id) : { drawn: false, booth: "" };
  return map.drawn ? <>the help desk now{map.booth && <>, near booth <b>{map.booth}</b></>}.</> : "the nearest staff now.";
}
/** By the clock at the show: it is read out at its help desk. */
const when = (show: Show | null, at: string) => `${clockText(minuteAt({ timezone: show?.timezone ?? DEFAULT_TIMEZONE }, at))} on ${dayText(showToday(show?.timezone, at))}`;
