/** A card the viewer gets. Null: not graded. "": a slab whose owner gave no number. */
export interface Got { name: string; cert: string | null }

/** Before "Yes, we swapped": only when a card they get has a number. */
export function Compare({ get, className }: { get: readonly Got[]; className?: string }) {
  const slabs = get.filter((c) => c.cert);
  if (!slabs.length) return null;
  const [one] = slabs;
  return (
    <p className={className} data-compare>
      <b>Compare first:</b>{" "}
      {slabs.length === 1 ? <>the label on {get.length === 1 ? "the slab you get" : one.name} must say <b className="wrap-anywhere">{one.cert}</b>.</>
        : <>the labels must say {slabs.map((c, i) => <span key={i}>{i > 0 && (i === slabs.length - 1 ? " and " : ", ")}<b className="wrap-anywhere">{c.cert}</b> ({c.name})</span>)}.</>}
    </p>
  );
}

export const notAgreed = (get: readonly Got[]): string => (get.length > 1 ? "A card is not the one we agreed on" : get[0]?.cert != null ? "This is not the slab we agreed on" : "This is not the card we agreed on");
export const WRONG_YES = "Yes, it was another card", WRONG_NO = "No, it was the right card", SETTLED = "It is settled";
/** One tap can be a slip, and somebody else reads it. */
export const wrongAsk = (get: readonly Got[], who: string, last = false) => ({ text: `Say that ${get.length > 1 ? "a card is not the one" : `this is not the ${get[0]?.cert != null ? "slab" : "card"}`} you agreed on? ${who} hears it and can answer. Nobody else reads it, and the trade stays as it is.${last ? " You have said it once before: this is the last time you can say it." : ""}`, yes: "Yes, say so", no: "No, leave it" });
