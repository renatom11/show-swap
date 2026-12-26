import Link from "@/components/Link";
import { cx } from "@/components/cx";
import { WayList } from "@/components/WayList";
import { SubmitButton } from "@/components/ui";
import { ActionForm } from "../../cards/_components/ActionForm";
import { cameAction } from "@/app/handover/actions";
import { waitingAction } from "../actions";
import type { NowItem, Tool } from "../[slug]/caseTop";

/** Lines shown before the rest folds away, so the cards stay within reach. */
const SHOWN = 3;

function Line({ item }: { item: NowItem }) {
  if (item.puts) {
    return (
      <li className="px-3 py-2.5 md:px-4">
        <ActionForm action={waitingAction.bind(null, item.puts)}>
          <p className="mb-2 font-bold wrap-anywhere">{item.text}</p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton name="op" value="in" pendingLabel="Adding…">Put {item.text.startsWith("1 ") ? "it" : "them"} in my case</SubmitButton>
            <SubmitButton name="op" value="out" variant="secondary" pendingLabel="One moment…">{item.text.startsWith("1 ") ? "It stays" : "They stay"} out</SubmitButton>
          </div>
        </ActionForm>
      </li>
    );
  }
  if (item.deal) {
    return (
      <li className="px-3 py-2.5 md:px-4">
        <ActionForm action={cameAction.bind(null, item.deal)}>
          <p className="mb-2 font-bold wrap-anywhere">{item.text}</p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton name="op" value="in" pendingLabel="Adding…">Add it to my cards</SubmitButton>
            <SubmitButton name="op" value="out" variant="secondary" pendingLabel="One moment…">Do not add it</SubmitButton>
          </div>
        </ActionForm>
      </li>
    );
  }
  return (
    <li>
      <Link href={item.href} prefetch={item.person ? false : undefined} className={cx("flex min-h-12 items-center gap-3 px-3 py-1.5 leading-tight md:px-4", item.person ? "bg-primary text-on-primary hover:bg-primary-hover" : "hover:bg-sunken")}>
        {/* No red: the order says what is urgent, and only somebody at the table stands out. */}
        {!item.person && item.count && item.count > 1 ? <span className="type-number min-w-7 shrink-0 rounded-full bg-sunken px-1.5 text-center text-base leading-7 text-ink">{item.count}</span> : null}
        <span className="min-w-0 flex-1 font-bold wrap-anywhere">{item.text}</span>
        <span aria-hidden="true" className="shrink-0 text-xl font-bold">→</span>
      </Link>
    </li>
  );
}

/** "Needs you now". Read out when it changes: it does so by itself when somebody comes to the table. */
export function NowList({ items }: { items: NowItem[] }) {
  const waiting = items.some((i) => !i.quiet);
  const rest = items.slice(SHOWN);
  const list = "divide-y divide-line";
  return (
    <section aria-labelledby="now-title" className="mb-4">
      <h2 id="now-title" className={cx("type-title mb-1.5 text-lg", !waiting && "sr-only")}>Needs you now</h2>
      <div aria-live="polite">
        {items.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface px-3 py-2.5 text-muted md:px-4">Nobody is waiting for you. This fills by itself.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border-2 border-line-strong bg-surface">
            <ul className={list}>{items.slice(0, SHOWN).map((i) => <Line key={i.key} item={i} />)}</ul>
            {rest.length > 0 && (
              <details className="border-t border-line">
                <summary className="flex min-h-11 items-center px-3 font-bold underline decoration-line-strong decoration-2 underline-offset-4 md:px-4">{rest.length} more</summary>
                <ul className={cx(list, "border-t border-line")}>{rest.map((i) => <Line key={i.key} item={i} />)}</ul>
              </details>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** The four tools of the moment. */
export function ToolRow({ tools }: { tools: Tool[] }) {
  return (
    <ul aria-label="Tools for now" className="mb-1.5 grid grid-cols-[repeat(auto-fit,minmax(min(4.75rem,100%),1fr))] gap-1.5 md:mb-2 md:grid-cols-4 md:gap-2">
      {tools.filter((t) => t.daily).map((t) => <ToolLink key={t.title} tool={t} className="flex" />)}
    </ul>
  );
}
/** And every other one, folded and grouped like the ways into a show. */
export function MoreTools({ tools }: { tools: Tool[] }) {
  return <WayList title="Everything for this show" ways={tools} order={["table", "trade", "find"]} />;
}
function ToolLink({ tool: t, className }: { tool: Tool; className: string }) {
  return (
    <li className={cx("min-w-0", className)}>
      <Link
        href={t.href} prefetch={false}
        className="flex min-h-16 w-full min-w-0 flex-col items-center justify-center gap-1 rounded-lg border border-line-strong bg-surface px-1 py-1.5 text-center hover:border-ink md:min-h-14 md:flex-row md:justify-start md:gap-2.5 md:px-3 md:text-left"
      >
        <t.icon className="size-5 shrink-0 text-muted md:size-6" />
        <span className="min-w-0 text-xs leading-tight font-bold md:text-base">
          {t.title}{t.short && <span className="font-semibold text-muted tabular-nums md:hidden"> {t.short}</span>}
          <span className="hidden text-sm font-normal text-muted md:block">{t.note}</span>
        </span>
      </Link>
    </li>
  );
}
