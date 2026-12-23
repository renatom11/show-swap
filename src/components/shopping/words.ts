import type { DemandWay } from "@/lib/data";

const WAY: Record<DemandWay, string> = {
  bring: "They asked a vendor to bring one",
  want: "It’s on their want lists",
  set: "It’s missing from sets they are building",
  ask: "They searched the show for it",
};
/** Why people are after a card, without a number: "It’s on their want lists, and it’s missing from sets they are building." */
export function whyText(ways: readonly DemandWay[]): string {
  const said = ways.map((w, i) => (i ? WAY[w].charAt(0).toLowerCase() + WAY[w].slice(1) : WAY[w]));
  if (!said.length) return "Counted across want lists, sets, searches and requests.";
  return `${said.length < 2 ? said[0] : `${said.slice(0, -1).join(", ")}, and ${said[said.length - 1]}`}.`;
}
