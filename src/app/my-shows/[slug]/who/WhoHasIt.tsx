"use client";
// What the search of a vendor's own case says about the rest of the room: "not me, but B07 does".
import Link from "@/components/Link";
import { useEffect, useRef, useState } from "react";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { onSaved, readShow, type Copy } from "@/components/pocket/store";
import { fetchFor } from "@/lib/search/load";
import { allOf, leftOut } from "@/lib/search/correct";
import { AlsoNamed } from "@/components/search/Instead";
import { isEnough } from "@/lib/search/meaning";
import { kindAsked } from "@/lib/search/spoken";
import { properLabel } from "@/lib/search/label";
import { Button } from "@/components/ui";
import { answerFromCopy, chanceText, whyFirst, type OtherBooth, type RoomAnswer } from "@/lib/not-me";
import { agoText } from "@/lib/pocket/find";
import { HandOver, type HandOverProps } from "./HandOver";
import { useOutbox } from "./outbox";

/** Two letters match half the hall. */
const DEBOUNCE_MS = 150;
/** Then the copy on the phone answers, and the live answer takes its place when it comes. */
const PATIENCE_MS = 900;
/** On the screen for this long, it was read to somebody. */
const READ_MS = 2500;
const SHOWN = 3;

export interface WhoProps {
  slug: string;
  showVendorId: number;
  vendorName: string;
  /** What is searched for, without the polite words. */
  q: string;
  /** They turned down another reading of it. */
  exactly: boolean;
  /** Matches in the vendor's own case: any at all, and any that can be had from the table now. */
  inCase: boolean;
  mine: boolean;
  /** Registrations of people this vendor has blocked, for the answer from the copy. */
  skip: number[];
  onSent: () => void;
  /** Asks for another name. */
  onAsk: (q: string) => void;
  /** A sport or a game was asked for, and cards in this case do not say theirs: the vendor looks there first. */
  unsaid?: boolean;
  /** What the case shows instead of what was typed. */
  shown?: string;
}
interface Heard { q: string; answer: RoomAnswer; /** Set when it comes from the copy on this phone: how old that is. */ saved: string }
const NOTHING: RoomAnswer = { q: "", home: [], booths: [], apart: [], gone: false, sighting: "" };
interface Sent { key: string; vendor: string; booth: string }

export function WhoHasIt({ slug, showVendorId, vendorName, q, exactly, inCase, mine, skip, onSent, onAsk, unsaid, shown }: WhoProps) {
  const [copy, setCopy] = useState<Copy | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null);
  /** Neither the server nor a copy could answer this. */
  const [lost, setLost] = useState("");
  const [screen, setScreen] = useState<HandOverProps | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [all, setAll] = useState("");
  const { state: box, say } = useOutbox(showVendorId, slug);
  const asking = isEnough(q);

  useEffect(() => {
    const load = () => void readShow(slug).then(setCopy);
    load();
    return onSaved(load);
  }, [slug]);

  const copyRef = useRef(copy);
  useEffect(() => { copyRef.current = copy; }, [copy]);
  const skipKey = skip.join(",");
  useEffect(() => {
    if (!asking) return;
    const stop = new AbortController();
    const fromCopy = async () => {
      const have = copyRef.current;
      // Without signal they may not come: then the copy answers without them.
      await fetchFor(q, true)?.catch(() => {});
      if (stop.signal.aborted) return;
      if (have) setHeard({ q, answer: answerFromCopy(have.show, showVendorId, q, skipKey.split(",").map(Number)), saved: agoText(Date.now() - have.savedAt) });
      else setLost(q);
    };
    const patience = setTimeout(fromCopy, DEBOUNCE_MS + PATIENCE_MS);
    const start = setTimeout(async () => {
      try {
        const res = await fetch(`/my-shows/${slug}/who?q=${encodeURIComponent(q)}`, { cache: "no-store", signal: stop.signal });
        if (!res.ok) throw new Error(String(res.status));
        const answer = (await res.json()) as RoomAnswer;
        if (!stop.signal.aborted) { setHeard({ q, answer, saved: "" }); setLost(""); }
      } catch {
        fromCopy();
      }
      clearTimeout(patience);
    }, DEBOUNCE_MS);
    return () => { stop.abort(); clearTimeout(patience); clearTimeout(start); };
  }, [q, asking, slug, showVendorId, skipKey]);

  // The answer to the word before stays until the next one is there, so the list does not blink with every letter.
  const now = asking && heard && (heard.q === q || q.startsWith(heard.q) || heard.q.startsWith(q)) ? heard : null;
  const settled = now?.q === q;
  const answer = exactly && now?.answer.meant ? NOTHING : now?.answer;
  const home = answer?.home ?? [];

  // They have none at all, so they were not looking for their own card: somebody asked.
  const counts = Boolean(settled && !inCase && !home.length && !kindAsked(q));
  useEffect(() => {
    if (!counts || !say) return;
    const timer = setTimeout(() => say({ op: "asked", q }), READ_MS);
    return () => clearTimeout(timer);
  }, [counts, q, say]);

  const show = (b: OtherBooth) => setScreen({
    about: [b.card.name, b.card.line].filter(Boolean).join(" · "), booth: b.booth || undefined, title: b.vendor, way: b.way?.say, note: chanceText(b),
    path: `/shows/${slug}/cards/${b.card.show_card_id}?from=${showVendorId}`, caption: "Scan to take this with you: the card, the booth and the map. No account needed.", sender: vendorName,
    onClose: () => setScreen(null),
    onSent: () => {
      const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      say?.({ op: "sent", key, card: b.card.show_card_id, q });
      setSent({ key, vendor: b.vendor, booth: b.booth });
      setScreen(null);
      onSent();
    },
  });
  const showApart = (b: OtherBooth) => setScreen({
    about: [b.card.name, b.card.line].filter(Boolean).join(" · "), title: `${b.vendor} has one, but not at the show today`, path: `/shows/${slug}/cards/${b.card.show_card_id}`,
    caption: `Scan to see it and to ask ${b.vendor} to bring it.`, onClose: () => setScreen(null),
  });
  const showSearch = () => setScreen({
    about: q, title: "Nobody here has one listed", note: answer?.sighting || undefined, path: `/shows/${slug}?q=${encodeURIComponent(q)}&asked=1`,
    caption: "Scan to look for yourself. With an account you can be told when one turns up.", onClose: () => setScreen(null),
  });

  /** They have one themselves, at home or in the case. */
  const other = home.length || inCase ? " else" : "";
  const booths = answer?.booths ?? [];
  const list = (
    <>
      <ul className="divide-y divide-line">
        {(all === q ? booths : booths.slice(0, SHOWN)).map((b, i) => <Row key={b.show_vendor_id} b={b} first={i === 0 && !mine && !unsaid} onShow={() => show(b)} />)}
      </ul>
      {booths.length > SHOWN && all !== q && <Button variant="ghost" size="sm" onClick={() => setAll(q)}>{booths.length - SHOWN} more</Button>}
      {(booths.length > 1 || now?.saved) && (
        <p className="pt-2 text-sm text-muted">
          {now?.saved ? `From the copy on this phone, saved ${now.saved}. Cards may have sold since, and it does not know whose turn it is.` : whyFirst(booths)}
        </p>
      )}
    </>
  );

  return (
    <div data-who aria-live="polite">
      {sent && !asking && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 rounded-lg bg-sale-bg px-3 py-2 font-bold text-sale-fg" data-sent>
          <span className="min-w-0 flex-1 basis-52 wrap-anywhere">
            {box.trouble ? box.trouble : `Sent over to ${sent.vendor}${sent.booth ? `, ${sent.booth}` : ""}. ${box.offline ? "They hear it when you have signal." : "They can see that somebody is coming."}`}
          </span>
          <button type="button" className="min-h-11 underline decoration-2 underline-offset-4" onClick={() => { say?.({ op: "unsent", key: sent.key }); setSent(null); }}>Undo</button>
        </p>
      )}
      {asking && !answer && lost === q && <p className="mt-3 text-muted">No signal, and this show is not saved on this phone, so only your own case was searched.</p>}
      {asking && !answer && lost !== q && !mine && <p className="mt-3 min-h-11 text-muted">Looking round the room…</p>}
      {answer && (
        <div className={cx("mt-3 space-y-3", !settled && "opacity-60")}>
          {answer.near && answer.near !== shown && <AlsoNamed near={answer.near} to={() => onAsk(properLabel(answer.near!))} />}
          {answer.meant && !inCase && !allOf(q, answer.meant) && <p className="leading-snug" data-meant>{leftOut(q, answer.meant) ? `No card here with ${leftOut(q, answer.meant)}` : `Nobody has “${q}”`}. This is for <b>{properLabel(answer.meant)}</b>.</p>}
          {home.length > 0 && (
            <div className="rounded-xl border-2 border-primary bg-surface px-3 py-2.5 md:px-4" data-home>
              <p className="type-title text-lg">{inCase ? "And" : "You own"} {home.length === 1 ? "one" : (answer.homeAll ?? home.length).toLocaleString("en-US")} that {home.length === 1 ? "is" : "are"} not in this case</p>
              <ul>
                {home.map((c) => (
                  <li key={c.card_id}>
                    <Link href={`/cards/${c.card_id}`} prefetch={false} className="flex min-h-11 flex-col justify-center leading-snug">
                      <b className="underline decoration-line-strong decoration-2 underline-offset-4 wrap-anywhere">{c.name}</b>
                      <span className="text-sm text-muted wrap-anywhere">{[c.line, c.place, c.noted && "in your note", c.keep && "not for sale", c.list && `on your list “${c.list}”`].filter(Boolean).join(" · ")}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {answer.homeAll && <Link href={`/cards?q=${encodeURIComponent((answer.meant ?? answer.homeOf ?? q).replaceAll("\n", " or "))}`} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4" data-all-home>See all of them in My cards</Link>}
            </div>
          )}
          {answer.own && !home.length && !inCase && <p className="leading-snug" data-none-there>None of your cards there fits. Try the name alone.</p>}
          {booths.length > 0 && (mine ? (
            <details className="rounded-xl border border-line bg-surface px-3 md:px-4">
              <summary className="flex min-h-12 items-center font-bold">{plural(booths.length, "other booth")} here {booths.every((b) => b.chance === "see") ? `${booths.length === 1 ? "shows" : "show"} one, not for sale` : `${booths.length === 1 ? "has" : "have"} one too`}</summary>
              <div className="border-t border-line pb-3">{list}</div>
            </details>
          ) : (
            <section aria-label="Who here has it" className="rounded-xl border-2 border-line-strong bg-surface px-3 pt-2.5 pb-3 md:px-4">
              <h3 className="type-title text-lg">{unsaid ? `Others that say ${kindAsked(q)}` : booths.every((b) => b.chance === "see") ? `${booths.length === 1 ? "One table shows" : `${booths.length} tables show`} one, not for sale` : booths.length === 1 ? `${booths[0].booth || booths[0].vendor} has it` : `${booths.length} booths here have it`}</h3>
              {list}
            </section>
          ))}
          {!booths.length && !mine && !answer.own && kindAsked(q) && <p className="leading-snug" data-kind-unsaid>No other card here says “{kindAsked(q)}”. Many vendors do not write it, so ask for a player, a character or a set.</p>}
          {!booths.length && !mine && !answer.own && !kindAsked(q) && (
            <section aria-label={`Nobody${other} here has it`} className="rounded-xl border-2 border-line-strong bg-surface px-3 py-2.5 md:px-4" data-nobody>
              <h3 className="type-title text-lg">{answer.apart.length ? `Nobody${other} has one listed at the show` : answer.gone ? "It was here, and it is gone" : `Nobody${other} here has it listed`}</h3>
              {answer.apart.slice(0, 2).map((b) => (
                <div key={b.show_vendor_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-1.5">
                  <p className="min-w-0 flex-1 basis-48 leading-snug wrap-anywhere"><b>{b.vendor}</b>{b.booth && ` (${b.booth})`} has one at home: {b.card.name}{b.card.line && `, ${b.card.line}`}</p>
                  <Button size="sm" variant="secondary" onClick={() => showApart(b)}>Ask for it</Button>
                </div>
              ))}
              {answer.hall && <p className="leading-snug text-muted" data-hall>{answer.hall}</p>}
              {answer.sighting && <p className="leading-snug" data-sighting>{answer.sighting}</p>}
              {now?.saved && <p className="text-sm text-muted">From the copy on this phone, saved {now.saved}.</p>}
              {!answer.apart.length && <Button size="sm" variant="secondary" className="mt-2" onClick={showSearch}>Show them how to find one</Button>}
            </section>
          )}
          {settled && box.counted.has(q) && (
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted" data-counted>
              Noted for the organizer: somebody asked for this.
              <button type="button" className="min-h-11 font-bold text-ink underline underline-offset-4" onClick={() => say?.({ op: "unasked", q })}>No, that was me</button>
            </p>
          )}
        </div>
      )}
      {screen && <HandOver {...screen} />}
    </div>
  );
}

function Row({ b, first, onShow }: { b: OtherBooth; first: boolean; onShow: () => void }) {
  const note = chanceText(b);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5" data-booth={b.booth}>
      <BoothTag booth={b.booth} size="lg" />
      <div className="min-w-0 flex-1 basis-44 leading-snug">
        {b.way && <p className="font-bold">{b.way.say}</p>}
        <p className="text-sm wrap-anywhere"><b>{b.vendor}</b>: {b.card.name}{b.card.line && `, ${b.card.line}`}{b.more > 0 && `, and ${b.more} more`}</p>
        {note && <p className="text-sm">{note}</p>}
        {b.thanked && <p className="text-sm text-muted">They sent somebody to you, who came.</p>}
      </div>
      <Button variant={first ? "primary" : "secondary"} onClick={onShow} className="max-sm:w-full" aria-label={`Show them the way to ${b.vendor}`}>Show them</Button>
    </li>
  );
}
