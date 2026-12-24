// The last call's one alert, looked at when somebody opens a page of the show. Server only.
import { sweepLastCall } from "@/lib/data";
import { sweeper } from "./sweep";

/** After the response has gone out. Safe on every page view: see sweepLastCall. */
export const sweepLastCallLater = sweeper("last call alerts", sweepLastCall);
