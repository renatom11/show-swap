"use client";
// The way from the one field of the want list to a whole list. Several lines pasted into that field come here as well: a field of one line
// would glue them together, and cut them where it is full. What reads and shows the list comes to the phone after the tap.
import { useState, type ClipboardEvent, type ComponentType, type MouseEvent, type ReactNode } from "react";
import type { PasteListProps } from "@/components/wants/PasteList";

/** On the link inside of the form. */
export const PASTE_LINK = "data-paste-list";

export function Paste({ children, max, whoms, ...rest }: Omit<PasteListProps, "text" | "onClose"> & { /** Characters the field has room for. */ max: number; children: ReactNode }) {
  const [text, setText] = useState<string | null>(null), [List, setList] = useState<ComponentType<PasteListProps> | null>(null), [lost, setLost] = useState(false);
  const open = (t: string) => {
    setText(t);
    setLost(false);
    if (!List) import("@/components/wants/PasteList").then((m) => setList(() => m.PasteList as ComponentType<PasteListProps>), () => setLost(true));
  };
  const paste = (e: ClipboardEvent) => {
    if (!(e.target instanceof HTMLInputElement) || e.target.name !== "query") return;
    const t = e.clipboardData.getData("text");
    if (t.trim().split(/[\r\n]+/).length < 2 && t.trim().length <= max) return;
    e.preventDefault();
    open([e.target.value.trim(), t].filter(Boolean).join("\n"));
  };
  const click = (e: MouseEvent) => { if ((e.target as Element).closest(`[${PASTE_LINK}]`)) open(""); };
  if (text !== null && List) return <List text={text} whoms={whoms} {...rest} onClose={() => setText(null)} />;
  return (
    <div onPasteCapture={paste} onClick={click}>
      {children}
      <p role="status" className="mt-2 text-sm font-bold empty:hidden">{text === null ? "" : lost ? "This needs signal the first time. Try again in a moment." : "Opening…"}</p>
      {text && <pre className="mt-2 max-h-40 overflow-auto text-sm whitespace-pre-wrap">{text}</pre>}
    </div>
  );
}
