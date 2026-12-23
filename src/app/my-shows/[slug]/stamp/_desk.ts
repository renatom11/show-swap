import { stampCode, type StampCode } from "@/lib/data";

/** What the vendor's screen shows, and asks for again every few seconds. */
export interface DeskState extends StampCode {
  /** What the QR code holds. "" when the site's own address is not known: then only the typed code is shown. */
  url: string;
}
export function deskState(userId: number, showCardId: number, origin: string | null): DeskState {
  const s = stampCode(userId, showCardId);
  return { ...s, url: origin ? `${origin}/stamp/${showCardId}/${s.code}` : "" };
}
