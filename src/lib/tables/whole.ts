// What only a browser asks for, after a tap or a paste: the reading of a whole line (./card.ts) and of a pasted list. In the Worker ./none.ts
// stands here (next.config.ts), so that the lists of sets are not in it a second time for pages that never read a line there.
export { aboutLines, plainList } from "@/lib/importers/plain-list";
export { boxesOf, ownList, withFixes } from "@/lib/importers/own-list";
export { readWhole } from "./card";
