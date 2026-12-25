/** SHOWSWAP_CONTACT: whom to ask when nothing else gets somebody back in, a name with a phone number or an address, as the owner wrote it. "": none was given. */
export const siteContact = (setting = process.env.SHOWSWAP_CONTACT): string => (setting ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
