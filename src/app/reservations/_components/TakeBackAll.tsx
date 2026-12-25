"use client";

import { useState } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { Button, SubmitButton } from "@/components/ui";
import { takeBackAllAction } from "../actions";

const focusIt = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
/** Every card that one table has not answered, taken back in one go. Asked once, as a trade is (TradeActions): nothing has happened before the yes. */
export function TakeBackAll({ ids, vendor, place }: { ids: number[]; vendor: string; place: string }) {
  const [asks, setAsks] = useState<boolean | null>(null);
  if (!asks) return <Button variant="ghost" className="px-1! text-left!" autoFocus={asks === false} onClick={() => setAsks(true)}>Take back all {ids.length} waiting at {place}</Button>;
  return (
    <ActionForm action={takeBackAllAction.bind(null, ids)}>
      <p tabIndex={-1} ref={focusIt} className="mb-3 font-bold outline-none wrap-anywhere">Take back all {ids.length}? {vendor} is no longer asked to hold them. What they already hold for you stays.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setAsks(false)}>No, leave them</Button>
        <SubmitButton variant="secondary" pendingLabel="Taking back…">Yes, take back {ids.length}</SubmitButton>
      </div>
    </ActionForm>
  );
}
