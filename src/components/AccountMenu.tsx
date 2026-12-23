"use client";

import Link from "next/link";
import { useId, useRef } from "react";
import { ROUTES } from "@/components/routes";

export interface AccountMenuProps {
  name: string;
  /** Server action. The "Sign out" item is left out without it. */
  signOutAction?: () => void | Promise<void>;
}
const ITEM = "flex min-h-12 w-full items-center px-4 text-left font-semibold hover:bg-sunken -outline-offset-3";

/** Native popover: Escape and tapping outside close it. */
export function AccountMenu({ name, signOutAction }: AccountMenuProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const close = () => ref.current?.hidePopover();
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={`Account menu for ${name}`}
        className="type-number grid size-11 shrink-0 place-items-center rounded-lg bg-ink text-lg text-bg"
      >
        {name.trim().charAt(0).toUpperCase() || "?"}
      </button>
      <div
        id={id}
        ref={ref}
        popover="auto"
        className="fixed top-16 right-[max(1rem,calc((100vw-72rem)/2+1.5rem))] left-auto w-60 overflow-hidden rounded-xl border border-line-strong bg-surface text-ink shadow-xl"
      >
        <p className="truncate border-b border-line px-4 py-3 text-sm text-muted">Signed in as <b className="text-ink">{name}</b></p>
        <Link href={ROUTES.account} onClick={close} className={ITEM}>Account</Link>
        <Link href={ROUTES.newShow} onClick={close} className={ITEM}>List a show</Link>
        {signOutAction && (
          <form action={signOutAction} onSubmit={close} className="border-t border-line">
            <button type="submit" className={ITEM}>Sign out</button>
          </form>
        )}
      </div>
    </>
  );
}
