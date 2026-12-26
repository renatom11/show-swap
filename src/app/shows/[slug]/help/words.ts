import { showPhase } from "@/lib/format";
import { BOTHERED } from "@/lib/search/place";

/** One name for the way to ./page, wherever it stands. */
export const LOST = "Lost something, or a problem?";

/** What else is on it while people are in the hall: nobody looks for that behind something lost. */
export const LOST_ALSO = "Leaving the hall, help without hearing or voice";
/** Straight to "Somebody bothers you?" on that page. Null once the show is over: nobody is in the hall any more. */
export const hallHelp = (show: Parameters<typeof showPhase>[0] & { slug: string } | null): string | null => (show && showPhase(show) !== "past" ? `/shows/${show.slug}/help#${BOTHERED}` : null);
