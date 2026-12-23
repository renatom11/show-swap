/** Shell links live here so a renamed route is one edit. */
export const ROUTES = {
  home: "/",
  shows: "/shows",
  newShow: "/shows/new",
  search: "/search",
  myCards: "/cards",
  myShows: "/my-shows",
  inbox: "/inbox",
  reservations: "/reservations",
  holdRequests: "/reservations?tab=requests",
  trades: "/trades",
  account: "/account",
  wants: "/wants",
  alerts: "/alerts",
  signIn: "/signin",
  signUp: "/signup",
} as const;
