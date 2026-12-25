// The other ways into an account: what is typed, and how long things last. Pure, for the pages and the server (src/lib/data/ways-in.ts).

/** Nothing that reads like something else, as on the stamps and the handover codes. */
export const ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";
export const PHONE_CODE_LENGTH = 8, SPARE_KEY_LENGTH = 16;
/** A code is shown this long. Then somebody has to want a new one. */
export const PHONE_CODE_MS = 2 * 60_000;
/** Letters and digits of whatever was typed: spaces, dashes and small letters are all fine. */
export const plainCode = (typed: unknown) => String(typed ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 60);
/** "K7Q4 XM9P" */
export const inFours = (code: string) => code.match(/.{1,4}/g)?.join(" ") ?? "";

/** What stands behind the # of /in, which no server ever gets to see: a code from another phone, or a link from the people who run the site. */
export function readFragment(hash: string): { phone: string } | { link: string } | null {
  const said = hash.replace(/^#/, "");
  if (/^[A-Za-z0-9_-]{24}$/.test(said)) return { link: said };
  const code = plainCode(said);
  return code.length === PHONE_CODE_LENGTH ? { phone: code } : null;
}
