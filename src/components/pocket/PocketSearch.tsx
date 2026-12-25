"use client";

import Link from "@/components/Link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { agoText, askPocket, awayInPocket, quickAnswer } from "@/lib/pocket/find";
import { SHELL_PATH } from "@/lib/pocket/names";
import { fetchFor } from "@/lib/search/load";
import { properLabel } from "@/lib/search/label";
import { searchText, withoutArticle } from "@/lib/search/types";
import { backWords } from "@/lib/away";
import { placeLine, readPlace } from "@/lib/search/place";
import { wishWords } from "@/lib/search/wishes";
import { onSaved, readShow, type Copy } from "./store";

/** Two letters match half the hall. */
const MIN_LENGTH = 3;
const SETTLE_MS = 120;
/** A search that has not come back by now is probably not coming soon. */
const SLOW_MS = 4000;

/**
 * Wraps the show's search box. While somebody types, one line under the box answers from the copy on the phone; the list itself
 * always comes from the search, so there are never two lists. Without a copy nothing changes.
 */
export function PocketSearch({ slug, live, room, children }: { slug: string; live: boolean; /** Phones keep a copy of this show: its line has its place from the start, so that nothing jumps when it comes. */ room: boolean; children: ReactNode }) {
  const [copy, setCopy] = useState<Copy | null>(null);
  const [answer, setAnswer] = useState("");
  const [now, setNow] = useState(0);
  const [slow, setSlow] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turn = useRef(0);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(() => {
    void readShow(slug).then((c) => { setCopy(c); setNow(Date.now()); });
  }, [slug]);
  useEffect(() => {
    load();
    const stop = onSaved(load);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      stop();
      clearInterval(tick);
      clearTimeout(timer.current);
      clearTimeout(waiting.current);
    };
  }, [load]);

  const type = (text: string) => {
    clearTimeout(timer.current);
    turn.current++;
    // A booth may be two signs long: "D9".
    const place = copy && text.trim().length > 1 ? readPlace(text, copy.show.map, copy.show.vendors) : null;
    if (!copy || (text.trim().length < MIN_LENGTH && !place)) return setAnswer("");
    const answerFor = () => {
      const { cards: all, meant, asked } = askPocket(copy.show, { q: withoutArticle(searchText(text)) }), cards = text.trim().length < MIN_LENGTH ? [] : all;
      const says = quickAnswer(cards, live).text;
      if (asked.spot) {
        const line = placeLine(asked.spot, copy.show.map, (v) => { const a = awayInPocket(copy.show, v.id); return a ? backWords(a.about) : ""; });
        setAnswer(cards.length ? `${line}. ${says}` : line);
        return false;
      }
      // Nobody asked for a card. What the search says to it is on the page.
      if (asked.lost && !cards.length) { setAnswer(""); return true; }
      const wish = asked.wishes && wishWords(asked.wishes).join(", ");
      setAnswer(wish ? `${[asked.words && properLabel(asked.words), wish].filter(Boolean).join(": ")}. ${cards.length ? says : "Nothing listed fits all of that"}` : meant ? `Nothing for “${text.trim()}”. ${properLabel(meant)}? ${says}` : says);
      return cards.length === 0;
    };
    timer.current = setTimeout(() => {
      const asked = ++turn.current;
      // The rest of the words may come in after the first answer.
      fetchFor(text, answerFor())?.then(() => { if (asked === turn.current) answerFor(); }, () => {});
    }, SETTLE_MS);
  };
  const submit = (form: HTMLFormElement) => {
    clearTimeout(waiting.current);
    const box = form.elements.namedItem("q");
    // The same search again does not remount this, so nothing would take the line away.
    if (!copy || (box instanceof HTMLInputElement && box.value.trim() === box.defaultValue)) return;
    const query = new URLSearchParams([...new FormData(form)].flatMap(([k, v]) => (typeof v === "string" && v ? [[k, v]] : [])));
    query.set("saved", "1");
    waiting.current = setTimeout(() => setSlow(`/shows/${slug}?${query}`), SLOW_MS);
  };
  const ago = copy ? agoText(now - copy.savedAt) : "";
  return (
    <div
      onInput={(e) => { if (e.target instanceof HTMLInputElement && e.target.name === "q") type(e.target.value); }}
      onSubmit={(e) => { if (e.target instanceof HTMLFormElement) submit(e.target); }}
    >
      {children}
      {(copy || room) && (
        <p className="mt-1 flex min-h-11 max-w-2xl flex-wrap items-center gap-x-2 leading-snug" aria-live="polite" data-pocket-answer>
          {!copy ? null : slow ? (
            // A full page load on purpose: the service worker answers it from the phone.
            <a href={slow} className="font-bold underline decoration-2 underline-offset-4">The signal is slow. Search the copy on this phone</a>
          ) : answer ? (
            <>
              <b className="min-w-0 wrap-anywhere">{answer}</b>
              <span className="text-sm text-on-felt-muted">saved {ago}</span>
            </>
          ) : (
            <Link href={SHELL_PATH} prefetch={false} className="text-sm text-on-felt underline decoration-on-felt-muted underline-offset-4">
              Saved on this phone {ago}: search works without signal
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
