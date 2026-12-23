// "What now?" as a phone gets it: the answers and their links, without how they were weighed.
import type { WhatNow } from "@/lib/data";
import type { Level } from "@/lib/what-now";

export interface WhatNowView {
  items: { key: string; level: Level; text: string; short: string; href: string; action: string }[];
  passed: number;
}
export const whatNowView = (w: Pick<WhatNow, "suggestions" | "passed">): WhatNowView => ({
  items: w.suggestions.map(({ key, level, text, short, href, action }) => ({ key, level, text, short, href, action })),
  passed: w.passed,
});
