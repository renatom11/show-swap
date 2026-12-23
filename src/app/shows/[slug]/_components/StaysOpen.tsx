"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/** A <details> that is still open when somebody comes back to the page in the same tab. Without a script it is an ordinary one. */
export function StaysOpen({ name, className, children }: { name: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const key = `showswap:open:${name}`;
  useLayoutEffect(() => {
    try {
      if (ref.current && sessionStorage.getItem(key)) ref.current.open = true;
    } catch {} // storage switched off
  }, [key]);
  return (
    <details
      ref={ref}
      className={className}
      onToggle={(e) => {
        try {
          if (e.currentTarget.open) sessionStorage.setItem(key, "1");
          else sessionStorage.removeItem(key);
        } catch {}
      }}
    >
      {children}
    </details>
  );
}
