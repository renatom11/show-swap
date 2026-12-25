import { cx } from "@/components/cx";

/** Turn by turn. Numbered, so that whoever scrolls knows which one they were on. It stands in an "@container". */
export function Steps({ steps, className }: { steps: readonly string[]; className?: string }) {
  if (!steps.length) return null;
  return <ol className={cx("space-y-1.5 text-lg leading-snug font-semibold", steps.length > 1 && "list-decimal pl-[1.4em] @max-[17rem]:list-inside @max-[17rem]:pl-0", className)}>{steps.map((d, i) => <li key={i} className="wrap-anywhere">{d}</li>)}</ol>;
}
