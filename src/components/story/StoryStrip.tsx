"use client";
// The demo's story (src/lib/demo/story.ts), told on the pages themselves: a strip above the page that says what to look at. It is part of
// the page and scrolls with it, so it covers nothing. Only the demo renders it, and only for the account the story is about.
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "@/components/Link";
import { keepStory, readStory, useKept } from "./kept";
import { sayOn, stepAt, type Step } from "./say";

interface Props { story: string; /** Who the guest is here. */ who: string; steps: readonly Step[]; /** At the end of the page: only the way on. */ foot?: boolean }

const page = () => document.getElementById("main");
/** Pages change while they are open: they refresh themselves, and a file that was read is another screen. */
const watchPage = (changed: () => void) => {
  const seen = new MutationObserver(changed), main = page();
  if (main) seen.observe(main, { childList: true, subtree: true, characterData: true });
  return () => seen.disconnect();
};
/** Large text makes the strip grow only so far, as with the bars above and below: it would push the page it is about off the screen. */
const YELLOW = "inline-flex min-h-[44px] shrink-0 items-center rounded-lg bg-primary px-[16px] py-[8px] text-center text-[min(1rem,24px)] leading-tight font-bold text-on-primary hover:bg-primary-hover";

export function StoryStrip({ story, who, steps, foot = false }: Props) {
  const path = usePathname(), query = useSearchParams(), kept = useKept();
  const here = stepAt(steps, path, query), begins = query.get("story") === story;
  /** The step they set out for, and from where. When they are somewhere else then, the page sent them away. */
  const [set, setOut] = useState<{ to: number; from: string } | null>(null);
  const on = kept !== null && kept.story === story && !kept.shut;
  const at = here >= 0 ? here : Math.min(kept?.at ?? 0, steps.length - 1);
  const said = useSyncExternalStore(watchPage, () => (on && !foot && here >= 0 ? sayOn(steps[here], page()?.innerText ?? "") : ""), () => "");

  useEffect(() => {
    if (foot) return;
    if (begins) {
      keepStory({ story, at: Math.max(here, 0), shut: false });
      // Out of the address, or a reload would begin again what was closed.
      const rest = new URLSearchParams(location.search);
      rest.delete("story");
      window.history.replaceState(null, "", `${path}${rest.size ? `?${rest}` : ""}`);
      return;
    }
    const now = readStory();
    if (here >= 0 && now?.story === story && !now.shut && now.at !== here) keepStory({ ...now, at: here });
  }, [begins, foot, here, path, story]);

  // Next.js leaves the page where it is when its top is in sight, and with large text the strip is above that.
  useEffect(() => {
    if (set && set.to === here && set.from !== path) window.scrollTo(0, 0);
  }, [set, here, path]);

  if (!on) return null;
  const close = () => {
    keepStory({ story, at, shut: true });
    // The button that had the focus is gone.
    page()?.focus({ preventScroll: true });
  };
  const sentAway = here < 0 && set !== null && set.from !== path ? set.to : -1;
  const to = here >= 0 ? here + 1 : sentAway >= 0 ? sentAway + 1 : at;
  const go = to < steps.length ? steps[to] : null;
  const next = (
    <Link href={go?.href ?? "/#demo-doors"} onClick={() => (go ? setOut({ to, from: path }) : keepStory({ story, at, shut: true }))} className={YELLOW}>
      {go ? `${here < 0 && sentAway < 0 ? "Go on" : "Next"}: ${go.title}` : "Pick another story"}
    </Link>
  );
  if (foot) return here >= 0 && <nav aria-label="Go on with the story" className="no-print felt"><div className="page-x py-4">{next}</div></nav>;
  return (
    <aside aria-label="A show day in two minutes" className="no-print felt border-b border-white/20">
      <div className="page-x py-[12px]">
        <div className="flex items-start justify-between gap-4 text-[min(0.875rem,19px)]">
          <p className="py-[4px] text-on-felt-muted">{(sentAway >= 0 ? sentAway : at) + 1} of {steps.length}. You are {who}.</p>
          <button type="button" onClick={close} className="-my-[8px] min-h-[44px] shrink-0 font-bold underline underline-offset-4">Close<span className="sr-only"> the story</span></button>
        </div>
        <div className="flex flex-col items-start gap-[8px] md:flex-row md:items-center md:justify-between md:gap-8">
          <p aria-live="polite" className="text-[min(1rem,24px)] leading-normal font-bold text-pretty wrap-anywhere md:text-[min(1.125rem,27px)]">
            {here >= 0 ? said : sentAway >= 0 ? `“${steps[sentAway].title}” cannot be shown right now.` : "Look around as long as you like. The story waits here."}
          </p>
          {next}
        </div>
      </div>
    </aside>
  );
}
