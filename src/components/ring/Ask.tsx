"use client";
// The way in, for the pages. The rest is fetched by the phone, after the page is there. Without a service worker there is nothing to offer.
import dynamic from "next/dynamic";
import { orNothing } from "@/components/or-nothing";

export const Ring = dynamic(orNothing(() => import("@/components/ring/Ring").then((m) => m.Ring)), { ssr: false });
export const RingSwitch = dynamic(orNothing(() => import("@/components/ring/RingSwitch").then((m) => m.RingSwitch)), { ssr: false });
export const WordTick = dynamic(orNothing(() => import("@/components/ring/WordTick").then((m) => m.WordTick)), { ssr: false });
