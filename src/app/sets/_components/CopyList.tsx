"use client";

import { useRef, useState } from "react";
import { Button, Textarea } from "@/components/ui";

/** Puts the missing list on the clipboard. Where a browser will not allow that, the text is opened and selected instead. */
export function CopyList({ text, variant = "primary" }: { text: string; variant?: "primary" | "secondary" }) {
  const [state, setState] = useState<"" | "copied" | "select">("");
  const box = useRef<HTMLDivElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      setTimeout(() => setState((s) => (s === "copied" ? "" : s)), 3000);
    } catch {
      setState("select");
      requestAnimationFrame(() => box.current?.querySelector("textarea")?.select());
    }
  };
  return (
    <>
      <Button variant={variant} onClick={copy}><span aria-live="polite">{state === "copied" ? "Copied" : "Copy my missing list"}</span></Button>
      {state === "select" && (
        <div ref={box} className="w-full"><Textarea label="Copy this" readOnly rows={8} defaultValue={text} /></div>
      )}
    </>
  );
}
