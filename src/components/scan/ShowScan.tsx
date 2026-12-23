"use client";
// Somebody else's slab, at a table: point, and its page at this show opens. The numbers come from the copy of the show on the phone, so it
// works without signal too; a phone that has no copy asks the server once.
import { useCallback, useEffect, useRef, useState } from "react";
import { LOCATION_SHORT } from "@/components/badges";
import { onSaved, readShow, syncShow } from "@/components/pocket/store";
import { Button } from "@/components/ui";
import type { ShowSlab } from "@/lib/data";
import { MissingNote } from "@/components/missing/MissingNote";
import type { MissingNotice } from "@/lib/scan/missing";
import { Steady, type RawCode, type Seen } from "@/lib/scan/cert";
import type { PocketShow } from "@/lib/pocket/format";
import { Camera, buzz, type Flash } from "./Camera";
import { TypeIn } from "./TypeIn";

export type SlabHere = Omit<ShowSlab, "vendor_id">;

/** Every slab in a saved copy of a show. */
export function slabsOf(copy: PocketShow): SlabHere[] {
  return copy.cards.filter((c) => c.cert_number).map((c) => ({
    show_card_id: c.show_card_id, cert: c.cert_number, grader: c.grader, grade: c.grade, name: c.name, set_name: c.set_name, year: c.year, variant: c.variant, condition: c.condition,
    status: c.status, location: c.location, vendor_name: c.vendor_name, booth: c.booth,
  }));
}

export interface ShowScanProps {
  slug: string;
  /** Opens a page of the show. */
  go: (href: string) => void;
  /** From the saved copy, when this is drawn from it. Left out: this component finds them itself. */
  slabs?: SlabHere[];
  /** Asks the server for the slabs, when there is no copy. */
  ask?: () => Promise<SlabHere[]>;
  /** Asks whether there is a notice about a slab that is in no case here. */
  missing?: (cert: string, grader: string) => Promise<MissingNotice[]>;
}

const where = (c: SlabHere) => `${c.vendor_name}${c.booth ? `, booth ${c.booth}` : ""}`;

export function ShowScan({ slug, go, slabs: given, ask, missing }: ShowScanProps) {
  const [loaded, setLoaded] = useState<SlabHere[] | null>(null);
  const [trouble, setTrouble] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [choice, setChoice] = useState<{ cards: SlabHere[]; cert: string } | null>(null);
  const [notices, setNotices] = useState<{ cert: string; list: MissingNotice[]; grader: string } | null>(null);
  const steady = useRef(new Steady<SlabHere>());
  const flashes = useRef(0);
  const slabs = given ?? loaded;

  const load = useCallback(async () => {
    const copy = await readShow(slug);
    if (copy) return setLoaded(slabsOf(copy.show));
    if (await syncShow(slug)) {
      const fresh = await readShow(slug);
      if (fresh) return setLoaded(slabsOf(fresh.show));
    }
    try { setLoaded(await ask!()); setTrouble(false); } catch { setTrouble(true); }
  }, [slug, ask]);
  useEffect(() => {
    if (given) return;
    const t = setTimeout(() => void load(), 0);
    const stop = onSaved(() => void load());
    const again = () => void load();
    window.addEventListener("online", again);
    return () => { clearTimeout(t); stop(); window.removeEventListener("online", again); };
  }, [given, load]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1100);
    return () => clearTimeout(t);
  }, [flash]);

  const show = (tone: Flash["tone"], title: string, text = "") => { flashes.current++; setFlash({ id: flashes.current, tone, title, text }); buzz(tone); };
  const open = (c: SlabHere) => { show("good", c.name, where(c)); go(`/shows/${slug}/cards/${c.show_card_id}`); };
  const act = ({ match, reading }: Seen<SlabHere>) => {
    if (match.sure) return open(match.cards[0]);
    // An address that is not a grading company's: a poster, a shop, one of our own signs.
    if (!match.cards.length && !reading.plain) return;
    show(match.cards.length ? "again" : "stop", match.cards.length ? "Is it this one?" : "Not in a case here");
    const cert = reading.certs[0] ?? "";
    setChoice({ cards: match.cards, cert });
    // Never about a slab in somebody's case: that would tell a passer-by something about the vendor behind it.
    if (!match.cards.length && cert) missing?.(cert, reading.grader).then((list) => setNotices({ cert, list, grader: reading.grader }), () => {});
  };
  const onCodes = (codes: RawCode[], now: number) => {
    if (!slabs) return;
    const s = steady.current.next(codes, slabs, now);
    if (s) act(s);
  };

  return (
    <div>
      <Camera onCodes={onCodes} flash={flash} why="Point at the code on a slab’s label and its page opens. Your browser will ask to use the camera. Nothing is recorded or sent." />
      {!slabs && <p className="mt-2 text-sm text-muted" role="status">{trouble ? "No signal, and this show is not saved on this phone yet. It starts by itself when the signal is back." : "Getting the cards of this show…"}</p>}
      <div aria-live="polite">
        {choice && (choice.cards.length ? (
          <section className="mt-3 rounded-xl border-2 border-ink bg-surface p-3">
            <h2 className="type-title text-lg">Is it {choice.cards.length === 1 ? "this one" : "one of these"}?</h2>
            <p className="text-sm text-muted">The code does not say it for certain. Compare the number with the label.</p>
            <ul className="mt-2 space-y-2">
              {choice.cards.slice(0, 5).map((c) => (
                <li key={c.show_card_id}>
                  <Button variant="secondary" block className="justify-between! text-left" onClick={() => open(c)}>
                    <span className="min-w-0 wrap-anywhere">{c.name} {c.grader} {c.grade}<span className="block text-sm font-normal text-muted">{where(c)}</span></span>
                    <span className="type-number shrink-0">{c.cert}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <>
            <p className="mt-3 rounded-xl border-2 border-line-strong bg-surface px-3 py-3">
              <b>Cert {choice.cert} is not in any case at this show.</b> Vendors do not list everything they bring, so ask at the table.
            </p>
            {notices?.cert === choice.cert && notices.list.map((n) => <MissingNote key={n.id} notice={n} checkLabel={!notices.grader} className="mt-3" />)}
          </>
        ))}
      </div>
      {slabs && (
        <TypeIn cards={slabs} keyOf={(c) => c.show_card_id} onPick={open} whose="the slabs at this show" note={(c) => [where(c), c.status === "sold" || c.status === "traded" ? c.status : c.location === "off_site" ? LOCATION_SHORT.off_site.toLowerCase() : ""].filter(Boolean).join(", ")} />
      )}
    </div>
  );
}
