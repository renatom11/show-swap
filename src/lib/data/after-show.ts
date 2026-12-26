// What goes when a show is over, because the screens say so: a group of friends, a list sent along with one, who helped at a table, a trade up plan, a list of cards to sell. Each of them
// also tidies up when somebody starts another, but there may be no other for months.
// And the one alert about the cards that got away, what the hall was missing (counted while its searches are there), old invitations, photos of cases, how people guessed at covered slabs, the paper lists of organizers, the names they closed, and who waited where with a number.
// And whose name or title from before the rules needs another, is told once (./old-names.ts).
import type { Clock } from "@/lib/format";
import { sweepAlong } from "./along";
import { sweepAside } from "./aside";
import { sweepBinders } from "./binders";
import { sweepCasePhotos } from "./case-photo";
import { sweepAway } from "./got-away";
import { sweepGuesses } from "./guess";
import { sweepHallGaps } from "./hall-gaps";
import { sweepHelp } from "./helping";
import { sweepInvites } from "./invites";
import { sweepLent } from "./lent-settle";
import { sweepLines } from "./line";
import { sweepOldNames } from "./old-names";
import { sweepPaper } from "./paper-list";
import { sweepRings } from "./ring-send";
import { sweepHunts } from "./hunt-share";
import { sweepSelling } from "./selling";
import { sweepStops } from "./stops";
import { sweepTradeUps } from "./trade-up";

export function sweepPastShows(at: Clock = new Date()): void {
  sweepAside(at);
  sweepBinders(at);
  sweepHunts(at);
  sweepAlong(at);
  sweepHelp(at);
  sweepTradeUps(at);
  sweepSelling(at);
  sweepAway(at);
  sweepHallGaps(at);
  sweepInvites(at);
  sweepCasePhotos(at);
  sweepGuesses(at);
  sweepLines(at);
  sweepLent(at);
  sweepPaper(at);
  sweepStops(at);
  sweepOldNames(at);
  sweepRings(at instanceof Date ? at.getTime() : Date.parse(at));
}
