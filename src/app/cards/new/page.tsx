import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { MissingNote } from "@/components/missing/MissingNote";
import { PageHeader } from "@/components/ui";
import { noticesByNumber, sawMissing } from "@/lib/data";
import { requireUser } from "@/lib/auth";
import { one } from "@/app/_lib/form";
import { GRADERS } from "@/lib/scan/cert";
import { CardForm } from "../_components/CardForm";
import type { RouteProps } from "../_lib/options";

export const metadata: Metadata = { title: "Add a card" };

async function NewCardPage({ searchParams }: RouteProps) {
  const sp = await searchParams;
  const cert = one(sp.cert).replace(/[^A-Za-z0-9 -]/g, "").slice(0, 40);
  const slug = one(sp.scan);
  const slab = cert ? { cert, grader: GRADERS.find((g) => g === one(sp.grader)) ?? "", show: /^[a-z0-9-]+$/.test(slug) ? slug : "" } : undefined;
  const user = await requireUser(slab ? `/cards/new?${new URLSearchParams({ cert, grader: slab.grader, scan: slab.show })}` : "/cards/new");
  const notices = slab ? noticesByNumber(user.id, slab.cert, slab.grader).slice(0, 3) : [];
  sawMissing(user.id, notices.map((n) => n.id));
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href="/cards" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My cards</Link></p>
      <PageHeader
        title="Add a card"
        subtitle={<>Only the name is required. Have a lot of cards? <Link href="/cards/import" className="font-bold text-ink underline underline-offset-4">Import a file</Link> instead. Just bought it from a vendor here? <Link href="/handover" className="font-bold text-ink underline underline-offset-4">Type their code</Link> and it fills itself in.</>}
      />
      {notices.map((n) => <MissingNote key={n.id} notice={n} checkLabel={!slab?.grader} className="mb-5" />)}
      <CardForm slab={slab} />
    </div>
  );
}

export default withWordAlong(NewCardPage);
