"use client";
// The import, tried before anybody signs up: the file is read by the same code as the real import, on this phone, and goes nowhere.
import { useRef, useState } from "react";
import { LocationBadge } from "@/components/badges";
import { CardFace, type CardFaceData } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { Button } from "@/components/ui";

type Row = Omit<CardFaceData, "image_url"> & { condition: string; quantity: number };
type State = { kind: "example" } | { kind: "reading" } | { kind: "error"; text: string } | { kind: "read"; file: string; app: string; count: number; graded: number; rows: Row[]; left: number };

const SHOWN = 4;

const line = (name: string, category: string, set_name: string, card_number: string, year: number, variant: string, slab: string, condition = ""): Row => {
  const [grader = "", grade = ""] = slab ? slab.split(" ") : [];
  return { name, category, set_name, card_number, year, variant, grader, grade, condition, quantity: 1 };
};
const EXAMPLE: Row[] = [
  line("Umbreon VMAX", "Pokemon", "Evolving Skies", "215/203", 2021, "Alternate Art", "PSA 10"),
  line("Barry Sanders", "Football", "Score", "257", 1989, "", "", "Near mint"),
  line("Lugia", "Pokemon", "Neo Genesis", "9/111", 2000, "Holo", "BGS 9"),
  line("Cade Cunningham", "Basketball", "Prizm", "282", 2021, "Silver", "", "Mint"),
];

/** The first lines of the example, as the file has them. */
const RAW = ["Name,Set,Number,Year,Variant,Grade", ...EXAMPLE.slice(0, 2).map((c) => [c.name, c.set_name, c.card_number, c.year, c.variant, `${c.grader} ${c.grade}`.trim()].join(",")), "…"].join("\n");

export function TryFile({ signUp }: { signUp: string }) {
  const [state, setState] = useState<State>({ kind: "example" });
  const input = useRef<HTMLInputElement>(null);

  const read = async (file: File) => {
    if (typeof window === "undefined") return; // so that the Worker does not carry the reader
    setState({ kind: "reading" });
    try {
      const [{ importCsv, IMPORTERS }, { readFile }] = await Promise.all([import("@/lib/importers"), import("@/lib/importers/file")]);
      const got = await readFile(file);
      if (got.error !== undefined) return setState({ kind: "error", text: got.error });
      const { cards, source, app, warnings } = importCsv(got.text);
      if (!cards.length) return setState({ kind: "error", text: warnings[0] ?? "We found no cards in that file. It should be a CSV with a heading above each column." });
      setState({
        kind: "read", file: file.name, app: source === "generic" ? app ?? "" : IMPORTERS.find((i) => i.source === source)?.label ?? "", count: cards.reduce((n, c) => n + c.quantity, 0),
        graded: cards.filter((c) => c.grader).length, rows: cards.slice(0, SHOWN), left: Math.max(0, cards.length - SHOWN),
      });
    } catch {
      setState({ kind: "error", text: "We could not read that file. Try again, or make an account and import it there." });
    }
  };

  const rows = state.kind === "read" ? state.rows : EXAMPLE;
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="border-b border-line bg-sunken px-4 py-3" aria-live="polite">
        <p className="type-title truncate">
          {state.kind === "read" ? <>{plural(state.count, "card")} in {state.file}</> : state.kind === "reading" ? "Reading your file…" : "collection.csv"}
        </p>
        <p className="text-sm text-muted">
          {state.kind === "read"
            ? `${state.app ? `Looks like a file from ${state.app}. ` : ""}${state.graded ? `${state.graded.toLocaleString("en-US")} graded. ` : ""}Still only on this device.`
            : "An example. One line in the file is one card in your case."}
        </p>
      </div>
      {state.kind !== "read" && (
        <pre aria-hidden="true" className="overflow-hidden border-b border-line px-4 py-3 text-xs leading-5 text-muted">{RAW}</pre>
      )}
      <ul className="divide-y divide-line">
        {rows.map((c, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-2.5">
            <div className="w-10 shrink-0"><CardFace card={{ ...c, image_url: "" }} compact /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{c.name}</p>
              <p className="truncate text-sm text-muted">{[cardGradeLine(c), cardSetLine(c)].filter(Boolean).join(" · ")}</p>
              {state.kind !== "read" && <LocationBadge location={i % 2 ? "on_floor" : "behind_case"} className="mt-0.5" />}
            </div>
            {c.quantity > 1 && <span className="type-number shrink-0">×{c.quantity}</span>}
          </li>
        ))}
      </ul>
      <div className="border-t border-line p-4">
        {state.kind === "read" && state.left > 0 && <p className="mb-3 text-sm font-bold">And {state.left.toLocaleString("en-US")} more.</p>}
        {state.kind === "error" && <p role="alert" className="mb-3 rounded-lg bg-sold-bg px-3 py-2 text-sm font-bold text-sold-fg">{state.text}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {state.kind === "read" && <Button href={signUp} prefetch={false}>Keep them: make an account</Button>}
          <input
            ref={input} type="file" accept=".csv,.tsv,.txt,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" tabIndex={-1} aria-hidden="true"
            onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void read(f); }}
          />
          <Button variant="secondary" className="needs-script" disabled={state.kind === "reading"} onClick={() => input.current?.click()}>
            {state.kind === "read" ? "Try another file" : "Try it with your own file"}
          </Button>
        </div>
        <p className="needs-script mt-2 text-sm text-muted">It is read on this device and sent nowhere.</p>
      </div>
      <noscript><style>{".needs-script{display:none}"}</style></noscript>
    </div>
  );
}
