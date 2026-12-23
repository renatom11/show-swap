import { ActionForm } from "@/app/cards/_components/ActionForm";
import { declineStoryAction, saveStoryAction } from "@/app/cards/story-actions";
import { SubmitButton, Textarea } from "@/components/ui";
import { MAX_STORY } from "@/lib/data";

/** The owner's few words about a personal collection card. Always says that everyone can read them. */
export function StoryForm({ cardId, name, story, canDecline }: { cardId: number; name: string; story: string; canDecline?: boolean }) {
  return (
    <div>
      <ActionForm action={saveStoryAction.bind(null, cardId)} className="space-y-3">
        <Textarea
          key={story} label={`The story of your ${name}`} name="story" defaultValue={story} rows={3} maxLength={MAX_STORY}
          placeholder="Pulled this in 1999, first pack my dad bought me"
          hint="Public: it goes on the card’s placard, for everyone to read. One or two lines on how you got it, or why you keep it."
        />
        <SubmitButton size="sm" pendingLabel="Putting it up…">{story ? "Save" : "Put it on the placard"}</SubmitButton>
      </ActionForm>
      {canDecline && (
        <ActionForm action={declineStoryAction.bind(null, cardId)}>
          <button type="submit" className="mt-1 min-h-11 text-sm font-bold underline decoration-line-strong decoration-2 underline-offset-4">Not this one</button>
        </ActionForm>
      )}
    </div>
  );
}
