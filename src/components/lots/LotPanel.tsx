import { Button, Panel } from "@/components/ui";
import type { LotTag } from "@/lib/data";

/** On the page of a card that goes together with others: where the lot is, instead of a hold or a trade for this card alone. */
export function LotPanel({ lot, mine, vendorName }: { lot: LotTag; mine: boolean; vendorName: string }) {
  const rest = lot.size - 1;
  return (
    <Panel as="section" title={`In a lot of ${lot.size}`}>
      <p className="mb-4 wrap-anywhere">
        {mine
          ? <>It goes together with {rest} others in “{lot.name}”. To hold or sell it alone, take it out of the lot.</>
          : <>{vendorName} sells it together with {rest} others: “{lot.name}”. Want only this one? ShowSwap can find people here who want the rest.</>}
      </p>
      <Button href={`/shows/${lot.show_slug}/lots/${lot.lot_id}`} block>{mine ? "Go to the lot" : "See the lot"}</Button>
    </Panel>
  );
}
