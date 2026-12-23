// "Hunt together" on the walk and on its own page: the three answers for a friend's card, and what a friend found for you.
import Link from "@/components/Link";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { answerAction, replyAction } from "@/app/shows/[slug]/together/actions";
import { SubmitButton } from "@/components/ui";
import type { HuntFound, Says, WalkItem } from "@/lib/data";

const SAID: Record<Says, string> = { good: "it’s here and looks good", poor: "it’s here, but not great", gone: "it’s gone" };
const and = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Under a card somebody else looks for. */
export function LookForFriend({ showId, showCardId, friends, live }: { showId: number; showCardId: number; friends: NonNullable<WalkItem["friends"]>; live: boolean }) {
  if (!live) return null;
  const who = and(friends.names);
  if (friends.says) {
    return (
      <ActionForm action={answerAction.bind(null, showId, showCardId)} className="mt-1 flex flex-wrap items-center gap-x-3">
        <p role="status" className="min-w-0 font-bold">
          You told {who}: {SAID[friends.says]}.{friends.coming.length > 0 && ` ${and(friends.coming)} ${friends.coming.length > 1 ? "are" : "is"} coming.`}
        </p>
        <button type="submit" name="says" value="undo" className="min-h-11 underline decoration-2 underline-offset-4">Change</button>
      </ActionForm>
    );
  }
  return (
    <ActionForm action={answerAction.bind(null, showId, showCardId)} className="mt-2 flex flex-wrap gap-2">
      <SubmitButton name="says" value="good" variant="secondary" pendingLabel="Telling them…">It’s here, looks good</SubmitButton>
      <SubmitButton name="says" value="poor" variant="secondary" pendingLabel="Telling them…">It’s here, not great</SubmitButton>
      <SubmitButton name="says" value="gone" variant="secondary" pendingLabel="Telling them…">Gone</SubmitButton>
    </ActionForm>
  );
}

/** "Sam found your Umbreon", with what to say to it. */
export function FoundForYou({ found, showId, base }: { found: HuntFound; showId: number; base: string }) {
  const { entry } = found, held = entry.status === "reserved";
  return (
    <div>
      <div className="flex gap-3">
        <div className="w-13 shrink-0"><CardFace card={entry} compact /></div>
        <div className="min-w-0 flex-1">
          <p className="type-title text-base wrap-anywhere">{found.by} says {SAID[found.says]}</p>
          <p className="mt-0.5 leading-snug wrap-anywhere">
            <Link href={`${base}/cards/${entry.show_card_id}`} className="underline underline-offset-4">{found.title}</Link>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-2"><BoothTag booth={entry.booth} /><span className="min-w-0 wrap-anywhere">{entry.vendor_name}</span></p>
        </div>
      </div>
      <ActionForm action={replyAction.bind(null, showId, entry.show_card_id)} className="mt-3 flex flex-wrap gap-2">
        {found.says === "gone" ? <SubmitButton name="reply" value="pass" variant="secondary" pendingLabel="One moment…">Got it</SubmitButton> : (
          <>
            {!held && <SubmitButton name="reply" value="hold" pendingLabel="Asking…">Ask them to hold it</SubmitButton>}
            <SubmitButton name="reply" value="coming" variant="secondary" pendingLabel="One moment…">I’m coming</SubmitButton>
            <SubmitButton name="reply" value="pass" variant="ghost" pendingLabel="One moment…">Pass</SubmitButton>
          </>
        )}
      </ActionForm>
      {held && found.says !== "gone" && <p className="mt-1 text-sm text-muted">It is on hold for somebody right now.</p>}
    </div>
  );
}
