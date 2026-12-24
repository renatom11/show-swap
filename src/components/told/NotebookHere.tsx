"use client";
import { useEffect, useState, type ComponentType } from "react";
import type { NotebookProps } from "./Notebook";

/** The server has nothing to draw here, so the notebook comes to the phone by itself (./none.ts). */
export function NotebookHere(props: NotebookProps) {
  const [Notebook, setNotebook] = useState<ComponentType<NotebookProps> | null>(null), [lost, setLost] = useState(false);
  useEffect(() => { import("@/components/told/Notebook").then((m) => setNotebook(() => m.Notebook as ComponentType<NotebookProps>), () => setLost(true)); }, []);
  return Notebook ? <Notebook {...props} /> : <p role="status" className="text-muted">{lost ? "This page needs signal the first time. Try again in a moment." : "Opening…"}</p>;
}
