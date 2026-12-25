"use client";
// A spare key, the one time it is on a screen.
import { Button } from "@/components/ui/Button";
import { inFours } from "@/lib/ways-in/words";

export function SpareKey({ value }: { value: string }) {
  const shown = inFours(value);
  const save = () => {
    const url = URL.createObjectURL(new Blob([`ShowSwap spare key: ${shown}\n\nCan't get in? Open ${location.origin}/in and choose "I have my spare key". You also need your email address. It works once.\n`], { type: "text/plain" }));
    Object.assign(document.createElement("a"), { href: url, download: "showswap-spare-key.txt" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <div className="rounded-xl border-2 border-ink bg-surface p-4" data-spare-key>
      <p className="font-bold">Your spare key</p>
      <p className="type-number my-2 text-2xl leading-snug tracking-[0.06em] select-all" translate="no">{shown}</p>
      <p>Print it, save it or take a photo now. It is not shown again. With it and your email you can set a new password. It works once, for anybody who has both, so keep it like a house key and not in your case.</p>
      <p className="mt-2 hidden print:block">For ShowSwap: {location.origin}/in</p>
      <div className="mt-3 flex flex-wrap gap-3 print:hidden">
        <Button size="sm" className="min-h-11!" onClick={() => window.print()}>Print</Button>
        <Button size="sm" className="min-h-11!" variant="secondary" onClick={save}>Save as a file</Button>
      </div>
    </div>
  );
}
