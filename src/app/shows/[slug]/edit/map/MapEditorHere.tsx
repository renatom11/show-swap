"use client";
// Drawing a hall needs the browser anyway: loaded there only, so the server does not carry it (Cloudflare has a limit).
import dynamic from "next/dynamic";

export const MapEditorHere = dynamic(() => import("./MapEditor").then((m) => m.MapEditor), { ssr: false, loading: () => <p role="status" className="py-6 text-lg">Opening the map…</p> });
