"use client";
// A first name, and a sheet with it. Both are only on this page: nothing here is sent or kept.
import { useEffect, useRef, useState } from "react";
import { Button, Input } from "@/components/ui";
import { SHEET, drawCertificate, inWords, tidyName } from "@/lib/kids/certificate";
import { canvasPen, pageFont } from "@/lib/post-art/canvas";

const PRINT = `
  @page { size: landscape; margin: 0; }
  @media print {
    :root { color-scheme: light; }
    html, body { height: auto !important; min-height: 0 !important; padding: 0 !important; margin: 0 !important; background: #fff !important; }
    body * { visibility: hidden; }
    body :not(:has([data-certificate]), [data-certificate]) { display: none !important; }
    [data-certificate] { visibility: visible !important; position: fixed !important; inset: 0; width: 100vw !important; height: 100vh !important; object-fit: contain; border: 0 !important; box-shadow: none !important; border-radius: 0 !important; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  }`;

export function Certificate({ found, show, day }: { found: string[]; show: string; day: string }) {
  const [typed, setTyped] = useState(""), [said, setSaid] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const name = tidyName(typed), list = found.join("|");
  useEffect(() => {
    let current = true;
    void pageFont().then((family) => {
      const ctx = current ? canvas.current?.getContext("2d") : null;
      if (ctx) drawCertificate(canvasPen(ctx, family), { name, found: list.split("|"), show, day });
    });
    return () => { current = false; };
  }, [name, list, show, day]);
  const save = () => canvas.current?.toBlob((blob) => {
    if (!blob) return setSaid("This browser did not make the picture. A screenshot will do too.");
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = "kids-hunt.png"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setSaid("Picture saved.");
  }, "image/png");
  return (
    <section aria-labelledby="certificate" className="mt-8">
      <style>{PRINT}</style>
      <h2 id="certificate" className="type-title text-2xl">A certificate</h2>
      <Input
        className="mt-3" label="First name" optional value={typed} onChange={(e) => { setTyped(e.target.value); setSaid(""); }} maxLength={30} autoComplete="off" spellCheck={false}
        hint="It stays on this page. We never get it."
      />
      <canvas
        ref={canvas} width={SHEET.width} height={SHEET.height} data-certificate role="img" className="mt-4 block h-auto w-full rounded-lg border border-line shadow-case"
        aria-label={`Certificate${name ? ` for ${name}` : ""}: found ${inWords(found)} at ${show}, ${day}`}
      />
      <div className="mt-4 flex flex-wrap gap-3">
        <Button size="lg" className="grow" onClick={save}>Save picture</Button>
        <Button size="lg" variant="secondary" className="grow" onClick={() => window.print()}>Print</Button>
      </div>
      <p role="status" className="mt-3 min-h-6 font-semibold">{said}</p>
    </section>
  );
}
