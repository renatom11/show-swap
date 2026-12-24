// What the Worker has in place of ./Screen.tsx and ./names.ts (next.config.ts). The shared screen is only ever drawn on a phone, after a tap,
// so its phrases take no room among the 3 MB.
export const Screen = () => null;
export const allNames = () => ({ en: [] });
