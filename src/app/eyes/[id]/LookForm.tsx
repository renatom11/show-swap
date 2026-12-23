"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Button, Notice, Textarea } from "@/components/ui";
import { ITEMS, MAX_NOTE, MAX_PHOTOS, VERDICTS, type EyesItem } from "@/lib/eyes/items";
import { shrink } from "./shrink";

export interface LookFormProps {
  id: number;
  items: EyesItem[];
  /** They wrote one. */
  question: boolean;
  /** The number on the listing, to compare with the label. */
  cert: string;
  /** The vendor answers about their own card: no need to ask anybody before taking pictures. */
  vendor: boolean;
}
interface Shot { key: number; blob: Blob; url: string }

/** Answers by thumb. Sent with fetch, so on a dead signal everything stays where it is, pictures too. */
export function LookForm({ id, items, question, cert, vendor }: LookFormProps) {
  const router = useRouter();
  const [shots, setShots] = useState<Shot[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "photo" | "send">("");
  const [refreshing, refresh] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const next = useRef(1);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const all = urls.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  async function add(files: File[]) {
    setBusy("photo");
    setError("");
    const room = MAX_PHOTOS - shots.length;
    for (const f of files.slice(0, room)) {
      try {
        const blob = await shrink(f);
        const url = URL.createObjectURL(blob);
        urls.current.add(url);
        setShots((s) => [...s, { key: next.current++, blob, url }]);
      } catch {
        setError("Your phone could not read that picture. Try taking it here instead of picking it.");
      }
    }
    if (files.length > room) setError(`${MAX_PHOTOS} pictures at most: the others were left out.`);
    setBusy("");
  }

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = new FormData(e.currentTarget);
    for (const s of shots) body.append("photo", s.blob, s.blob.type === "image/webp" ? "look.webp" : "look.jpg");
    setBusy("send");
    setError("");
    try {
      const res = await fetch(`/eyes/${id}/answer`, { method: "POST", body });
      const said = (await res.json().catch(() => null)) as { error?: string } | null;
      if (res.ok) refresh(() => router.refresh());
      else setError(said?.error ?? "That did not go through. Try again: nothing is lost.");
    } catch {
      setError("No signal. Everything is still here: try again in a moment.");
    }
    setBusy("");
  }

  const sending = busy === "send" || refreshing;
  return (
    <form onSubmit={send} className="space-y-6">
      {items.map((key) => {
        const item = ITEMS[key];
        return (
          <fieldset key={key}>
            <legend className="type-title text-lg">{item.label}</legend>
            <p className="mb-2 text-sm text-muted">{key === "cert" && cert ? <>The listing says <b className="type-number text-base text-ink wrap-anywhere">{cert}</b>. Does the label say the same?</> : item.how}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {VERDICTS.filter((v) => item.answers[v]).map((v) => (
                <label key={v} className="flex min-h-12 cursor-pointer items-center justify-center rounded-lg border-2 border-line-strong bg-surface px-2 text-center leading-tight font-bold hover:border-ink has-checked:border-ink has-checked:bg-ink has-checked:text-bg has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
                  <input type="radio" name={`v-${key}`} value={v} required className="sr-only" />
                  {item.answers[v]}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
      <Textarea name="note" label={question ? "Your answer to their question" : "In your own words"} optional={items.length > 0} required={items.length === 0} rows={3} maxLength={MAX_NOTE} placeholder="One sentence is plenty" />
      <div>
        <p className="text-sm font-bold">Photos <span className="font-normal text-muted">(optional)</span></p>
        {!vendor && <p className="mb-2 text-sm text-muted">Ask at the table before you take any.</p>}
        {shots.length > 0 && (
          <ul className="my-2 flex gap-3">
            {shots.map((s, i) => (
              <li key={s.key} className="w-24">
                {/* A picture that is still only on this phone. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.url} alt={`Photo ${i + 1}`} className="h-28 w-24 rounded-lg border border-line object-cover" />
                <button type="button" onClick={() => setShots((all) => all.filter((x) => x.key !== s.key))} className="min-h-11 w-full text-sm font-bold underline underline-offset-4">
                  Take off<span className="sr-only"> photo {i + 1}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          ref={file} type="file" accept="image/*" multiple className="hidden" aria-label="Photos"
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = "";
            void add(files);
          }}
        />
        {shots.length < MAX_PHOTOS && (
          <Button variant="secondary" disabled={busy !== ""} onClick={() => file.current?.click()}>
            {busy === "photo" ? "Making it small…" : shots.length ? "Add another" : vendor ? "Add photos" : "The vendor said yes: add photos"}
          </Button>
        )}
        <p className="mt-2 text-sm text-muted">Only the person who asked{vendor ? "" : ", the vendor"} and you can see them. They are deleted after 14 days, and never say where they were taken.</p>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" size="lg" block disabled={busy !== "" || refreshing} aria-busy={sending}>{sending ? "Sending…" : "Send what you saw"}</Button>
    </form>
  );
}
