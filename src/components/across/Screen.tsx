"use client";
// One phone between two people. The upper half is for the person opposite, turned round so that they read it from their side; the lower half
// is for whoever holds the phone. Both see the same conversation, each in their own language. Nothing here asks the server for anything, and
// no number is, and only the two languages are remembered, on this phone, and until the end of the day that somebody does not hear well.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { facts, knownOf, nameIn, printed, type AcrossCard, type MyHold, type Names } from "@/lib/across/card";
import { LANGS, LANG_NAME, PHRASES, TIME_LOCALE, type Lang, type Phrase } from "@/lib/across/phrases";
import { CHILD, ELSE, FITS, STAFF_ANSWERS, STAFF_SAYS, STAFF_TO_WORDS, TO_STAFF, type StaffSay } from "@/lib/across/staff";
import { ENDS, TALK, TO_WORDS, WRITTEN, answersTo, follow, fresh, opening, questions, starts, times, type Ask, type Moment, type Side } from "@/lib/across/talk";
import { SHOW_STAFF } from "@/lib/across/cant-talk";
import { useAwake } from "../awake";
import { CardFace } from "../CardFace";
import { cx } from "../cx";

export interface ScreenProps {
  /** "staff": whoever holds the phone has something to say to the staff of the show, in English, and nothing at all is remembered. */
  side: Side | "staff";
  card: AcrossCard | null;
  /** With it the screen opens on that sentence: whoever picks up a card has nothing to look for and nothing to type. */
  hold?: MyHold | null;
  /** From the saved copy of a show. Otherwise they are fetched. */
  names?: () => Names;
  onClose: () => void;
}
/** What the person opposite is looking at. `words`: typed, with a question or alone. */
interface Shown { ask: Ask | null; staff?: StaffSay; words?: string; at?: Date }

const KEPT = "showswap-across";
const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);
function langOfPhone(): Lang {
  for (const tag of navigator.languages ?? []) {
    if (/^zh/i.test(tag)) return /hant|tw|hk|mo/i.test(tag) ? "zh-Hant" : "zh-Hans";
    const found = LANGS.find((l) => l === tag.slice(0, 2).toLowerCase());
    if (found) return found;
  }
  return "en";
}
const today = () => new Date().toDateString();
/** `deaf`: the day on which they said it. */
interface Kept { me: Lang; them: Lang; deaf?: string }
function keptAtStart(): Kept {
  let kept: { [K in keyof Kept]?: unknown } = {};
  try { kept = JSON.parse(localStorage.getItem(KEPT) ?? "{}") ?? {}; } catch {}
  return { me: isLang(kept.me) ? kept.me : langOfPhone(), them: isLang(kept.them) ? kept.them : "en", ...(kept.deaf === today() && { deaf: today() }) };
}

/** Japanese, Chinese and Korean signs are twice as wide and need more air between the lines. */
const wide = (l: Lang) => l === "ja" || l === "ko" || l.startsWith("zh");
const flow = (l: Lang) => cx("text-balance", l === "ko" ? "break-keep wrap-anywhere" : l === "ja" ? "[word-break:auto-phrase] wrap-anywhere" : "wrap-anywhere");
/** As large as the text allows. In rem as well, so that it grows with the phone's own text size. */
const SIZES = ["text-[max(1.875rem,min(12.5vw,8dvh))]", "text-[max(1.625rem,min(11vw,6.4dvh))]", "text-[max(1.5rem,min(9.4vw,5.2dvh))]", "text-[max(1.25rem,min(7.4vw,3.9dvh))]", "text-[max(1.125rem,min(6vw,3.2dvh))]"];
/** `less`: a step smaller, where it has been read already. */
function size(text: string, lang: Lang, less = 0): string {
  const w = [...text].reduce((n, c) => n + (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]/.test(c) ? 1.9 : 1), 0);
  const fit = SIZES[Math.min(SIZES.length - 1, (w < 14 ? 0 : w < 26 ? 1 : w < 46 ? 2 : 3) + less)];
  return cx(fit, wide(lang) ? "leading-[1.22]" : "leading-[1.08] tracking-[-0.02em]", "font-extrabold", flow(lang));
}
const clock = (at: Date, lang: Lang) => new Intl.DateTimeFormat(TIME_LOCALE[lang], { hour: "numeric", minute: "2-digit" }).format(at);
const say = (key: Phrase, lang: Lang, at?: Date) => PHRASES[key][lang].replace("{time}", at ? clock(at, lang) : "");

const PLAIN = "flex min-h-11 w-full items-center rounded-lg border-2 border-line-strong bg-surface px-3 py-1.5 text-left leading-tight font-bold hover:border-ink";
const SMALL = "flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-lg px-2 py-1 text-center leading-tight font-bold underline decoration-2 underline-offset-4 hover:bg-sunken";
const ROUND = "grid size-[min(2.75rem,52px)] shrink-0 place-items-center rounded-full border-2 border-line-strong bg-surface hover:border-ink";

export function Screen({ side, card, hold, names: brought, onClose }: ScreenProps) {
  const box = useRef<HTMLDialogElement>(null), mine = useRef<HTMLDivElement>(null);
  const staff = side === "staff";
  const [{ me, them, deaf: since }, setKept] = useState<Kept>(() => (staff ? { me: "en", them: "en", deaf: today() } : keptAtStart())), deaf = since !== undefined;
  const [turned, setTurned] = useState(true);
  const known = card && knownOf(card, side === "visitor" ? hold : null), first = opening(known);
  const [shown, setShown] = useState<Shown | null>(first && { ask: first });
  const [answer, setAnswer] = useState<Phrase | null>(null);
  /** What they wrote as their answer, and whether they are at it. */
  const [said, setSaid] = useState(""), [writing, setWriting] = useState(false);
  const [asked, setAsked] = useState<Ask[]>(first ? [first] : []);
  const [panel, setPanel] = useState<"talk" | "all" | "write" | "time" | "number">("talk");
  const [choosing, setChoosing] = useState(false);
  // For a phone in English, or one that was set to it, that stands with "More questions".
  const [mineFirst] = useState(() => me !== "en" || !/^en/i.test(navigator.language));
  const [text, setText] = useState("");
  /** What the visitor would pay, while they write it, and the last number the vendor wrote. In the memory of the open page alone. */
  const [number, setNumber] = useState(""), [theirs, setTheirs] = useState("");
  const [names, setNames] = useState<Names | null>(() => brought?.() ?? null);

  useAwake();
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); mine.current?.focus(); return () => d?.close(); }, []);
  // With large letters both halves do not fit on the screen: then the answer comes into view for whoever asked. Where they fit nothing moves.
  useEffect(() => { if (answer) mine.current?.querySelector("[data-answer]")?.scrollIntoView({ block: "start" }); }, [answer, said]);
  // The other way round: with "I cannot hear you" on, what was just asked comes into view for whoever reads it, that sentence and the answers with it.
  const upright = !turned, tapped = asked.length > (first ? 1 : 0) || shown?.staff !== undefined || shown?.words !== undefined;
  useEffect(() => { if (deaf && tapped && shown && panel === "talk" && !answer && !writing) box.current?.querySelector("[data-asked]")?.scrollIntoView({ block: upright ? "start" : "end" }); }, [deaf, tapped, shown, panel, answer, writing, upright]);
  // Nothing behind this asks the server while two people are talking (src/lib/poll.ts).
  useEffect(() => { document.documentElement.dataset.quiet = ""; return () => { delete document.documentElement.dataset.quiet; }; }, []);
  const pokemon = card !== null && /pok[eé]mon/i.test(card.category);
  useEffect(() => {
    if (!pokemon || names) return;
    let gone = false;
    // Without them the card has its English name.
    import("@/components/across/names").then((m) => { if (!gone) setNames(m.allNames()); }, () => {});
    return () => { gone = true; };
  }, [pokemon, names]);

  const keep = (next: Partial<Kept>) => {
    const now = { me, them, deaf: since, ...next };
    setKept(now);
    try { localStorage.setItem(KEPT, JSON.stringify(now)); } catch {}
  };
  const at: Moment = { side: staff ? "visitor" : side, card: known, same: me === them, asked, deaf };
  const next = shown?.ask && answer ? follow(shown.ask, answer, at) : [];
  /** It stands there since the screen opened. Then they can still say first that they do not hear. */
  const untouched = first !== null && asked.length === 1 && !shown?.words;
  const over = Boolean(answer && shown?.ask && ENDS.includes(shown.ask));
  const list = panel === "all" ? questions(at) : shown ? (answer ? (shown.ask ? next : fresh(at).slice(0, 3)) : untouched ? (["take", deaf ? "see" : "deaf"] as const).filter((a) => questions(at).includes(a)) : []) : starts(at);

  const show = (what: Shown) => {
    setShown(what);
    setAnswer(null);
    setSaid("");
    setWriting(false);
    setPanel("talk");
    setChoosing(false);
    if (what.ask) setAsked((a) => [...a, what.ask!]);
    mine.current?.focus();
  };
  const ask = (a: Ask) => { if (a === "back") { setPanel("time"); mine.current?.focus(); } else if (a === "less") { setNumber(""); setPanel("number"); } else { if (a === "deaf") keep({ deaf: today() }); if (a !== "deaf" || !untouched) show({ ask: a }); } };
  /** It stays there over what they write next. A child is described at once. */
  const tell = (what: StaffSay) => { show({ ask: null, staff: what }); if (what === "child") setPanel("write"); };
  const open = (p: typeof panel) => { setPanel(p); mine.current?.focus(); };
  const reply = (a: Phrase, words = "") => {
    setAnswer(a);
    setSaid(words);
    if (words) setTheirs(words);
    setWriting(false);
    setPanel("talk");
    try { navigator.vibrate?.(30); } catch {}
  };
  const answers = shown ? (shown.ask ? answersTo(shown.ask, deaf) : !staff ? TO_WORDS : shown.words ? STAFF_TO_WORDS : STAFF_ANSWERS) : [], pen = answers.find((a) => WRITTEN.includes(a));
  // Whoever does not hear has not to say so again at each table.
  const hello: Phrase = deaf ? "deaf" : "hello";
  const t = (key: Phrase, when?: Date) => say(key, me, when);

  /** What stands there, for the one who reads it. */
  const saying = (lang: Lang) => (shown?.ask ? say(shown.ask, lang, shown.at) : shown?.staff ? TO_STAFF[shown.staff] : "");
  const picks: { key: string; text: string; tap: () => void }[] = staff
    ? shown && panel !== "all" ? [] : STAFF_SAYS.map((s) => ({ key: s, text: TO_STAFF[s], tap: () => tell(s) }))
    : list.map((a) => ({ key: a, text: panel === "talk" && shown?.ask === "less" && a === "less" ? t("another") : label(a, me), tap: () => ask(a) }));

  // The keys of the phone come up at its lower edge. So nothing is turned round while they write: they get the phone in their hand.
  const flipped = turned && !writing;
  // Whoever stands opposite knows best what they read.
  const globe = !staff && (
    <button type="button" onClick={() => setChoosing(true)} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/50 px-3 text-sm font-bold whitespace-nowrap hover:border-white" data-their-language>
      <Globe /><span className="sr-only">{say("language", them)}: </span>{LANG_NAME[them]}
    </button>
  );

  return (
    <dialog
      ref={box} aria-label={staff ? SHOW_STAFF : side === "visitor" ? "Across the table" : "Ask a customer"} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-x-hidden overflow-y-auto overscroll-contain bg-bg p-0 text-ink" data-across
    >
      <div className="flex min-h-full flex-col flat:flex-row">
        {/* ---- Theirs ---- */}
        <section
          lang={them} aria-label={LANG_NAME[them]} data-theirs={flipped ? "turned" : "upright"}
          className={cx("felt flex min-w-0 flex-1 flex-col px-4 py-3 short:py-2 transition-transform duration-300 md:px-8 md:py-6", flipped ? "rotate-180 pb-[max(0.75rem,env(safe-area-inset-top))]" : "pt-[max(0.75rem,env(safe-area-inset-top))]")}
        >
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
            {choosing ? (
              <div className="my-auto">
                <h2 className="sr-only">{say("language", them)}</h2>
                <div className="grid grid-cols-2 gap-2">
                  {LANGS.map((l) => <button key={l} type="button" lang={l} aria-pressed={l === them} onClick={() => { keep({ them: l }); setChoosing(false); }} className={cx("min-h-12 rounded-xl px-2 text-xl font-bold", l === them ? "bg-primary text-on-primary" : "border-2 border-white/60 hover:border-white")}>{LANG_NAME[l]}</button>)}
                </div>
              </div>
            ) : (
              <>
                <Card card={card} lang={them} names={names} big={!shown && panel !== "all"}>{globe}</Card>
                <div className="my-auto py-2 short:py-1" role="status" data-asked>
                  {!shown ? <p className={cx("text-xl font-bold", flow(them), !card && size(say(hello, them), them), card && !deaf && "short:hidden")} data-hello>{say(hello, them)}</p> : (
                    <>
                      {/* Over everything they read, so that nobody begins to speak louder. With large text it leaves the room to the question. */}
                      {deaf && shown.ask !== "deaf" && <p className={cx("mb-2 text-[min(1.25rem,6.5vw)] leading-tight font-bold md:text-2xl short:mb-1 short:text-base", flow(them))} data-cannot-hear>{say("deaf", them)}</p>}
                      {saying(them) && <p className={cx(size(saying(them), them, answer || shown.words ? 1 : 0), answer && "short:text-base")} data-question>{saying(them)}</p>}
                      {shown.ask === "holding" && hold?.name && <p className={cx("mt-1 text-2xl leading-tight font-bold wrap-anywhere", answer && "short:text-base")} data-hold-name>{say("myName", them)}: <span lang="en" dir="auto">{hold.name}</span></p>}
                      {shown.words && <p lang={me} dir="auto" className={cx(size(shown.words, me), "whitespace-pre-line", saying(them) && "mt-2 rounded-lg bg-black/25 px-3 py-2")} data-words>{shown.words}</p>}
                    </>
                  )}
                </div>
                {shown && pen && writing && (
                  <form data-their-words onSubmit={(e) => { e.preventDefault(); const words = said.trim(); if (words) { reply(pen, words); mine.current?.focus(); } }}>
                    <Words id="across-theirs" label={say(pen, them)} value={said} onChange={setSaid} full={say("full", them)} large />
                    <p className="mt-1 mb-2 text-sm text-on-felt">{say("privacy", them)}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => { setWriting(false); if (answer !== pen) setSaid(""); }} className="min-h-12 rounded-xl border-2 border-white/60 px-2 text-lg font-bold hover:border-white">{say("goBack", them)}</button>
                      <button type="submit" disabled={!said.trim()} className="min-h-12 rounded-xl bg-primary px-2 text-lg font-bold text-on-primary disabled:opacity-50">{say("showWords", them)}</button>
                    </div>
                  </form>
                )}
                {shown && !writing && (
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className={cx("min-w-0 flex-1 basis-32 text-sm leading-snug font-semibold text-on-felt", flow(them))}>{say(answer ? "gotIt" : "tapAnswer", them)}</p>
                      {globe}
                    </div>
                    <div className="grid gap-2 md:grid-cols-2" data-answers>
                      {answers.map((a) => (
                        <button
                          key={a} type="button" aria-pressed={answer === a} onClick={() => (a === pen ? setWriting(true) : reply(a))}
                          className={cx("min-h-12 touch-manipulation rounded-xl border-2 px-3 py-1.5 text-xl leading-tight font-bold md:min-h-16 md:text-2xl short:min-h-11 short:py-0.5 short:text-lg", answer && "short:text-base", flow(them), answer && answer !== a ? "border-white/50 text-on-felt" : "border-transparent bg-primary text-on-primary hover:bg-primary-hover")}
                        >
                          {answer === a && <span aria-hidden="true">✓ </span>}{say(a, them)}{answer === a && said && <span className="line-clamp-2" data-said-back>{said}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* ---- Mine ---- */}
        <section lang={me} aria-label={LANG_NAME[me]} className="relative border-t-4 border-line-strong bg-bg px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:px-8 md:py-5 flat:w-1/2 flat:border-t-0 flat:border-l-4" data-mine>
          <div ref={mine} tabIndex={-1} className="mx-auto max-w-3xl outline-none">
            <div className="mb-2 flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-1">
                {!staff && <Pick half={mineFirst} label={t("theyRead")} value={them} onChange={(l) => { keep({ them: l }); setChoosing(false); }} />}
                {!staff && mineFirst && <Pick half label={t("iRead")} value={me} onChange={(l) => keep({ me: l })} />}
              </div>
              <button type="button" onClick={() => setTurned((v) => !v)} aria-label={t("sideBySide")} title={t("sideBySide")} className={ROUND} data-turn><Turn /></button>
              <button type="button" onClick={onClose} aria-label={t("close")} title={t("close")} className={ROUND} data-close><Cross /></button>
            </div>

            {panel === "write" ? (
              <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) show({ ask: null, staff: shown?.staff, words: text.trim() }); }}>
                <Words id="across-words" label={shown?.staff === "child" && !shown.words ? CHILD : t("yourWords")} value={text} onChange={setText} about="across-as-is" full={t("full")} />
                <p id="across-as-is" className="mt-1 mb-2 text-sm text-muted">{!staff && `${t("asIs")} `}{t("privacy")}</p>
                <div className="grid gap-1.5">
                  <button type="submit" disabled={!text.trim()} className="min-h-11 rounded-lg bg-primary px-3 font-bold text-on-primary disabled:opacity-50">{t("showWords")}</button>
                  {side === "visitor" && <button type="button" disabled={!text.trim()} onClick={() => show({ ask: "have", words: text.trim() })} className={cx(PLAIN, "justify-center text-center disabled:opacity-50")}>+ {t("have")}</button>}
                </div>
              </form>
            ) : panel === "number" ? (
              <form onSubmit={(e) => { e.preventDefault(); if (number.trim()) show({ ask: "less", words: number.trim() }); }} data-number>
                <Words id="across-number" label={t("yourNumber")} value={number} onChange={setNumber} full={t("full")} number large />
                <p className="mt-1 mb-2 text-sm text-muted">{t("privacy")}</p>
                <button type="submit" disabled={!number.trim()} className="min-h-11 w-full rounded-lg bg-primary px-3 font-bold text-on-primary disabled:opacity-50">{t("showWords")}</button>
              </form>
            ) : panel === "time" ? (
              <>
                <h2 className="mb-2 font-bold">{t("whatTime")}</h2>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(5.25rem,100%),1fr))] gap-1.5">
                  {times(new Date()).map((d) => <li key={d.getTime()}><button type="button" onClick={() => show({ ask: "back", at: d })} className={cx(PLAIN, "justify-center px-1! text-center tabular-nums")}>{clock(d, me)}</button></li>)}
                </ul>
              </>
            ) : (
              <>
                {panel === "all" ? <h2 className="mb-1.5 font-bold">{staff ? FITS : t("pick")}</h2> : !shown ? (
                  <>
                    {card && <p className="mb-1.5 text-sm leading-snug text-muted wrap-anywhere short:hidden">{[card.name, ...facts(card, me)].join(" · ")}</p>}
                    <h2 className="mb-1.5 font-bold">{staff ? FITS : t("pick")}</h2>
                  </>
                ) : (
                  <div className="mb-2" role="status">
                    <p className={cx("leading-snug", flow(me), answer ? "text-sm text-muted short:hidden" : "text-lg font-bold")}><span className={answer ? undefined : "block text-sm font-normal text-muted"}>{t(staff || shown.ask === "holding" || shown.ask === "askedHold" ? "theyRead" : "youAsk")}: </span>{[saying(me), shown.words].filter(Boolean).join(" ")}</p>
                    {answer
                      ? <p lang={said ? them : undefined} className={cx("mt-0.5 whitespace-pre-line", size(said || t(answer), me, said ? 0 : 1))} data-answer><span lang={me} className="sr-only">{t("theySay")}: </span>{said || t(answer)}</p>
                      : <p className="mt-0.5 text-sm text-muted">{t("waiting")}</p>}
                    {shown.ask === "less" && theirs && !said && answer !== "agree" && <p className="mt-0.5 wrap-anywhere" data-their-number>{t("theySay")}: <b>{theirs}</b></p>}
                  </div>
                )}
                {picks.length > 0 && (
                  <ul className={cx("grid gap-1.5 md:grid-cols-2", panel === "all" && "max-h-[36dvh] short:max-h-[30dvh] overflow-y-auto overscroll-contain rounded-lg")} data-questions>
                    {picks.map((p, i) => <li key={p.key} className={cx(panel === "talk" && answer && i > 1 && "short:hidden")}><button type="button" onClick={p.tap} className={cx(PLAIN, flow(me))}>{p.text}</button></li>)}
                  </ul>
                )}
                {panel === "all" && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {!staff && !mineFirst && <Pick label={t("iRead")} value={me} onChange={(l) => keep({ me: l })} />}
                    <p className="min-w-0 basis-full text-xs leading-snug text-muted">{t("privacy")}</p>
                  </div>
                )}
                {over && <button type="button" onClick={onClose} className="mt-1 min-h-12 w-full rounded-lg bg-primary px-3 text-lg font-bold text-on-primary">{t("close")}</button>}
              </>
            )}
            {deaf && !staff && panel !== "write" && panel !== "number" && (
              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-sm leading-snug" data-deaf>
                <span className="min-w-0 flex-1 basis-40">{t("deafOn")}</span>
                <button type="button" onClick={() => { keep({ deaf: undefined }); mine.current?.focus(); }} className="min-h-11 font-bold underline decoration-2 underline-offset-4">{t("deafOff")}</button>
              </p>
            )}
            <div className="mt-1.5 flex gap-2">
              {panel === "talk" ? (
                <>
                  {!(staff && !shown) && <button type="button" onClick={() => open("all")} className={SMALL} data-all>{staff ? ELSE : t("others")}</button>}
                  <button type="button" onClick={() => open("write")} className={SMALL} data-write>{t("ownWords")}</button>
                </>
              ) : <button type="button" onClick={() => open("talk")} className={SMALL} data-back>{t("goBack")}</button>}
            </div>
          </div>
        </section>
      </div>
    </dialog>
  );
}

/** Two sentences, and some more. */
const ROOM = 200, NUMBER_ROOM = 12;
/** The one field, on whichever side somebody writes. `full`: said when nothing more goes in, so that no end is lost without a word. */
function Words({ id, label, value, onChange, about, full, large, number }: { /** What the visitor would pay, with the number keys. */ number?: boolean; id: string; label: string; value: string; onChange: (v: string) => void; about?: string; full: string; large?: boolean }) {
  const room = number ? NUMBER_ROOM : ROOM;
  return (
    <>
      <label htmlFor={id} className="font-bold">{label}</label>
      <textarea
        id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={room} rows={number ? 1 : 2} inputMode={number ? "decimal" : undefined} autoComplete="off" autoFocus aria-describedby={about}
        onKeyDown={number ? (e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } } : undefined}
        className={cx("mt-1 block field-sizing-content max-h-[40dvh] w-full rounded-lg border-2 border-line-strong bg-surface px-3 py-2 leading-snug text-ink", large ? "text-2xl font-bold" : "text-lg")}
      />
      <p role="status" className="font-bold" data-full>{value.length >= room ? full : ""}</p>
    </>
  );
}

/** A question in the list of whoever asks. The time is chosen after the tap. */
const label = (a: Ask, lang: Lang) => (a === "back" ? PHRASES.whatTime[lang] : say(TALK[a].listed ?? a, lang));

function Card({ card, lang, names, big, children }: { card: AcrossCard | null; lang: Lang; names: Names | null; big: boolean; children: ReactNode }) {
  if (!card) return big ? <div className="flex justify-end">{children}</div> : null;
  const own = names && nameIn(card.name, lang, names), name = <span lang={own ? lang : "en"} data-name>{own ?? card.name}</span>;
  if (!big) return (
    <div className="flex items-start gap-3" data-card>
      <div className="w-[min(3.25rem,14vw)] shrink-0 md:w-20 short:hidden"><CardFace card={card} compact /></div>
      <div className="min-w-0 flex-1">
        <p className="text-lg leading-tight font-bold wrap-anywhere md:text-2xl short:text-sm">{name}</p>
        {own && <p lang="en" className="text-sm leading-tight wrap-anywhere short:hidden">{card.name}</p>}
        <p lang="en" className="text-xs short:hidden leading-snug text-on-felt-muted wrap-anywhere">{printed(card)}</p>
      </div>
    </div>
  );
  return (
    <div data-card>
      <p className={cx("mb-2", size(own ?? card.name, own ? lang : "en"), "short:text-2xl")}>{name}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <div className="w-[min(40vw,21dvh)] short:w-[min(28vw,15dvh)] shrink-0"><CardFace card={card} /></div>
        <div className="flex min-w-0 flex-1 basis-36 flex-col items-start">
          {own && <p lang="en" className="mb-1 text-xl leading-tight font-bold wrap-anywhere">{card.name}</p>}
          <p lang="en" className="mb-2 text-sm leading-snug text-on-felt wrap-anywhere">{printed(card)}</p>
          <ul className="mb-2 flex flex-wrap gap-1.5">{facts(card, lang).map((f) => <li key={f} className="rounded-md bg-black/30 px-2 py-0.5 text-sm leading-snug font-bold">{f}</li>)}</ul>
          <div className="mt-auto">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** `half`: two of them stand side by side, and with large text one under the other. */
function Pick({ label, value, onChange, half }: { half?: boolean; label: string; value: Lang; onChange: (l: Lang) => void }) {
  return (
    <label className={cx("flex min-w-0 grow flex-wrap items-center gap-x-2 text-sm", half ? "basis-[6.25rem]" : "flex-1")}>
      <span className="text-muted">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as Lang)} className="min-h-11 min-w-0 rounded-lg border-2 border-line-strong bg-surface px-2 text-base font-bold">
        {LANGS.map((l) => <option key={l} value={l} lang={l}>{LANG_NAME[l]}</option>)}
      </select>
    </label>
  );
}

const line = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, className: "size-5" } as const;
const Globe = () => <svg {...line}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.5-6-3.5-9S9 6 12 3" /></svg>;
const Turn = () => <svg {...line}><path d="M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5" /></svg>;
const Cross = () => <svg {...line}><path d="M6 6l12 12M18 6L6 18" /></svg>;
