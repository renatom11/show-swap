import type { Metadata } from "next";
import type { ReactNode } from "react";
import { RINGS_SHORT } from "@/lib/ring/when";
import Link from "@/components/Link";
import { OpensAtHash } from "@/components/OpensInView";
import { ROUTES } from "@/components/routes";
import { PageHeader } from "@/components/ui";
import { ASKS_KEPT_DAYS, MIN_ASKERS, PAPER_KEPT_DAYS, STOP_KEPT_DAYS } from "@/lib/data";
import { MIN_CROWD } from "@/lib/crowd";

export const metadata: Metadata = { title: "Who sees what", description: "What you do on ShowSwap, and who can see it." };

/**
 * Every line here is a promise. Change one only together with the code it speaks of, and look at it with a second account. What can be
 * tried without a browser is in ./page.test.ts.
 */
const LINES: readonly { id: string; what: string; who: ReactNode }[] = [
  { id: "email", what: "Your email", who: <>
    <p><b>No vendor, organizer or visitor sees it.</b> You sign in with it, and ShowSwap sends you no email.</p>
    <p>Somebody who already knows it, and types it into the sign-up form, is told that it has an account. The people who run ShowSwap can look an account up by its email, to let you back in when you are locked out.</p>
  </> },
  { id: "name", what: "Your name", who: <>
    <p><b>The people you deal with see it:</b> those you ask, write to or trade with. With a table at a show, everybody sees it. It can be any name you like, but not one that accuses other tables, or that looks like the organizer’s or ShowSwap’s. If a table has such a name from before, visitors read only its booth number until its owner picks another. If it only copies the name of another table, and has no booth number and no cards yet, it is not in the list of the show. The owner and the organizer still see it.</p>
    <p>An organizer can keep their own list of booths and names, also of vendors who have no account. Only that organizer reads it here, and it shows on no other page. An invitation they send can say the booth and the shop it is for, and nothing else of the list. Whoever joins with it gets that booth. A table that had the number before is told, and so is the organizer. If your name is not the one on the list, the organizer is asked whether it is you. The list is deleted {PAPER_KEPT_DAYS} days after the show.</p>
    <p>If an organizer takes a table off a show, its name and booth number stay closed at that show until the organizer frees them. Only that organizer reads the note, and it is deleted {STOP_KEPT_DAYS} days after the show.</p>
  </> },
  { id: "searches", what: "What you search for", who: <>
    <p><b>Nobody sees that it was you.</b> A search at a show is kept without your name or account.</p>
    <p>The vendors and the organizer of that show see numbers, like “4 people asked for this card”, once {MIN_ASKERS} different people did. The organizer also sees how many searches there were, when, and for what kind of card. All of it is deleted {ASKS_KEPT_DAYS} days after the show.</p>
  </> },
  { id: "wants", what: "Your want list", who: <>
    <p><b>Nobody can open it.</b> Vendors and organizers see numbers, never names: a vendor may read “17 people are looking for cards you own”. Fewer than {MIN_ASKERS} people are not mentioned. A note you write beside a want or a set is seen by you alone.</p>
    <p>So is what you bought. No vendor, organizer or friend sees that you tapped “I bought it”, and what you paid is only on your phone. It stays there, out of sight, when you sign out, until somebody else signs in on it. If you had asked for a hold on that card, it ends, and the vendor reads that you are not coming for it any more, not why. If it was for several and you bought some of them, it goes on for the rest.</p>
    <p>If you show a vendor your code at the table, look through binders with somebody, join trade night or share wants with friends, that person sees the cards that match, or the ones you ticked. With a table at a show, visitors who own a card you look for are told so. You can switch that off in My case, under Across the table.</p>
  </> },
  { id: "cards", what: "Your cards", who: <>
    <p><b>Nobody sees them until you show them.</b> A card you put in a case at a show is public, and so is the note buyers can read. A note that came with an imported file stays with you unless you say otherwise. The SKU in your file and the place you keep a card in are seen by you and whoever helps at your table, and by nobody else.</p>
    <p>If a vendor shows a card of yours in their case, that vendor knows it is yours. Everybody else reads “Shown for a collector”.</p>
    <p>Of a card you have several of, visitors read “More than one”. You and whoever helps at your table see how many, and somebody you hold several for reads how many you keep for them. You can switch “Show how many” on in My case.</p>
    <p>If you leave one card in your cases at two shows on the same day, visitors read on it that it is listed at the other show too, until you decide. Held for somebody at one of them, it reads “On hold” at the other, and not for whom.</p>
    <p>In a trade, the other person sees the cards that are in it, and once everybody in it has agreed, the cert numbers of the slabs. If you say that you got another card than agreed, only the people in that trade read it. It is no mark on anybody’s table. If you show a code, or sit down at trade night, the other person sees the few of your cards that matter to them.</p>
  </> },
  { id: "walk", what: "Your walk", who: <>
    <p><b>No vendor and no organizer sees your route.</b> ShowSwap does not ask your phone where you are.</p>
    <p>A vendor who steps away sees how many people are on their way, by name only if they agreed a time. The map shows which aisles are full, from {MIN_CROWD} people on and without a number. The organizer sees which rows walks went to. Friends you hunt together with see your next stop, where and when you agreed to meet, and what you answer to that. That you have seen it is told to nobody.</p>
  </> },
  { id: "hold", what: "A hold, and when you will come", who: <>
    <p><b>A card put aside for somebody at the table:</b> the vendor and whoever helps there can write a word for whom, like “red cap”, and when they are back. Only the vendor and today’s helpers read it. You read that the vendor is holding the card for someone, as always. The word is deleted when the card is sold or let go, and at the latest when the show closes that day.</p>
    <p><b>The vendor sees your name, your message, your time and how many you ask for.</b> So does somebody who helps at that table for the day. If you ask a vendor to bring a card, they see your name and the day you come.</p>
    <p>Everybody else sees “On hold”, and not for whom. How many the vendor keeps for you is read by you alone; how many there are in all is not said, whatever number you ask for. If the card goes to somebody else, you hear that it is gone, and not who has it. If a vendor says that you came for a card and it was not you, say so under Holds: it then counts for nobody, and the vendor reads that you said so. If you take a number in a line, the table sees the number, and the card if you say which. If you say that you can’t hear them call, whoever is at that table reads it when your number is called, and nobody else. It is deleted as soon as you were there or the number is over. Everybody else sees how many wait there. Nobody sees your name.</p>
  </> },
  { id: "messages", what: "Your messages", who: <>
    <p><b>You and the person you write to.</b> No organizer. Somebody who helps at a vendor’s table reads only that there is a question about a card, not what it says and not who asks. When you ask what shape a card is in, the vendor can put their own answer on the card for everybody, but not your question or your name. Somebody with a table can choose that new people don’t write to them first: you can then still ask them to hold a card, with a time and no note. If one of you reports a message, the people who run ShowSwap read that message. If you report a table, the show’s organizer reads your words only when you say so, and not your name.</p>
    <p>What the organizer writes to everybody at the show, everybody can read on that show’s pages until it ends. If you said “I’m going”, or have a number, a hold or a table there, it is on your other pages too. The organizer does not see who read it, or how many did, and not whose phone rings for it. It is not an alarm: many people see it late, or not at all.</p>
    <p><b>Your locked phone</b> rings only if you turned that on in Alerts. {RINGS_SHORT} The organizer’s words only if you ticked that too. The screen then says what happened, and for the organizer’s words which show it is. Never who, which card, or what somebody wrote.</p>
  </> },
  { id: "children", what: "Children", who: <>
    <p><b>Looking for cards, the floor map and the kids’ hunt need no account.</b> ShowSwap does not ask whether a child is using it, and keeps nothing about one. The name on the certificate of a kids’ hunt stays on your phone.</p>
    <p>The simplest way is the parent’s phone and the parent’s account. The child’s cards go in there too, and other people read the name the parent chose, not the child’s.</p>
    <p>Nobody can write first to somebody who only looks around. People can write to you once you do something others see: have a table, run a show, ask for a hold, show, lend or trade cards, ask for a second look or offer one, or report a missing slab.</p>
    <p>To stop somebody from writing to you: open the conversation, tap “Report or block” under the messages, then “Block”. They are not told. You can take it back under Account.</p>
    <p>At a trade night you sit with people you do not know. Go there together with your child.</p>
  </> },
  { id: "deleted", what: "If you delete your account", who: <>
    <p><b>Your email, name, want list, walk and messages are deleted at once,</b> and your cards with them. You do it yourself, under Account.</p>
    <p>What stays has no name on it: a hold or trade that was completed, with its cards, in the other person’s records. In a conversation they see that there were messages, not what you wrote. What others typed themselves stays as they wrote it. If a trade is not settled, they still read who said what in it, without your name, and can answer. You can’t open it any more, so keep a copy first. A show you listed stays if other vendors have a table there.</p>
  </> },
];

/** The short of it, for whoever has a table: on one screen of a phone. Everything a table's page shows belongs in the first list. */
const SEEN = ["The name you chose, and your booth", "What you write about yourself and your table, and photos of your case", "Your cards, and how many are sold", "When you are away, and until when"];
const UNSEEN = ["Your email", "What you search for", "What you paid", "Your walk (friends you hunt with see your next stop)"];
const Short = ({ id, title, lines }: { id: string; title: string; lines: readonly string[] }) => (
  <section aria-labelledby={id}>
    <h2 id={id} className="type-title text-lg leading-tight">{title}</h2>
    <ul className="mt-1 list-disc space-y-0.5 pl-5 leading-snug">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
  </section>
);

/** Nothing here depends on who is looking, so it reads the same before and after signing up. */
export default function WhoSeesWhatPage() {
  return (
    <div className="page-narrow">
      <PageHeader title="Who sees what" subtitle="What you do on ShowSwap, and who can see it." />
      <div className="space-y-3" data-short>
        <Short id="seen" title="With a table, anybody can see" lines={SEEN} />
        <Short id="unseen" title="Nobody at a show can see" lines={UNSEEN} />
        <p className="leading-snug">The site never asks your age.</p>
      </div>
      <p className="mt-3 leading-snug"><b>Under 18 and selling?</b> Use a shop name, not your full name, and leave your age and phone number out of messages.</p>
      <h2 className="type-title mt-8 mb-2 text-xl">All of it, one by one</h2>
      <OpensAtHash />
      <div className="divide-y divide-line border-y border-line">
        {LINES.map((l) => (
          <details key={l.id} className="group" suppressHydrationWarning>
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
              <h3 className="type-title text-lg">{l.what}</h3>
              <span aria-hidden="true" className="text-xl leading-none transition-transform group-open:rotate-180">⌄</span>
            </summary>
            <div id={l.id} className="space-y-2 pb-5 wrap-anywhere">{l.who}</div>
          </details>
        ))}
      </div>
      <p className="mt-5 text-muted">
        All of this is kept on ShowSwap’s server. The people who run it have no page that shows them your messages, your walk or your want list, but whoever looks after the server could read what is on it.
      </p>
      <p className="mt-3 text-muted">This page says in plain words how ShowSwap works today. It is not a contract or a legal notice.</p>
      <p className="mt-3"><Link href={ROUTES.shows} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">See the shows</Link></p>
    </div>
  );
}
