"use client";
// The layout itself did not come through: this stands without it.
import { Logo } from "@/components/Logo";
import { Broken } from "@/components/signal/Broken";
import "./globals.css";

export default function GlobalError({ error }: { error: unknown }) {
  return (
    <html lang="en">
      <body>
        <title>This page did not open | ShowSwap</title>
        <div className="page-x pt-4 text-xl"><Logo /></div>
        <Broken error={error} />
      </body>
    </html>
  );
}
