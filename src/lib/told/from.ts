// A card of a case, as a number is written down for it. For the pages on the server and for the copy of the show on the phone.
import { keyOf, type CopyFace } from "@/lib/best/round";
import { cardGradeLine, cardSetLine } from "@/components/format";
import type { CardLocation, Intent, ShowCardStatus } from "@/lib/types";
import { keyFor, type Asked, type Copy } from "@/lib/told/told";

type Seen = Omit<CopyFace, "image_url"> & { show_card_id: number };
type At = { show_vendor_id: number; vendor_name: string; booth: string };
const keyed = (c: Seen) => keyFor(keyOf(c), c.show_card_id, c.name);
export const NO_SHAPE = "Condition not said";
const labelOf = (c: Seen) => cardGradeLine(c) || NO_SHAPE;

export const askedOf = (c: Seen, at: At, lot = 0): Asked => ({
  id: c.show_card_id, key: keyed(c), name: c.name, line: cardSetLine(c), label: labelOf(c), v: at.show_vendor_id, vendor: at.vendor_name, booth: at.booth, ...(lot > 1 && { lot }),
});
export const copyOf = (c: Seen & At & { status: ShowCardStatus; location: CardLocation; intent: Intent }, yours = false): Copy => ({
  id: c.show_card_id, key: keyed(c), name: c.name, label: labelOf(c), v: c.show_vendor_id, vendor: c.vendor_name, booth: c.booth, status: c.status, location: c.location, intent: c.intent, ...(yours && { yours }),
});
