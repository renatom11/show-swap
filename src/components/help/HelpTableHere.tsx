"use client";
// Every tap on this page needs JavaScript, and the cards are searched on the phone. So the table is drawn there, and the Worker, which has a
// limit, does not carry it a second time.
import dynamic from "next/dynamic";

export const HelpTableHere = dynamic(() => import("./HelpTable").then((m) => m.HelpTable), { ssr: false, loading: () => <p role="status" className="py-6 text-lg">Opening the case…</p> });
