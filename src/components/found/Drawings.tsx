// Small drawings for "I found a box": what to look for, and where. No real card, no real logo. Everything they show is also said in words.
import type { ReactNode } from "react";
import type { Answers, Step } from "@/lib/found/box";

const LINE = { fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const Small = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 40 52" aria-hidden="true" className="h-13 w-10 shrink-0" {...LINE}>{children}</svg>;
const card = <rect x="2" y="2" width="36" height="48" rx="4" />;

/** Next to an answer. */
const ICONS: Record<string, ReactNode> = {
  sports: <>{card}<circle cx="17" cy="15" r="5" /><path d="M7 38c0-9 4-14 10-14s10 5 10 14M26 24l7-14" /><path d="M8 44h24" /></>,
  pokemon: <>{card}<path d="M11 20 9 9l8 6h6l8-6-2 11c2 8-2 13-9 13s-11-5-9-13Z" /><path d="M16 23h.1M24 23h.1M18 28h4M8 44h24" /></>,
  magic: <>{card}<path d="m8 28 8-12 6 8 4-5 6 9M8 28h24M27 11h.1M8 35h24M8 40h24M8 45h14" /></>,
  other: <>{card}<path d="m20 11 4 8 9 1-6.500 6 1.500 9-8-4.500-8 4.500 1.500-9L7 20l9-1Z" /></>,
  mix: <><rect x="2" y="10" width="26" height="36" rx="4" /><path d="M14 10V7a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4h-6" /></>,
  few: <><rect x="4" y="12" width="20" height="28" rx="3" /><path d="m24 14 9 3a3 3 0 0 1 2 4l-7 19-4-1" /></>,
  box: <><path d="M3 22h34v20H3zM3 22l4-8h26l4 8M9 14V9h5v5M18 14V7h5v7M27 14v-5h4v5" /></>,
  lots: <><path d="M3 30h34v16H3zM3 14h34v16H3zM3 14l4-7h26l4 7M15 21h10M15 37h10" /></>,
};
export const hasIcon = (key: string) => key in ICONS;
export const AnswerIcon = ({ of }: { of: string }) => (ICONS[of] ? <Small>{ICONS[of]}</Small> : null);

const RING = { ...LINE, stroke: "var(--primary)", strokeWidth: 4 };
const Tiny = ({ x, y, children }: { x: number; y: number; children: ReactNode }) => <text x={x} y={y} textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor" stroke="none">{children}</text>;
const Large = ({ children, w = 200 }: { children: ReactNode; w?: number }) => <svg viewBox={`0 0 ${w} 150`} aria-hidden="true" className="mt-4 h-auto w-full max-w-72 rounded-xl bg-sunken" {...LINE}>{children}</svg>;

const back = (x: number) => <g transform={`translate(${x} 0)`}><rect x="0" y="12" width="88" height="126" rx="6" className="fill-surface" /><path d="M12 28h40M12 44h64M12 56h64M12 68h64M12 80h64M12 92h64M12 104h30" strokeWidth="2" /><Tiny x={44} y={128}>© 1974</Tiny><ellipse cx="44" cy="124.500" rx="33" ry="10" {...RING} /></g>;
const front = (x: number) => <g transform={`translate(${x} 0)`}><rect x="0" y="12" width="88" height="126" rx="6" className="fill-surface" /><rect x="10" y="28" width="68" height="46" rx="2" /><path d="m16 70 16-22 12 14 9-9 15 17M10 21h40M12 86h64M12 97h64M12 108h40" strokeWidth="2" /><Tiny x={44} y={128}>© 1999</Tiny><ellipse cx="44" cy="124.500" rx="33" ry="10" {...RING} /></g>;

/** Above the answers: where to look. */
export function Hint({ step, a }: { step: Step; a: Answers }) {
  if (step === "year") return a.what === "pokemon" || a.what === "magic" ? <Large>{front(56)}</Large> : a.what === "sports" || a.which === "screen" ? <Large>{back(56)}</Large> : <Large>{back(8)}{front(104)}</Large>;
  if (step !== "cases") return null;
  return (
    <Large>
      <rect x="14" y="6" width="80" height="138" rx="7" className="fill-surface" /><rect x="22" y="13" width="64" height="24" rx="2" {...RING} strokeWidth="3.500" /><path d="M29 21h28M29 29h18" strokeWidth="2" />
      <text x="74" y="31" textAnchor="middle" fontSize="16" fontWeight="800" fill="currentColor" stroke="none">8</text>
      <rect x="24" y="46" width="60" height="88" rx="3" /><circle cx="54" cy="78" r="11" /><path d="M35 118c0-14 7-22 19-22s19 8 19 22" />
      <g className="text-muted" opacity=".75"><path d="M118 34v100a4 4 0 0 0 4 4h60a4 4 0 0 0 4-4V34M126 22h52v104h-52z" /><circle cx="152" cy="62" r="10" /><path d="M136 100c0-13 6-20 16-20s16 7 16 20" /></g>
      <path d="m106 20 92 116" stroke="var(--danger)" strokeWidth="4" />
    </Large>
  );
}
