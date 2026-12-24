/** "just now", "1 minute ago", "3 hours ago", "2 days ago". */
export function agoText(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  const [n, unit] = min < 60 ? [min, "minute"] : min < 48 * 60 ? [Math.floor(min / 60) || 1, "hour"] : [Math.floor(min / 1440), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}
