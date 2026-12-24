"use client";
// The way to "Want to buy it?". A page carries this; what it shows comes to the phone a moment after the page, so that it is there when the
// hall has no signal.
import dynamic from "next/dynamic";
import { useEffect } from "react";

const load = () => import("@/components/offered/Offer").then((m) => m.Offer);
const SOON_MS = 1200;
export const OfferHere = dynamic(load, { ssr: false, loading: () => <p role="status" className="mt-4 text-muted">One moment…</p> });
export function useOfferSoon(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => load().catch(() => {}), SOON_MS);
    return () => clearTimeout(t);
  }, [on]);
}
