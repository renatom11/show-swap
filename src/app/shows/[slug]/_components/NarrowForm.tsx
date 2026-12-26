import Form from "next/form";
import { buttonClass } from "@/components/ui/Button";
import { NINE_UP, ONLY_TEN, gradeParam, gradeWords } from "@/lib/search/grades";
import { wishParams, type Wishes } from "@/lib/search/wishes";

const BOX = "h-12 w-full min-w-0 rounded-lg border-2 border-line-strong bg-surface px-3 text-base hover:border-ink";
const TICK = "flex min-h-11 items-center gap-3 font-bold";

const GRADES = [["", "Any"], ["1", "Graded"], [gradeParam(NINE_UP), "9 and up"], [gradeParam(ONLY_TEN), "10 only"]];

/** The filters that need a figure or a tick, at the end of "Filter and sort". `hidden`: everything else in the address. */
export function NarrowForm({ action, w, hidden }: { action: string; w: Wishes; hidden: Record<string, string> }) {
  const range = (title: string, low: ["min" | "from", string, number?], high: ["max" | "to", string, number?]) => (
    <fieldset className="min-w-0 flex-1 basis-56">
      <legend className="mb-1 text-sm font-bold text-muted">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {[low, high].map(([name, label, value]) => (
          <label key={name} className="min-w-0 flex-1 basis-24 text-sm">{label}
            <input name={name} type="text" inputMode="numeric" maxLength={10} defaultValue={value ?? ""} autoComplete="off" className={BOX} />
          </label>
        ))}
      </div>
    </fieldset>
  );
  // What was typed can be another choice than these: "PSA 9 or 10".
  const grade = wishParams(w).graded, grades = !w.grade || GRADES.some(([v]) => v === grade) ? GRADES : [...GRADES, [grade, gradeWords(w.grade)]];
  return (
    // Drawn anew when something is taken off elsewhere on the page.
    <Form key={JSON.stringify([w, hidden])} action={action} prefetch={false} scroll={false} className="max-w-2xl space-y-3 pt-3" data-narrow>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        {range("Value in dollars", ["min", "At least", w.min], ["max", "At most", w.max])}
        {range("Year of the card", ["from", "From", w.from], ["to", "To", w.to])}
      </div>
      <fieldset>
        <legend className="text-sm font-bold text-muted">Grade</legend>
        <div className="flex flex-wrap gap-x-5">
          {grades.map(([v, label]) => <label key={v} className="flex min-h-11 items-center gap-2 font-bold"><input type="radio" name="graded" value={v} defaultChecked={v === grade} className="size-6 shrink-0 accent-primary" />{label}</label>)}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-x-6">
        <label className={TICK}><input type="checkbox" name="buy" value="1" defaultChecked={w.buy} className="size-6 shrink-0 accent-primary" />Can buy here: for sale and at the show</label>
      </div>
      <button type="submit" className={buttonClass({})}>Show these cards</button>
    </Form>
  );
}
