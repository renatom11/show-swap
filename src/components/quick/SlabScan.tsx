"use client";
import { useRef, useState } from "react";
import { Camera, buzz, type Flash } from "@/components/scan/Camera";
import { Steady, type HasCert, type RawCode } from "@/lib/scan/cert";

/** The code on a label has the number and mostly the company. Which card it is, only the person knows. */
export function SlabScan({ onSlab }: { onSlab: (cert: string, grader: string) => void }) {
  const steady = useRef(new Steady<HasCert>());
  const [flash, setFlash] = useState<Flash | null>(null);
  const onCodes = (codes: RawCode[], now: number) => {
    const seen = steady.current.next(codes, [], now), cert = seen?.reading.certs[0];
    if (!seen || !cert || !seen.reading.plain) return;
    buzz("good");
    setFlash({ id: now, tone: "good", title: cert });
    onSlab(cert, seen.reading.grader);
  };
  return <Camera onCodes={onCodes} flash={flash} why="Point at the code on the slab’s label. Your browser will ask to use the camera. Nothing is recorded or sent." />;
}
