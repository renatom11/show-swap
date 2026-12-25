// The line next to a table's name, and the one tick below it. With the tick the line is asked for in other words, without JavaScript too.
import { Textarea } from "@/components/ui";
import { LINE_ASKS, LINE_LABEL, NO_CARDS_TICK } from "@/lib/tables/none";

/** Around the form, for what only holds with cards: `UNLESS_NONE` on it, and it goes with the tick. */
export const NONE_GROUP = "group/none", UNLESS_NONE = "group-has-[input[name=none]:checked]/none:hidden";
const WITH_NONE = "hidden group-has-[input[name=none]:checked]/none:inline";

export function LineField({ hint, line, none, tick = true }: {
  hint: string; line?: string;
  /** The table has said it already: then what stands here is the way back. */
  none?: boolean;
  /** Not over a case with cards in it. */
  tick?: boolean;
}) {
  return (
    <div className={`${NONE_GROUP} space-y-2`}>
      <Textarea label={none ? LINE_ASKS : <><span className={UNLESS_NONE}>{LINE_LABEL}</span><span className={WITH_NONE}>{LINE_ASKS}</span></>} name="blurb" defaultValue={line} key={`t-${line}`} optional maxLength={300} rows={2} hint={hint} />
      {none && <input type="hidden" name="none" value="1" />}
      {(none || tick) && (
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name={none ? "cards" : "none"} value="1" key={none ? "cards" : "none"} className="size-6 shrink-0 accent-primary" />
          <span className="leading-snug">{none ? "We have cards after all" : NO_CARDS_TICK}</span>
        </label>
      )}
    </div>
  );
}
