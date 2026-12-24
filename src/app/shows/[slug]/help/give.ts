import { onScreen, type HandoverScreen } from "@/app/my-shows/[slug]/handover/_desk";
import { helpGive } from "@/lib/data";

/** What a helper's screen shows to hand a card over, and asks for again every few seconds. */
export const giveScreen = (userId: number, showId: number, showCardId: number, origin: string | null): HandoverScreen => onScreen(helpGive(userId, showId, showCardId), origin);
