// Asking the server again and again, for as long as somebody may be looking. A page that lies open on a table costs as much as a visitor
// who taps every few seconds, so it asks less often the longer nobody has touched it, not at all while its tab is out of sight, and
// less often too while no answer comes.
const MINUTE = 60_000;
const TOUCHES = ["pointerdown", "keydown", "scroll"] as const;

/** Milliseconds until the next question. `idle`: since the page was last touched. `misses`: questions in a row without an answer. */
export function nextAsk(every: number, idle: number, misses: number): number {
  const slow = idle < 3 * MINUTE ? every : idle < 15 * MINUTE ? Math.max(every, Math.min(4 * every, MINUTE)) : Math.max(every, Math.min(15 * every, 5 * MINUTE));
  return misses ? Math.max(slow, Math.min(every * 2 ** Math.min(misses, 10), MINUTE)) : slow;
}

/** While something that needs no server covers the whole page, nothing behind it asks one (src/components/across). */
export const isQuiet = () => typeof document !== "undefined" && document.documentElement?.dataset?.quiet !== undefined;

export interface PollOptions {
  /** The page is made to lie there untouched, for others to look at: only lost answers and a hidden tab make it slower. */
  display?: boolean;
  /** Whoever comes back to the tab sooner than this after the last question sees what is there. */
  fresh?: number;
}
/** Calls `ask` from time to time until the function it returns is called. An `ask` that throws, or gives false, had no answer. */
export function poll(ask: () => unknown, every: number, { display = false, fresh = 0 }: PollOptions = {}): () => void {
  let stop = false, busy = false, misses = 0, touched = Date.now(), asked = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const seen = () => document.visibilityState === "visible";
  const wait = () => {
    clearTimeout(timer);
    if (!stop && !busy && seen()) timer = setTimeout(go, Math.max(0, asked + nextAsk(every, display ? 0 : Date.now() - touched, misses) - Date.now()));
  };
  const go = async () => {
    clearTimeout(timer);
    if (stop || busy || !seen()) return;
    asked = Date.now();
    if (isQuiet()) return wait();
    busy = true;
    try { misses = (await ask()) === false ? misses + 1 : 0; } catch { misses++; }
    busy = false;
    wait();
  };
  // Somebody is back: what is on the screen may be old by now.
  const touch = () => {
    const away = Date.now() - touched >= 3 * MINUTE;
    touched = Date.now();
    if (away) wait();
  };
  const turn = () => {
    if (!seen()) { clearTimeout(timer); return; }
    touched = Date.now();
    if (Date.now() - asked >= fresh) void go();
    else wait();
  };
  for (const t of TOUCHES) window.addEventListener(t, touch, { passive: true, capture: true });
  document.addEventListener("visibilitychange", turn);
  wait();
  return () => {
    stop = true;
    clearTimeout(timer);
    for (const t of TOUCHES) window.removeEventListener(t, touch, { capture: true });
    document.removeEventListener("visibilitychange", turn);
  };
}
