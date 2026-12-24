// What the strip of the demo's story says, worked out from the text that is on the page. Pure.

export interface Step {
  /** On the button that leads here. */
  title: string;
  /** A page of the site, with or without a query. */
  href: string;
  /** [pattern, sentence], the most telling one first (src/lib/demo/story.ts). */
  say: readonly (readonly [pattern: string, sentence: string])[];
}

export const CHANGED = "This page looks different right now, because other guests use the same demo.";

export function sayOn(step: Step, page: string): string {
  for (const [pattern, sentence] of step.say) {
    const found = new RegExp(pattern).exec(page);
    if (found) return sentence.replace(/\{(\d)\}/g, (_, n: string) => found[Number(n)].trim());
  }
  return CHANGED;
}

/** Which page of the story this is, or -1. A query that the step has must be there too: the search for a Lugia is a step, the show's page is not. */
export function stepAt(steps: readonly Step[], path: string, query: URLSearchParams): number {
  return steps.findIndex(({ href }) => {
    const [at, q = ""] = href.split("?");
    return at === path && [...new URLSearchParams(q)].every(([k, v]) => query.get(k) === v);
  });
}
