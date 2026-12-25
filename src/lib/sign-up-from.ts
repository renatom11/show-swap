import { ROUTES } from "@/components/routes";

/**
 * Where "Sign up" in the header goes, from this page: to the form, which brings people back here the way every "Create an account" does.
 * What may follow is decided by safeNext() (src/lib/auth.ts), on the sign-up page and once more when the form is sent.
 * On the sign-in and sign-up pages themselves it hands on where those were going. "Can't get in?" and the front page have nothing to go back to.
 */
export function signUpFrom(path: string, query: string): string {
  const next = path === ROUTES.signIn || path === ROUTES.signUp ? new URLSearchParams(query).get("next") ?? ""
    : path === ROUTES.home || path === ROUTES.getIn || path.startsWith(`${ROUTES.getIn}/`) ? "" : `${path}${query && `?${query}`}`;
  return next ? `${ROUTES.signUp}?next=${encodeURIComponent(next)}` : ROUTES.signUp;
}
