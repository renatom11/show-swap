import type { ReactNode } from "react";

/** The rest of a list, under one button that goes away once it is open. */
export function More({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-12 list-none items-center justify-center rounded-lg border-2 border-line-strong bg-surface px-4 text-center font-bold group-open:hidden hover:border-ink [&::-webkit-details-marker]:hidden">{label}</summary>
      {children}
    </details>
  );
}
