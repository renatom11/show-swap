import { handoverDesk, type HandoverDesk } from "@/lib/data";

/** What the vendor's screen shows, and asks for again every few seconds. */
export type HandoverScreen = HandoverDesk & {
  /** What the QR code holds. "" when the site's own address is not known: then only the typed code is shown. */
  url: string;
  /** Where to type it: "showswap.example/handover". */
  typeAt: string;
};
export function handoverScreen(userId: number, showCardId: number, origin: string | null): HandoverScreen {
  return onScreen(handoverDesk(userId, showCardId), origin);
}
export function onScreen(s: HandoverDesk, origin: string | null): HandoverScreen {
  return {
    ...s,
    url: origin && s.state === "code" ? `${origin}/handover/${s.code}` : "",
    typeAt: origin ? `${origin.replace(/^https?:\/\//, "")}/handover` : "ShowSwap, under Add a card",
  };
}
