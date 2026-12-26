import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { noCards } from "@/lib/tables/none";
import { one } from "@/app/_lib/form";
import type { RouteProps } from "@/app/cards/_lib/options";
import { Button, EmptyState, Notice, Tabs } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug, lastKnown, noticesForCards, packList, scanDesk, soldToday, notMine } from "@/lib/data";
import { formatDateRange } from "@/lib/format";
import { offlineEnabled } from "@/lib/pocket/worker";
import { notYours } from "@/lib/lent/words";
import { packRows } from "@/lib/rows";
import { boxDesk } from "../boxes/desk";
import { packDesk } from "../scan/desk";
import { PackList } from "./PackList";
import type { PackRow } from "./ticks";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  return { title: show ? `Packing list for ${show.name}` : "Show not found" };
}

async function PackPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/pack`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  // The case page has the sign-up form.
  const reg = getRegistration(user.id, show.id);
  if (!reg || noCards(reg)) redirect(`/my-shows/${slug}`);

  const list = packList(user.id, show.id);
  const over = list.phase === "past";
  const home = over || one((await searchParams).way) === "home";
  const rows: PackRow[] = home
    ? list.items.filter((i) => i.back || i.location !== "off_site")
    : [
        ...list.items,
        ...list.suggestions.map((s): PackRow => ({
          ...s, group: "suggest", show_card_id: null, location: "off_site", status: "available", state: "todo",
          promised: [], askers: 0, waiting: 0, back: false, open_trade: false, last_call: false,
        })),
      ];
  const desk = scanDesk(user.id, show.id, undefined, list);
  const here = `/my-shows/${show.slug}/pack`, others = home ? notMine(user.id, show.id).filter((o) => !o.gone) : [];

  return (
    <div className="page max-w-3xl!">
      <header className="mb-4">
        <p className="mb-3 text-sm">
          <Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case</Link>
        </p>
        <h1 className="type-display text-heading md:text-4xl">{home ? "Pack up" : "Packing list"}</h1>
        <p className="mt-1.5 text-muted"><b className="text-ink">{show.name}</b> · {formatDateRange(show.starts_on, show.ends_on)}</p>
      </header>
      {!over && (
        <Tabs
          label="Which way" current={home ? "home" : "show"} className="mb-4"
          items={[{ key: "show", label: "To the show", href: here }, { key: "home", label: "Back home", href: `${here}?way=home` }]}
        />
      )}
      {others.length > 0 && (
        <Notice className="mb-4">
          <b>{notYours(others.length)}.</b> <Link href={`/shows/${show.slug}/lent`} className="font-bold underline underline-offset-4">Give back</Link> before you pack:
          <ul>{others.map((o) => <li key={o.id} className="wrap-anywhere">{o.title}{o.cert && `, cert ends ${o.cert}`}: {o.owner}</li>)}</ul>
        </Notice>
      )}
      {rows.length === 0 && (home ? list.sold + list.traded === 0 : true) ? (
        <EmptyState title={home ? "Nothing to take home" : "Nothing to pack yet"} action={!over && <Button href={`/my-shows/${show.slug}/add`}>Add cards to the case</Button>}>
          {home ? "No card in this case was at the show." : "Put cards in your case for this show and they appear here, the ones people are waiting for first."}
        </EmptyState>
      ) : (
        <PackList
          key={home ? "home" : "show"} way={home ? "home" : "show"} rows={packRows(rows)} slug={show.slug} showVendorId={list.show_vendor_id}
          readAt={list.read_at} gone={list.gone}
          desk={packDesk(desk)} phase={list.phase} sold={home ? soldToday(user.id, show) : ""} offline={offlineEnabled()} boxes={boxDesk(user.id, list.show_vendor_id)}
          last={Object.fromEntries(lastKnown(list))} notices={Object.fromEntries(noticesForCards(user.id, [...new Set([...rows, ...desk.cards].map((c) => c.card_id))]))}
        />
      )}
    </div>
  );
}

export default withWordAlong(PackPage);
