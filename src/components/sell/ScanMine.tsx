"use client";
// Slabs out of the box, one after the other: point at the label and it is on the list. Compared with the person's own cards, on the phone.
import { useEffect, useRef, useState, useTransition } from "react";
import { Camera, buzz, type Flash } from "@/components/scan/Camera";
import { TypeIn } from "@/components/scan/TypeIn";
import { Notice } from "@/components/ui";
import { Steady, type RawCode } from "@/lib/scan/cert";
import type { Card } from "@/lib/types";

export type MySlab = Pick<Card, "id" | "name" | "set_name" | "year" | "variant" | "grader" | "grade" | "condition"> & { cert: string };
export function ScanMine({ slabs, add }: { slabs: MySlab[]; add: (cardId: number) => Promise<{ ok: boolean; message: string }> }) {
  const [flash, setFlash] = useState<Flash | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const steady = useRef(new Steady<MySlab>()), flashes = useRef(0);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1100);
    return () => clearTimeout(t);
  }, [flash]);
  const show = (tone: Flash["tone"], title: string, text = "") => { flashes.current++; setFlash({ id: flashes.current, tone, title, text }); buzz(tone); };
  const pick = (c: MySlab) => start(async () => {
    const r = await add(c.id).catch(() => ({ ok: false, message: "No signal. Try again in a moment." }));
    show(r.ok ? "good" : "again", c.name, r.message);
    setSaid({ ok: r.ok, text: `${c.name} ${c.grader} ${c.grade}: ${r.message}` });
  });
  const onCodes = (codes: RawCode[], now: number) => {
    const s = steady.current.next(codes, slabs, now);
    if (!s || pending) return;
    if (s.match.sure) return pick(s.match.cards[0]);
    if (!s.match.cards.length && !s.reading.plain) return;
    show("stop", s.match.cards.length ? "Type the last 4 digits" : "Not in My cards");
    setSaid({ ok: false, text: s.match.cards.length ? "The code does not say for certain which one it is. Type the last digits of the number below." : `Cert ${s.reading.certs[0] ?? ""} is not in My cards. Write what it is in a line instead.` });
  };
  return (
    <div>
      <Camera onCodes={onCodes} flash={flash} why="Point at the code on a slab’s label. Your browser will ask to use the camera. Nothing is recorded or sent." />
      <TypeIn cards={slabs} keyOf={(c) => c.id} onPick={pick} whose="your slabs" />
      {said && <Notice tone={said.ok ? "success" : "error"} className="mt-3">{said.text}</Notice>}
    </div>
  );
}
