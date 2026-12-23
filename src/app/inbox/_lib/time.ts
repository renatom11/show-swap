const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "just now", "5 min ago", "3 hr ago", "2 days ago", "Dec 3". Relative, so the server needs no time zone. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const then = new Date(iso);
  const min = Math.floor((now - then.getTime()) / 60_000);
  if (Number.isNaN(min)) return "";
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? "1 day ago" : `${days} days ago`;
  return `${MONTHS[then.getUTCMonth()]} ${then.getUTCDate()}`;
}
