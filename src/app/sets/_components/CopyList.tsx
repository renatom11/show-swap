"use client";

import { useRef, useState } from "react";
import { Button, Textarea } from "@/components/ui";

/** Puts a text on the clipboard: the missing list, or an invitation. Where a browser will not allow that, the text is opened and selected instead. */
export function CopyList({ text, label = "Copy my missing list", variant = "primary" }: { text: string; label?: string; variant?: "primary" | "secondary" }) {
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
      <Button variant={variant} onClick={copy}><span aria-live="polite">{state === "copied" ? "Copied" : label}</span></Button>
      {state === "select" && (
        <div ref={box} className="w-full"><Textarea label="Copy this" readOnly rows={8} defaultValue={text} /></div>
      )}
    </>
  );
}
