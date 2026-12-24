// Groups for lots, looked at when somebody opens a page of the show. Server only.
import { sweepLots } from "@/lib/data";
import { sweeper } from "./sweep";

/** After the response has gone out. Safe on every page view: see sweepLots. */
export const sweepLotsLater = sweeper("looking for groups for lots", sweepLots);
