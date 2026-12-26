import { Input } from "@/components/ui/Field";
import { ASIDE_HINT, BACK_AT, MAX_ASIDE_WORD, type AsideNote } from "@/lib/aside-words";

const PICK = "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border-2 border-line-strong bg-surface px-3 font-bold has-checked:border-ink has-checked:bg-sunken has-focus-visible:outline-3 has-focus-visible:outline-focus";
/** "For whom?" and "Back at", beside a card that is put aside. Both can stay empty. `backs`: the times there are still today (backTimes in src/lib/data/aside.ts). */
export function AsideFields({ backs, note }: { backs: readonly string[]; note?: AsideNote }) {
  const picks = [...(note?.back ? [["keep", note.back.replace(/^at /, "")]] : []), ...BACK_AT.filter(([k]) => backs.includes(k)), ...(note?.back ? [["", "No time"]] : [])];
  return (
    <div className="space-y-3">
      <Input label="For whom?" name="word" optional maxLength={MAX_ASIDE_WORD} placeholder="Red cap" defaultValue={note?.word} autoComplete="off" hint={ASIDE_HINT} />
      {picks.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 font-bold">Back at</legend>
          <div className="flex flex-wrap gap-2">
            {picks.map(([value, label]) => <label key={value} className={PICK}><input type="radio" name="back" value={value} defaultChecked={value === "keep"} className="size-5 shrink-0 accent-primary" />{label}</label>)}
          </div>
        </fieldset>
      )}
    </div>
  );
}
