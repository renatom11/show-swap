"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { passBoothAction } from "./actions";

export function BeenThere({ showId, showVendorId, vendor }: { showId: number; showVendorId: number; vendor: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const tap = () => start(async () => {
    try {
      const r = await passBoothAction(showId, showVendorId);
      setError(r.ok ? "" : r.message);
    } catch {
      setError("No signal, so that was not saved. The route on this page still holds.");
    }
  });
  return (
    <div>
      <Button variant="secondary" onClick={tap} disabled={pending} aria-busy={pending}>
        {pending ? "Planning the rest…" : "Been there"}<span className="sr-only">: {vendor}</span>
      </Button>
      {error && <p role="alert" className="mt-2 text-sm font-bold text-danger-text">{error}</p>}
    </div>
  );
}
