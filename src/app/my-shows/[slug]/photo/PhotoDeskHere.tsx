"use client";
// Marking cards needs the browser anyway: drawn there only, so the server does not carry it (Cloudflare has a limit).
import dynamic from "next/dynamic";

export const PhotoDeskHere = dynamic(() => import("./PhotoDesk").then((m) => m.PhotoDesk), { ssr: false, loading: () => <p role="status" className="py-6 text-lg">Opening the photo…</p> });
