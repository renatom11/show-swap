import type { ReactNode } from "react";
import { ChipRow } from "@/app/shows/_components/Chips";
import { Notice } from "@/components/ui";
import { isLocalHost } from "@/lib/origin";
import { PrintButton } from "./PrintButton";
import { QrCode } from "./QrCode";

export const PAPERS = {
  letter: { label: "Letter", width: 8.5, height: 11, unit: "in" },
  a4: { label: "A4", width: 210, height: 297, unit: "mm" },
} as const;
export type Paper = keyof typeof PAPERS;
export type SignStyle = "full" | "tent";

export interface SignOptions { paper: Paper; style: SignStyle }
export function signOptions(paper: string, style: string): SignOptions {
  return { paper: paper === "a4" ? "a4" : "letter", style: style === "tent" ? "tent" : "full" };
}

export interface SignContent {
  /** Small line on the green rail. */
  rail: string;
  /** Vendor name, or the poster's question. */
  title: string;
  /** "B14". Left out on the entrance poster and for a vendor without a booth number. */
  booth?: string;
  /** Next to the QR code: what scanning it does. */
  invite: string;
  url: string;
}

/** Text gets smaller as it gets longer. Sizes are percent of the sheet's width (cqw), so the preview is the print. */
function sizeFor(text: string, steps: readonly [maxLength: number, size: number][]): string {
  const [, size] = steps.find(([max]) => text.length <= max) ?? steps[steps.length - 1];
  return `${size}cqw`;
}

/** The show's name, whole: on two lines and smaller before it is cut. `slip`: on half the width. */
export function Rail({ text, slip }: { text: string; slip?: boolean }) {
  return (
    <p
      className={`type-title shrink-0 bg-[#12503b] text-center leading-tight text-balance wrap-anywhere text-white [print-color-adjust:exact] [-webkit-print-color-adjust:exact] ${slip ? "px-[1.6cqw] py-[1cqw]" : "px-[7cqw] py-[1.8cqw]"}`}
      style={{ fontSize: sizeFor(text, slip ? [[30, 2.6], [64, 2.2], [400, 1.7]] : [[46, 3.2], [96, 2.8], [400, 2.3]]) }}
    >
      {text}
    </p>
  );
}
function Foot({ url }: { url: string }) {
  return (
    <p className="shrink-0 px-[7cqw] pb-[4cqw] text-center text-[2cqw] leading-tight wrap-anywhere">
      <b>ShowSwap</b> · {url.replace(/^https?:\/\//, "")}
    </p>
  );
}

/** Also on the home page, as what an organizer gets. */
export function FullFace({ rail, title, booth, invite, url }: SignContent) {
  return (
    <div className="flex h-full flex-col">
      <Rail text={rail} />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-evenly px-[7cqw] py-[2cqw] text-center">
        {booth && (
          <p className="max-w-full">
            <span className="block text-[4.5cqw] leading-none font-bold">Booth</span>
            <span className="type-number block leading-[0.95] wrap-anywhere" style={{ fontSize: sizeFor(booth, [[4, 32], [6, 22], [10, 14], [20, 9]]) }}>{booth}</span>
          </p>
        )}
        <h2 className="type-display line-clamp-4 max-w-full wrap-anywhere" style={{ fontSize: booth ? sizeFor(title, [[16, 9], [28, 7.5], [60, 5.5], [400, 4]]) : "11cqw" }}>{title}</h2>
        <QrCode value={url} label="QR code" className="w-[46cqw] shrink-0" />
        <p className="max-w-[78cqw] text-[4.2cqw] leading-tight font-bold text-balance">{invite}</p>
      </div>
      <Foot url={url} />
    </div>
  );
}

function HalfFace({ rail, title, booth, invite, url }: SignContent) {
  return (
    <div className="flex h-full flex-col">
      <Rail text={rail} />
      <div className="flex min-h-0 flex-1 items-center gap-[3cqw] pr-[4cqw] pl-[6cqw]">
        <div className="min-w-0 flex-1">
          {booth && (
            <p>
              <span className="block text-[3.2cqw] leading-none font-bold">Booth</span>
              <span className="type-number block leading-[0.95] wrap-anywhere" style={{ fontSize: sizeFor(booth, [[4, 19], [6, 14], [10, 9], [20, 6]]) }}>{booth}</span>
            </p>
          )}
          <h2 className="type-display mt-[1.5cqw] line-clamp-3 wrap-anywhere" style={{ fontSize: booth ? sizeFor(title, [[16, 5.6], [28, 4.8], [60, 3.8], [400, 3]]) : "7cqw" }}>{title}</h2>
          <p className="mt-[2cqw] text-[2.9cqw] leading-tight font-bold">{invite}</p>
        </div>
        <QrCode value={url} label="QR code" className="w-[37cqw] shrink-0" />
      </div>
      <Foot url={url} />
    </div>
  );
}

/** Exactly one sheet (`.sheet` inside main), with nothing around it. Only while the page that has it is shown: others print as usual. */
export function sheetCss(of: Paper): string {
  const paper = PAPERS[of], size = (n: number) => `${n}${paper.unit}`;
  return `
    @page { size: ${size(paper.width)} ${size(paper.height)}; margin: 0; }
    @media print {
      :root { color-scheme: light; }
      body { display: block !important; min-height: 0 !important; padding: 0 !important; background: #fff !important; }
      body > :not(main), main .no-print { display: none !important; }
      main .page { padding: 0 !important; max-width: none !important; }
      main .sheet { width: ${size(paper.width)} !important; height: calc(${size(paper.height)} - 1px) !important; max-width: none !important; margin: 0 !important; border: 0 !important; box-shadow: none !important; aspect-ratio: auto !important; }
    }`;
}

export interface SignPageProps {
  options: SignOptions;
  /** This page's path, for the paper and style links. */
  here: string;
  /** Null when the site's address could not be worked out: a sign without a working code is not offered. */
  content: SignContent | null;
  /** Shown above the preview, not printed. */
  children?: ReactNode;
}

/** Options and a preview on screen; exactly one sheet, with nothing around it, on paper. */
export function SignPage({ options, here, content, children }: SignPageProps) {
  const paper = PAPERS[options.paper];
  const href = (o: Partial<SignOptions>) => {
    const next = { ...options, ...o };
    const qs = new URLSearchParams();
    if (next.paper !== "letter") qs.set("paper", next.paper);
    if (next.style !== "full") qs.set("style", next.style);
    return qs.size ? `${here}${here.includes("?") ? "&" : "?"}${qs}` : here;
  };
  if (!content) {
    return <Notice tone="error">This page can’t tell what address the site is on, so the QR code would not work. Open it from the site’s normal address and try again.</Notice>;
  }
  const local = isLocalHost(new URL(content.url).host);
  return (
    <>
      <style>{sheetCss(options.paper)}</style>
      <div className="no-print mb-6 space-y-4">
        {children}
        {local && <Notice>This code points to an address that only works on this computer. Print it from the site’s public address.</Notice>}
        <ChipRow
          label="Sign" current={options.style}
          chips={[{ key: "full", label: "Full page", href: href({ style: "full" }) }, { key: "tent", label: "Tent card, half size", href: href({ style: "tent" }) }]}
        />
        <ChipRow
          label="Paper" current={options.paper}
          chips={(Object.keys(PAPERS) as Paper[]).map((p) => ({ key: p, label: PAPERS[p].label, href: href({ paper: p }) }))}
        />
        <PrintButton />
        <p className="text-sm text-muted">
          {options.style === "tent" && "Fold the sheet in half between the two green bars so it stands up. The top half is upside down here so both sides read the right way once it is folded. "}
          In the print window, keep the scale at 100%. Scan the code with your phone before you put the sign out.
        </p>
      </div>
      <div
        className="sheet mx-auto w-full max-w-xl overflow-hidden border border-line-strong bg-white text-black shadow-case [container-type:inline-size]"
        style={{ aspectRatio: `${paper.width} / ${paper.height}` }}
      >
        {options.style === "tent" ? (
          <div className="relative flex h-full flex-col">
            {/* The same face again for the back: read once is enough. */}
            <div className="h-1/2 rotate-180" aria-hidden="true"><HalfFace {...content} /></div>
            <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-[#888]" />
            <div className="h-1/2"><HalfFace {...content} /></div>
          </div>
        ) : (
          <FullFace {...content} />
        )}
      </div>
    </>
  );
}
