"use client";

import Link from "@/components/Link";
import { useId, useRef, useState } from "react";
import { forgetMine } from "@/components/pocket/store";
import { CopyFirst, type Left } from "@/components/told/Forget";
import { forgetTold, notCopied } from "@/components/told/kept";
import { ROUTES } from "@/components/routes";

export interface AccountMenuProps {
  name: string;
  /** Hold requests on the vendor's cards that still need an answer. */
  requests?: number;
  /** Server action. The "Sign out" item is left out without it. */
  signOutAction?: () => void | Promise<void>;
}
const ITEM = "flex min-h-12 w-full items-center px-4 text-left font-semibold hover:bg-sunken -outline-offset-3";

/** Native popover: Escape and tapping outside close it. */
export function AccountMenu({ name, requests = 0, signOutAction }: AccountMenuProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [noSignal, setNoSignal] = useState(false), [left, setLeft] = useState<Left>(null);
  const close = () => ref.current?.hidePopover();
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={`Account menu for ${name}`}
        className="type-number grid size-[min(2.75rem,56px)] md:size-[min(2.75rem,5.8vw)] shrink-0 place-items-center rounded-lg bg-ink text-lg text-bg"
      >
        {name.trim().charAt(0).toUpperCase() || "?"}
      </button>
      <div
        id={id}
        ref={ref}
        popover="auto"
        // Copied in the meantime, perhaps: asked anew each time.
        onToggle={() => setLeft(null)}
        className="fixed top-(--header-h) right-[max(1rem,calc((100vw-72rem)/2+1.5rem))] left-auto w-60 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-var(--header-h)-var(--tabs-h))] overflow-y-auto rounded-xl border border-line-strong bg-surface text-ink shadow-xl"
      >
        <p className="truncate border-b border-line px-4 py-3 text-sm text-muted">Signed in as <b className="text-ink">{name}</b></p>
        <Link href={requests > 0 ? ROUTES.holdRequests : ROUTES.reservations} onClick={close} className={`${ITEM} justify-between gap-3`}>
          Holds
          {requests > 0 && (
            <span className="type-number min-w-5 rounded-full bg-danger px-1.5 text-center text-xs leading-5 text-on-danger">
              {requests > 99 ? "99+" : requests}
              <span className="sr-only"> to answer</span>
            </span>
          )}
        </Link>
        <Link href={ROUTES.wants} onClick={close} className={ITEM}>Want list</Link>
        <Link href={ROUTES.sets} onClick={close} className={ITEM}>My sets</Link>
        <Link href={ROUTES.seen} onClick={close} className={ITEM}>Seen in person</Link>
        <Link href={ROUTES.account} onClick={close} className={ITEM}>Account</Link>
        <Link href={ROUTES.newShow} onClick={close} className={ITEM}>List a show you run</Link>
        {signOutAction && (
          <form
            action={signOutAction}
            onSubmit={(e) => {
              const now = left || !navigator.onLine ? null : notCopied();
              if (now) { e.preventDefault(); setLeft(now); return; }
              // At once, so a phone that has no signal to sign out with keeps nothing personal either.
              void forgetMine();
              setNoSignal(!navigator.onLine);
              // What they were told is nowhere else, so it stays with somebody who is still signed in.
              if (navigator.onLine) { forgetTold(); close(); }
              else e.preventDefault();
            }}
            className="border-t border-line"
          >
            {left && <CopyFirst left={left} onClick={close} className="px-4 pt-3 text-sm" />}
            <button type="submit" className={ITEM}>{left ? "Sign out anyway" : "Sign out"}</button>
            {noSignal && (
              <p role="alert" className="px-4 pb-3 text-sm">
                <b>You are still signed in.</b> Signing out needs signal. Your saved walk and holds are off this phone; try again when you have signal.
              </p>
            )}
          </form>
        )}
      </div>
    </>
  );
}
