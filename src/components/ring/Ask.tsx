"use client";
// The way in, for the pages. The rest is fetched by the phone, after the page is there. Without a service worker there is nothing to offer.
import dynamic from "next/dynamic";

export const Ring = dynamic(() => import("@/components/ring/Ring").then((m) => m.Ring), { ssr: false });
export const RingSwitch = dynamic(() => import("@/components/ring/RingSwitch").then((m) => m.RingSwitch), { ssr: false });
