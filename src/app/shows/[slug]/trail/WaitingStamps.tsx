import { plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { Button } from "@/components/ui";
import { waitingClaims } from "./claims";
import { KeepStamps } from "./KeepStamps";

/** What this browser is holding for somebody who scanned before signing in. Nothing, most of the time. */
export async function WaitingStamps({ signedIn, here }: { signedIn: boolean; here: string }) {
  const n = (await waitingClaims()).length;
  if (!n) return null;
  if (signedIn) return <KeepStamps />;
  const next = `?next=${encodeURIComponent(here)}`;
  return (
    <section className="on-surface mb-6 rounded-xl border-2 border-ink bg-surface p-4 shadow-case md:p-5">
      <h2 className="type-title text-xl">{n === 1 ? "Your stamp is waiting" : `${plural(n, "stamp")} are waiting for you`}</h2>
      <p className="mt-1 text-muted">You were there, and this phone will remember it for a day. Sign in to put {n === 1 ? "it" : "them"} on your stamp card.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button href={ROUTES.signIn + next}>Sign in and keep {n === 1 ? "it" : "them"}</Button>
        <Button href={ROUTES.signUp + next} variant="secondary">Create an account</Button>
      </div>
    </section>
  );
}
