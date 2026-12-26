import { clockAt } from "@/lib/clock";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ChipRow } from "@/app/shows/_components/Chips";
import { PAPERS, Rail, sheetCss, signOptions, type Paper } from "@/components/signs/Sign";
import { PrintButton } from "@/components/signs/PrintButton";
import { QrCode } from "@/components/signs/QrCode";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MIN_ASKERS, getShowBySlug, knockKinds, paperOf } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { isLocalHost, siteOrigin } from "@/lib/origin";
import { inviteTo, shopOn, type PaperLine } from "@/lib/paper-list";
import { standingWords } from "@/lib/tables/hall";
import { kindCards, knockLine } from "@/lib/tables/words";
import { one } from "../../../_lib/form";
import { HallPaper, hallPaper } from "./HallPaper";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `${hallPaper(one((await searchParams).what)) ? "The hall on paper" : "Slips for tables"}, ${show.name}` : "Show not found" };
}

const PER_SHEET = 6, LINES = 4;
/** Slips with a name on one page of the site: ten sheets. */
const BATCH = 60;

/** Slips for the tables that are not on ShowSwap, to hand out. Which tables those are is for the organizer to see in the hall, unless they have brought their own list: then each slip can have its booth and name. */
export default async function SlipsPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, user = await requireUser(`${base}/slips`);
  const phase = showPhase(show), origin = siteOrigin(await headers());
  if (show.organizer_id !== user.id || phase === "past" || show.called_off) {
    const off = phase !== "past" && show.organizer_id === user.id;
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Slips for tables at {show.name}</h1>
        <EmptyState title={off ? "This show is called off" : phase === "past" ? "This show is over" : "Only the organizer can print these"} action={<Button href={base}>Back to the show</Button>}>{off ? "There is no table to invite. When the show takes place after all, the slips are here again." : phase === "past" ? "The slips are for tables that join while it is on." : "Behind a table yourself? Your own case is under My table."}</EmptyState>
      </div>
    );
  }
  const sp = await searchParams, own = paperOf(user.id, show.id);
  if (hallPaper(one(sp.what))) return <HallPaper show={show} p={own} what={one(sp.what)} paper={one(sp.paper)} notes={one(sp.notes) === "1"} />;
  const { paper: of } = signOptions(one(sp.paper), ""), paper = PAPERS[of];
  // Only the lines nobody has joined for, and of a line only the booth and the shop: never a person, and never who has paid.
  const waiting: PaperLine[] = own.missing.filter((l) => l.booth || shopOn(l)), named = one(sp.for) === "list" && waiting.length > 0;
  const batches = Math.ceil(waiting.length / BATCH), part = Math.min(batches, Math.max(1, Math.floor(Number(one(sp.part))) || 1)), lines = named ? waiting.slice((part - 1) * BATCH, part * BATCH) : [];
  const href = (o: { paper?: Paper; list?: boolean; part?: number }) => { const q = new URLSearchParams({ ...((o.list ?? named) && { for: "list" }), ...((o.paper ?? of) !== "letter" && { paper: o.paper ?? of }), ...(o.part && o.part > 1 && { part: String(o.part) }) }); return `${base}/slips${q.size ? `?${q}` : ""}`; };
  const kinds = knockKinds(show).slice(0, LINES), standing = standingWords({ tables: show.table_count ?? 0, vendors: show.vendor_count, cards: show.card_count, phase: showPhase(show) }), url = `${origin}/my-shows/${show.slug}/quick`;
  const today = kinds.every((k) => k.today) && phase === "live";
  const counted = `${new Intl.DateTimeFormat("en-US", { timeZone: show.timezone, weekday: "short", month: "short", day: "numeric" }).format(new Date())}, ${clockAt(new Date(), show.timezone)}`;
  const slip = (to?: PaperLine) => (
    <div className="flex h-full flex-col overflow-hidden">
      <Rail text={show.name} slip />
      {to && <p className="type-title mx-[2.4cqw] mt-[1cqw] line-clamp-2 shrink-0 text-[2.4cqw] leading-tight wrap-anywhere" data-slip-to>{[to.booth && `Booth ${to.booth}`, shopOn(to)].filter(Boolean).join(", ")}</p>}
      <div className="flex min-h-0 flex-1 items-center gap-[1.5cqw] px-[2.4cqw]">
        <div className="min-w-0 flex-1">
          {kinds.length ? (
            <>
              <p className="type-title text-[2.4cqw] leading-tight">{today ? "Looked for here today" : phase === "live" ? "Looked for at this show" : "Looked for already"}:</p>
              <ul className="mt-[0.7cqw] space-y-[0.5cqw] text-[1.95cqw] leading-tight">
                {kinds.map((k) => <li key={k.kind} className="min-w-0"><b>{(today && k.today) || k.people} people:</b> {kindCards(k.kind)}</li>)}
              </ul>
              <p className="mt-[0.7cqw] text-[1.65cqw] leading-tight">No table on ShowSwap has what they want.</p>
            </>
          ) : <p className="type-title text-[2.4cqw] leading-tight">{knockLine(null, "live")}</p>}
          <p className="mt-[1cqw] text-[2cqw] leading-tight font-bold">Got some? Put ten cards up in three minutes. No import.</p>
        </div>
        <QrCode value={to ? inviteTo(url, to) : url} label="QR code" className="w-[15cqw] shrink-0" />
      </div>
      <p className="shrink-0 px-[2cqw] pb-[1cqw] text-center text-[1.15cqw] leading-tight wrap-anywhere">{kinds.length > 0 && `Counted ${counted}. `}{url.replace(/^https?:\/\//, "")}</p>
    </div>
  );
  return (
    <div className="page">
      <p className="no-print mb-3 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{show.name}</Link></p>
      <PageHeader className="no-print" title="Slips for tables" subtitle="Hand them to tables that are not on ShowSwap yet. The code opens a short way in: booth number and ten cards." />
      {!origin ? <Notice tone="error">This page can’t tell what address the site is on, so the QR code would not work. Open it from the site’s normal address and try again.</Notice> : (
        <>
          <style>{`${sheetCss(of)}${named ? "@media print { main .sheet + .sheet { break-before: page; } }" : ""}`}</style>
          <div className="no-print mb-6 space-y-4">
            {isLocalHost(new URL(url).host) && <Notice>This code points to an address that only works on this computer. Print it from the site’s public address.</Notice>}
            <p>
              {standing && `${standing} `}
              {kinds.length ? "Each line is a kind of card that people asked for here in vain, and how many people." : `Once ${MIN_ASKERS} people have asked for a kind of card that no table has, it stands here with the number.`}
            </p>
            {!show.table_count && <p><Link href={`${base}/edit`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Say how many tables the hall has</Link></p>}
            {waiting.length > 0 && <ChipRow label="For" current={named ? "list" : "any"} chips={[{ key: "any", label: "Any table", href: href({ list: false }) }, { key: "list", label: `With booth and name (${waiting.length})`, href: href({ list: true }) }]} />}
            {named && batches > 1 && <ChipRow label="Tables" current={String(part)} chips={Array.from({ length: batches }, (_, i) => ({ key: String(i + 1), label: `${i * BATCH + 1} to ${Math.min(waiting.length, (i + 1) * BATCH)}`, href: href({ part: i + 1 }) }))} />}
            <ChipRow label="Paper" current={of} chips={(Object.keys(PAPERS) as Paper[]).map((p) => ({ key: p, label: PAPERS[p].label, href: href({ paper: p, part }) }))} />
            <PrintButton>Print the slips</PrintButton>
            <p className="text-sm text-muted">{PER_SHEET} to a sheet, to cut along the lines. Keep the scale at 100%.</p>
          </div>
          {Array.from({ length: named ? Math.ceil(lines.length / PER_SHEET) : 1 }, (_, sheet) => (
          <div key={sheet} className="sheet mx-auto mb-6 grid w-full max-w-2xl grid-cols-2 grid-rows-3 overflow-hidden border border-line-strong bg-white text-black shadow-case [container-type:inline-size]" style={{ aspectRatio: `${paper.width} / ${paper.height}` }}>
            {named
              ? lines.slice(sheet * PER_SHEET, (sheet + 1) * PER_SHEET).map((l, i) => <div key={i} className="min-h-0 min-w-0 border-r border-b border-dashed border-[#888]">{slip(l)}</div>)
              : Array.from({ length: PER_SHEET }, (_, i) => <div key={i} aria-hidden={i > 0} className="min-h-0 min-w-0 border-r border-b border-dashed border-[#888]">{slip()}</div>)}
          </div>
          ))}
        </>
      )}
    </div>
  );
}
