import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/signs/PrintButton";
import { requireUser } from "@/lib/auth";
import { NotAllowedError, NotFoundError, getBinder } from "@/lib/data";
import { slotLabel } from "@/lib/sets/checklist";
import { PRINTING_LABEL } from "@/lib/sets/identify";
import { toId, type RouteProps } from "../../../cards/_lib/options";

export const metadata: Metadata = { title: "Missing list" };

// Only while this page is shown: other pages print with the site around them as usual.
const CSS = `
  @page { margin: 12mm; }
  @media print {
    :root { color-scheme: light; }
    body { display: block !important; min-height: 0 !important; padding: 0 !important; background: #fff !important; color: #000 !important; }
    body > :not(main), main .no-print { display: none !important; }
    main .page { padding: 0 !important; max-width: none !important; }
    main .missing { columns: 4 !important; font-size: 10pt; }
  }`;

/** The checklist to carry: a box to tick for every card still missing. */
export default async function MissingListPage({ params }: RouteProps<"id">) {
  const { id } = await params;
  const user = await requireUser(`/sets/${id}/list`);
  let binder;
  try {
    binder = getBinder(user.id, toId(id) ?? 0);
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof NotAllowedError) notFound();
    throw e;
  }
  const { set, names } = binder;
  return (
    <div className="page">
      <style>{CSS}</style>
      <p className="no-print mb-1"><Link href={`/sets/${set.id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{set.name}</Link></p>
      <h1 className="type-display text-heading wrap-anywhere">{set.name}: {set.missing.length} missing</h1>
      <p className="mt-1 mb-4">You have {set.have.size} of {set.slots?.length ?? 0}.{set.printing !== "any" && ` ${PRINTING_LABEL[set.printing]}.`}</p>
      <div className="no-print mb-6"><PrintButton>Print this list</PrintButton></div>
      <ul className="missing columns-2 gap-6 md:columns-4">
        {set.missing.map((s) => (
          <li key={s} className="flex break-inside-avoid items-baseline gap-2 py-1 leading-snug">
            <span aria-hidden="true" className="relative top-0.5 size-3.5 shrink-0 border-2 border-current" />
            <span className="type-number min-w-7">{slotLabel(s)}</span>
            <span className="min-w-0 wrap-anywhere">{names[s]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
