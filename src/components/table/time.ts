/** "2:34 PM" where the show is. */
export const endsAt = (iso: string, timeZone: string): string =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
