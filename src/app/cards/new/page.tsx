import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { CardForm } from "../_components/CardForm";

export const metadata: Metadata = { title: "Add a card" };

export default async function NewCardPage() {
  await requireUser("/cards/new");
  return (
    <div className="page-narrow">
      <p className="mb-3 text-sm"><Link href="/cards" className="font-bold underline underline-offset-4">My cards</Link></p>
      <PageHeader
        title="Add a card"
        subtitle={<>Only the name is required. Have a lot of cards? <Link href="/cards/import" className="font-bold text-ink underline underline-offset-4">Import a file</Link> instead. Just bought it from a vendor here? <Link href="/handover" className="font-bold text-ink underline underline-offset-4">Type their code</Link> and it fills itself in.</>}
      />
      <CardForm />
    </div>
  );
}
