"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Notice } from "@/components/ui";
import { keepStampsAction } from "./actions";

/** Hands in the stamps this browser was holding, then shows the page again with them on it. */
export function KeepStamps() {
  const router = useRouter();
  const here = usePathname();
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    keepStampsAction().then(
      (cards) => (cards.length && /\/trail\/\d+$/.test(here) ? router.replace(`${here}?stamp=new`, { scroll: false }) : router.refresh()),
      () => { sent.current = false; },
    );
  }, [here, router]);
  return <Notice className="mb-5">Putting your stamp in…</Notice>;
}
