"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Notice } from "@/components/ui";
import { keepCardsAction } from "./actions";

/** Somebody has just signed in: hands over what this browser was keeping, then shows it. */
export function KeepCards() {
  const router = useRouter();
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    keepCardsAction().then(
      (ids) => (ids.length === 1 ? router.replace(`/cards/${ids[0]}/arrived`) : ids.length ? router.replace("/cards") : router.refresh()),
      () => { sent.current = false; },
    );
  }, [router]);
  return <Notice className="mb-5">Putting the card in your collection…</Notice>;
}
