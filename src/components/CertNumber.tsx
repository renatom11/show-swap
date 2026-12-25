import { CopyList } from "@/app/sets/_components/CopyList";
import { certCheck } from "@/lib/card-words";

/** The number on a slab: who says so, and one tap to the grader's own page for it. Never a tick: nobody here has checked it. */
export function CertNumber({ grader, cert }: { grader: string; cert: string }) {
  const check = certCheck(grader, cert), them = grader === "BGS" ? "Beckett" : grader || "the grader";
  return (
    <div data-cert>
      <p className="text-sm text-muted">Cert number</p>
      <p className="type-number text-lg wrap-anywhere">{cert}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1">
        {check && (
          <a href={check.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
            {check.exact ? `Check it at ${them}` : `Open ${them}’s check page`}<span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
        {!check?.exact && <CopyList text={cert} label="Copy the number" variant="secondary" />}
      </div>
      <p className="text-sm text-muted">
        The vendor gave this number and ShowSwap has not checked it. Fakes can carry a real number, so with the slab in your hand compare the number, the card and the grade with what {them} shows.
      </p>
    </div>
  );
}
