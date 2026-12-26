import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { LoopPanel } from "@/app/shows/[slug]/loops/LoopPanel";
import { PrintButton } from "@/components/signs/PrintButton";
import { EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ownValues, unsettled } from "@/lib/data";
import { formatDateRange, showToday } from "@/lib/format";
import { TradeCard } from "../_components/TradeCard";

export const metadata: Metadata = { title: "Trades that are not settled" };

// Only while this page is shown: other pages print with the site around them as usual.
const CSS = `
  @page { margin: 12mm; }
  @media print {
    :root { color-scheme: light; }
    body { display: block !important; min-height: 0 !important; padding: 0 !important; background: #fff !important; color: #000 !important; }
    body > :not(main), main .no-print, main form { display: none !important; }
    main .page-narrow { padding: 0 !important; max-width: none !important; }
  }`;

/** The pages of the trades that are not settled, on paper or in a file: for somebody who deletes their account. */
async function CopyPage() {
  const user = await requireUser("/trades/copy");
  const { trades, loops } = unsettled(user.id);
  const values = ownValues(trades.flatMap((t) => [...t.give, ...t.get]).flatMap((c) => c.card_id ?? []));
  const day = showToday(null), today = formatDateRange(day, day);
  return (
    <div className="page-narrow">
      <style>{CSS}</style>
      <p className="no-print mb-1"><Link href="/account" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>Account</Link></p>
      <h1 className="type-display text-heading">Trades that are not settled</h1>
      {trades.length + loops.length === 0 ? <EmptyState title="Nothing is open">All your trades are settled.</EmptyState> : (
        <>
          <p className="mt-1 mb-4">{user.name}’s copy: the cards, the cert numbers, and who said what and when. Made on {today}.</p>
          <div className="no-print mb-6">
            <PrintButton>Print or save</PrintButton>
            <p className="mt-2 text-sm text-muted">To save it, choose “Save as PDF” where your phone or computer asks for a printer.</p>
          </div>
          <div className="space-y-6">
            {trades.map((t) => <TradeCard key={t.id} trade={t} me={user.id} values={values} />)}
            {loops.map(({ show, loop }) => <LoopPanel key={loop.id} loop={loop} show={show} me={user.id} deals={[]} />)}
          </div>
        </>
      )}
    </div>
  );
}

export default withWordAlong(CopyPage);
