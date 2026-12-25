// One line at the top of the start page, and where somebody has just saved a card (`boxed`): nobody can mail them a new password. Until they made a key or said "Not now", and then never again.
import Link from "@/components/Link";
import { isDemoAccount, wantsSpareLine } from "@/lib/data";
import { passSpareLineAction } from "./actions";

export function SpareLine({ userId, email, boxed }: { userId: number; email: string; boxed?: boolean }) {
  if (isDemoAccount(email) || !wantsSpareLine(userId)) return null;
  return (
    <div className={boxed ? "mb-4 rounded-xl border border-line bg-surface px-4" : "border-b border-line bg-surface"} data-spare-line>
      <div className={boxed ? "flex flex-wrap items-center gap-x-5 py-1" : "page-x flex flex-wrap items-center gap-x-5 py-1"}>
        <Link href="/account#spare" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Write down a spare key</Link>
        <span className="min-w-0 text-sm text-muted">It gets you back in when you forget your password.</span>
        <form action={passSpareLineAction}><button type="submit" className="min-h-11 font-bold underline underline-offset-4">Not now</button></form>
      </div>
    </div>
  );
}
