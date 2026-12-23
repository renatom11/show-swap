import { ActionForm } from "@/app/cards/_components/ActionForm";
import { plural } from "@/components/format";
import { Input, Notice, Panel, SubmitButton } from "@/components/ui";
import type { LotPage } from "@/lib/data";
import { lotAction } from "../actions";
import { CardLine } from "./SplitPanel";

const more = "flex min-h-12 w-fit items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4";

/** The vendor's side of a lot: the group that wants it, and the few things that can happen to it. */
export function VendorPanel({ page }: { page: LotPage }) {
  const { lot, split: s } = page;
  const act = lotAction.bind(null, lot.id, s?.id ?? 0);
  const group = s && (s.status === "agreed" || s.status === "held") ? s : null;
  const names = (s?.people ?? []).map((p) => p.name);
  const all = names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const byId = new Map(lot.cards.map((c) => [c.id, c]));

  if (lot.status !== "standing") {
    return <Notice>{lot.status === "sold" ? (s?.status === "done" ? `Sold to ${all}. Each of them can add their own cards to their collection.` : "You marked this lot as sold.") : "You broke this lot up. Its cards can be had one by one."}</Notice>;
  }
  return (
    <div className="space-y-5">
      {group && (
        <section className="overflow-hidden rounded-xl border-2 border-line-strong bg-surface">
          <div className={group.status === "held" ? "bg-sale-bg px-4 py-3 text-sale-fg" : "bg-reserved-bg px-4 py-3 text-reserved-fg"}>
            <h2 className="type-title text-xl wrap-anywhere">{group.status === "held" ? `Held for ${all}` : `${all} want the whole lot between them`}</h2>
            <p className="font-semibold">They come to your table at {group.when}.</p>
          </div>
          <div className="p-4">
            <ActionForm action={act}>
              <div className="flex flex-wrap gap-2">
                <SubmitButton name="op" value={group.status === "held" ? "sold-group" : "hold"} className="flex-1" pendingLabel="Saving…">{group.status === "held" ? "Sold to them" : "Hold it for them"}</SubmitButton>
                <SubmitButton name="op" value="let-go" variant="secondary">{group.status === "held" ? "Stop holding it" : "Not this time"}</SubmitButton>
              </div>
            </ActionForm>
            <p className="mt-2 text-sm text-muted">
              {group.status === "held" ? "One tap for the whole lot. Each of them can then add their own cards to their collection." : "The price is settled at your table, as always. How they share it is up to them."}
            </p>
            <details className="mt-2">
              <summary className={more}>Who gets what</summary>
              <div className="space-y-4 pb-2">
                {group.people.map((p) => (
                  <div key={p.id}><h3 className="font-bold wrap-anywhere">{p.name}</h3><ul className="mt-1 space-y-2">{p.cards.map((c) => <li key={c}><CardLine card={byId.get(c)!} /></li>)}</ul></div>
                ))}
                {group.left.length > 0 && <div><h3 className="font-bold">Nobody yet</h3><ul className="mt-1 space-y-2">{group.left.map((c) => <li key={c}><CardLine card={byId.get(c)!} /></li>)}</ul></div>}
              </div>
            </details>
          </div>
        </section>
      )}
      <Panel title="Your lot">
        <p className="text-muted">
          No card of it can be held or sold on its own while it stands. {!group && "ShowSwap looks for people at the show who want most of it between them, and asks you to hold it when they all agree."}
        </p>
        <div className="mt-2 divide-y divide-line">
          <details>
            <summary className={more}>{group ? "Sold to somebody else" : "Sold at the table"}</summary>
            <ActionForm action={act} className="pb-4">
              <p className="mb-2 text-sm">All {lot.size} cards are marked as sold.{group && ` ${all} are told that it is gone.`}</p>
              <SubmitButton name="op" value="sold-other" variant={group ? "danger" : "primary"} size="sm" pendingLabel="Saving…">Yes, the whole lot is sold</SubmitButton>
            </ActionForm>
          </details>
          <details>
            <summary className={more}>Change the name or the line</summary>
            <ActionForm action={act} className="space-y-3 pb-4">
              <Input label="Name" name="name" defaultValue={lot.name} key={`n-${lot.name}`} maxLength={60} required />
              <Input label="One line about it" name="note" defaultValue={lot.note} key={`l-${lot.note}`} maxLength={140} optional hint="No price: people ask at the table." />
              <SubmitButton name="op" value="rename" variant="secondary" size="sm">Save</SubmitButton>
            </ActionForm>
          </details>
          <details>
            <summary className={more}>Take cards out</summary>
            <ActionForm action={act} className="pb-4">
              {group && <p className="mb-2 text-sm font-bold">This ends the group: they agreed on the lot as it is.</p>}
              <ul>
                {lot.cards.map((c) => (
                  <li key={c.id}>
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 py-1">
                      <input type="checkbox" name="card" value={c.show_card_id ?? ""} className="size-5 shrink-0 accent-primary" />
                      <span className="min-w-0"><CardLine card={c} /></span>
                    </label>
                  </li>
                ))}
              </ul>
              <SubmitButton name="op" value="take-out" variant="secondary" size="sm" className="mt-2">Take the ticked cards out</SubmitButton>
            </ActionForm>
          </details>
          <details>
            <summary className={`${more} text-danger-text`}>Break the lot up</summary>
            <ActionForm action={act} className="pb-4">
              <p className="mb-2 text-sm">The {plural(lot.size, "card")} stay in your case and can be had one by one.{group && ` The hold for ${all} ends, and they are told.`}</p>
              <SubmitButton name="op" value="break-up" variant="danger" size="sm">Yes, break it up</SubmitButton>
            </ActionForm>
          </details>
        </div>
      </Panel>
    </div>
  );
}
