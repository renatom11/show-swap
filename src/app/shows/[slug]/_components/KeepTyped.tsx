"use client";

import { useRouter } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";
import { withTyped } from "@/lib/search/wishes";

/**
 * Around the filters: a tap on a sport, a kind or an order takes along what was typed and ticked below and not sent yet. Without a script
 * these stay links beside a form.
 */
export function KeepTyped({ children }: { children: ReactNode }) {
  const router = useRouter();
  const keep = (e: MouseEvent) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest<HTMLAnchorElement>("nav a[href]");
    // The filters are drawn twice, for a phone and for a wide screen: the ones in sight are meant.
    const form = link && [...e.currentTarget.querySelectorAll<HTMLFormElement>("form[data-narrow]")].find((f) => f.closest("[data-filters]")?.contains(link));
    if (!link || !form) return;
    const to = withTyped(link.href, new FormData(form));
    if (to === link.href) return;
    e.preventDefault();
    router.push(to.slice(location.origin.length), { scroll: false });
  };
  return <div onClickCapture={keep}>{children}</div>;
}
