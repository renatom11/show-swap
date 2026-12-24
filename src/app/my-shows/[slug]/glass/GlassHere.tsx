"use client";
// Chosen and drawn on the phone only, so the server does not carry it (Cloudflare has a limit).
import dynamic from "next/dynamic";

export const GlassHere = dynamic(() => import("@/components/glass/GlassDesk").then((m) => m.GlassDesk), { ssr: false, loading: () => <p role="status" className="py-6 text-lg">Laying out your case…</p> });
