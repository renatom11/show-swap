import { TickNote } from "@/app/my-shows/_components/TickNote";
import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { countCardsBySource, countMyCards, getRegistration, getShowBySlug, listLists } from "@/lib/data";
import { sampleFile } from "@/lib/demo/story";
import { IMPORTERS } from "@/lib/importers";
import type { RouteProps } from "../_lib/options";
import { ImportFlow, type SourceChoice } from "./ImportFlow";

export const metadata: Metadata = { title: "Import your collection" };

// Column layouts we could not confirm against a real export.
const UNVERIFIED = new Set(["alt", "cardladder", "rarecandy"]);

async function ImportPage({ searchParams }: RouteProps) {
  const user = await requireUser("/cards/import");
  const { show: slug, list } = await searchParams;
  const show = typeof slug === "string" ? getShowBySlug(slug) : null;
  const reg = show && getRegistration(user.id, show.id);
  const forShow = show && reg ? { id: show.id, slug: show.slug, name: show.name, all: countMyCards(user.id) === 0 } : undefined;
  // From the quick table, which takes only so many: the field to type in comes first.
  const typing = list === "1" && forShow !== undefined;
  const have = countCardsBySource(user.id);
  const choices: SourceChoice[] = [
    {
      key: "auto",
      label: "Auto-detect",
      help: [
        "Export your collection from the app you use. Pick the app here to see how.",
        "Upload the file. We work out which app it came from by its column headings.",
        "A list you made yourself works too, as CSV or Excel. Only the names of the cards are required.",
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
        title={typing ? "The long list" : "Import your collection"}
        subtitle={typing ? "Paste a list from your notes, or type as many cards as you like. It stays on this phone until you save it." : "You do this once. After that your cards are here for every show."}
      />
      <TickNote reg={reg} />
      <ImportFlow who={user.id} choices={choices} lists={listLists(user.id).map((l) => ({ id: l.id, name: l.name }))} forShow={forShow} sample={typing ? undefined : sampleFile()} typing={typing ? `${user.id}:${show!.slug}:list` : undefined} />
    </div>
  );
}

export default withWordAlong(ImportPage);
