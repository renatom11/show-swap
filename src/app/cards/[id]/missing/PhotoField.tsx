"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { shrink } from "@/app/eyes/[id]/shrink";
import { Input, Notice } from "@/components/ui";

/** Sends the picture as soon as it is picked, made small on the phone. */
export function PhotoField({ missingId, has }: { missingId: number; has: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const small = await shrink(file).catch(() => null);
      if (!small) return setError("This phone could not read that picture. Try another one.");
      const res = await fetch(`/missing/${missingId}/photo`, { method: "POST", body: small });
      if (!res.ok) return setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "That did not go through. Try again.");
      router.refresh();
    } catch {
      setError("No signal, so the picture was not saved. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <Input label={has ? "Another picture instead" : "A picture of the slab"} type="file" accept="image/*" optional disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} hint={busy ? "Saving…" : "Only you see it. It helps when you talk to the grading company or the police."} />
      {error && <Notice tone="error" className="mt-2">{error}</Notice>}
    </div>
  );
}
