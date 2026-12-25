"use client";
// What somebody typed and has not saved, on this phone, until it is saved: it is still there after the page was left. Every key holds the
// account it belongs to, so nobody else who signs in here is shown it.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

const PREFIX = "showswap:typed:";
/** Where storage is blocked it lasts as long as the tab. */
const here = new Map<string, string>(), listeners = new Set<() => void>();
function get(key: string): string {
  try { return localStorage.getItem(PREFIX + key) ?? here.get(key) ?? ""; } catch { return here.get(key) ?? ""; }
}
function put(key: string, text: string): void {
  if (text) here.set(key, text); else here.delete(key);
  try { if (text) localStorage.setItem(PREFIX + key, text); else localStorage.removeItem(PREFIX + key); } catch { /* then only in this tab */ }
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Like useState(""), and kept. Set it to "" once it is saved. */
export function useTyped(key: string): [string, (text: string | ((was: string) => string)) => void] {
  const text = useSyncExternalStore(subscribe, () => get(key), () => "");
  return [text, useCallback((t: string | ((was: string) => string)) => put(key, typeof t === "string" ? t : t(get(key))), [key])];
}

type Field = HTMLInputElement | HTMLTextAreaElement;
const fields = (form: HTMLFormElement) => Array.from(form.elements).filter((e): e is Field => (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) && e.name !== "" && !["hidden", "file", "password", "submit"].includes(e.type));
const ticks = (e: Field): e is HTMLInputElement => e.type === "checkbox" || e.type === "radio";
const changed = (e: Field) => (ticks(e) ? e.checked !== e.defaultChecked : e.value !== e.defaultValue);

/** Put this inside a form that a server action saves. `of`: what is saved now. What was typed over something else is not put back. */
export function KeepTyped({ id, of }: { id: string; of: string }) {
  const ref = useRef<HTMLParagraphElement>(null), [open, setOpen] = useState(false);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    try {
      const was = JSON.parse(get(id) || "null") as { of: string; v: Record<string, string> } | null;
      if (was && was.of !== of) put(id, "");
      else if (was) for (const e of fields(form)) { const v = was.v[e.name]; if (typeof v !== "string") continue; if (ticks(e)) e.checked = e.value === v; else e.value = v; }
    } catch { put(id, ""); }
    const look = () => {
      const all = fields(form), dirty = all.some(changed);
      put(id, dirty ? JSON.stringify({ of, v: Object.fromEntries([...all.filter(ticks).map((e) => [e.name, ""]), ...all.filter((e) => !ticks(e) || e.checked).map((e) => [e.name, e.value])]) }) : "");
      setOpen(dirty);
    };
    // The form is reset once its action has run, and after a refusal it is filled again right behind that.
    const later = () => { setTimeout(look, 50); };
    look();
    form.addEventListener("input", look);
    form.addEventListener("reset", later);
    return () => { form.removeEventListener("input", look); form.removeEventListener("reset", later); };
  }, [id, of]);
  return <p ref={ref} role="status" className={open ? "font-bold" : "hidden"} data-not-saved={open || undefined}>Not saved yet.</p>;
}
