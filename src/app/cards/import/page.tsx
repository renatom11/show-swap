import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { countCardsBySource, getRegistration, getShowBySlug, listLists } from "@/lib/data";
import { IMPORTERS } from "@/lib/importers";
import type { RouteProps } from "../_lib/options";
import { ImportFlow, type SourceChoice } from "./ImportFlow";

export const metadata: Metadata = { title: "Import your collection" };

// Column layouts we could not confirm against a real export.
const UNVERIFIED = new Set(["alt", "rarecandy"]);

export default async function ImportPage({ searchParams }: RouteProps) {
  const user = await requireUser("/cards/import");
  const slug = (await searchParams).show;
  const show = typeof slug === "string" ? getShowBySlug(slug) : null;
  const forShow = show && getRegistration(user.id, show.id) ? { slug: show.slug, name: show.name } : undefined;
  const have = countCardsBySource(user.id);
  const choices: SourceChoice[] = [
    {
      key: "auto",
      label: "Auto-detect",
      help: [
        "Export your collection from the app you use. Pick the app here to see how.",
        "Upload the file. We work out which app it came from by its column headings.",
        "Rare Candy files cannot be told apart from a plain spreadsheet, so choose Rare Candy yourself.",
      ],
    },
    ...IMPORTERS.map((i) => ({
      key: i.source,
      label: i.source === "generic" ? "Other spreadsheet" : i.label,
      help: i.exportHelp,
      caution: UNVERIFIED.has(i.source)
        ? `We have not been able to check ${i.label}’s export against a real file, so the columns are our best reading. Look over the preview before you save.`
        : undefined,
      have: have[i.source] ?? 0,
    })),
  ];
  return (
    <div className="page max-w-4xl!">
      <p className="mb-1 text-sm"><Link href="/cards" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My cards</Link></p>
      <PageHeader
        title="Bring your collection"
        subtitle="Export a file from the app where you already track your cards and upload it here. You do this once. After that your cards stay in ShowSwap for every show."
      />
      <ImportFlow choices={choices} lists={listLists(user.id).map((l) => ({ id: l.id, name: l.name }))} forShow={forShow} />
    </div>
  );
}
