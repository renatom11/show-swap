import Form from "next/form";
import { buttonClass } from "@/components/ui/Button";
import type { Wishes } from "@/lib/search/wishes";

const BOX = "h-12 w-full min-w-0 rounded-lg border-2 border-line-strong bg-surface px-3 text-base hover:border-ink";
const TICK = "flex min-h-11 items-center gap-3 font-bold";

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
  return (
    // Drawn anew when something is taken off elsewhere on the page.
    <Form key={JSON.stringify([w, hidden])} action={action} prefetch={false} scroll={false} className="max-w-2xl space-y-3 pt-3" data-narrow>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        {range("Market value in dollars", ["min", "At least", w.min], ["max", "At most", w.max])}
        {range("Year of the card", ["from", "From", w.from], ["to", "To", w.to])}
      </div>
      <div className="flex flex-wrap gap-x-6">
        <label className={TICK}><input type="checkbox" name="graded" value="1" defaultChecked={w.graded} className="size-6 shrink-0 accent-primary" />Graded only</label>
        <label className={TICK}><input type="checkbox" name="buy" value="1" defaultChecked={w.buy} className="size-6 shrink-0 accent-primary" />Can buy here: for sale and at the show</label>
      </div>
      <button type="submit" className={buttonClass({})}>Show these cards</button>
    </Form>
  );
}
