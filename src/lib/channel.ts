// The one link a vendor may put on their case: their own channel or page on a site everybody knows. Pure.
// Only the address of a channel, and it is written anew from its name, so that nothing else can hide in it: no shop, no payment, no page that leads on.

const NAME = "[\\w.-]{2,60}", ONE = new RegExp(`^/(${NAME})/?$`), AT = new RegExp(`^/(@${NAME})/?$`);
/** Pages of the site itself that look like a name. */
const OWN = /^(?:login|signup|about|home|explore|search|share|sharer|intent|redirect|link|watch|live|browse|directory|settings|help|marketplace|groups|events|pages|reel|reels|p|i|l|a)$|\.php$/i;
interface Site { name: string; hosts: string[]; home: string; paths: RegExp[] }
const SITES: Site[] = [
  { name: "Whatnot", hosts: ["whatnot.com"], home: "https://www.whatnot.com", paths: [new RegExp(`^(?:/[a-z]{2}(?:-[a-z]{2})?)?(/user/${NAME})(?:/shop)?/?$`, "i")] },
  { name: "YouTube", hosts: ["youtube.com", "m.youtube.com"], home: "https://www.youtube.com", paths: [AT, new RegExp(`^(/(?:channel|c|user)/${NAME})/?$`)] },
  { name: "Twitch", hosts: ["twitch.tv", "m.twitch.tv"], home: "https://www.twitch.tv", paths: [ONE] },
  { name: "TikTok", hosts: ["tiktok.com"], home: "https://www.tiktok.com", paths: [new RegExp(`^/(@${NAME})(?:/live)?/?$`)] },
  { name: "Instagram", hosts: ["instagram.com"], home: "https://www.instagram.com", paths: [ONE] },
  { name: "Facebook", hosts: ["facebook.com", "m.facebook.com"], home: "https://www.facebook.com", paths: [ONE] },
  { name: "Kick", hosts: ["kick.com"], home: "https://kick.com", paths: [ONE] },
  { name: "X", hosts: ["x.com", "twitter.com"], home: "https://x.com", paths: [ONE] },
];
/** "Whatnot, YouTube or X" */
export const CHANNEL_SITES = SITES.map((s) => s.name).join(", ").replace(/, (?=[^,]*$)/, " or ");
export interface Channel { site: string; href: string }

/** What was typed or pasted, as a channel. Null for every other address. */
export function readChannel(text: string): Channel | null {
  const typed = text.trim();
  if (!typed || typed.length > 300) return null;
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`); } catch { return null; }
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, ""), site = SITES.find((s) => s.hosts.includes(host));
  if (!site) return null;
  for (const p of site.paths) {
    const at = p.exec(url.pathname)?.[1];
    if (at && !OWN.test(at)) return { site: site.name, href: `${site.home}/${at.replace(/^\//, "")}` };
  }
  return null;
}
