import { certCheck } from "@/lib/card-words";

/** At the table, slab in hand: the number to compare, and where. "": its owner gave none. */
export function Cert({ grader, cert }: { grader: string; cert: string }) {
  const check = cert ? certCheck(grader, cert) : null, them = grader === "BGS" ? "Beckett" : grader;
  return (
    <span className="block text-sm" data-cert>
      {cert ? <>Cert number <b className="wrap-anywhere">{cert}</b></> : "No cert number given. Read it off the slab."}
      {check && <a href={check.href} target="_blank" rel="noopener noreferrer" className="flex min-h-11 w-fit items-center font-bold underline underline-offset-4">{check.exact ? `Check it at ${them}` : `Open ${them}’s check page`}<span className="sr-only"> (opens in a new tab)</span></a>}
    </span>
  );
}
