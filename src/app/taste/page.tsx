import { redirect } from "next/navigation";
import { tasteFor } from "@/app/_lib/taste";
import { WhatYouSaid } from "@/app/shows/[slug]/warm-up/WhatYouSaid";
import { ROUTES } from "@/components/routes";
import { getCurrentUser } from "@/lib/auth";
import { warmUpShow } from "@/lib/data";

export const metadata = { title: "What ShowSwap thinks you like", robots: { index: false } };

/** It stands at the end of "Show me some cards". Only while no show has enough cards for that is it here, because what was said can be erased at any time. */
export default async function TastePage() {
  const user = await getCurrentUser(), show = warmUpShow();
  if (show) redirect(`/shows/${show.slug}/warm-up#taste`);
  const taste = await tasteFor(user?.id ?? null);
  if (!taste.length) redirect(ROUTES.shows);
  return <div className="page max-w-3xl!"><h1 className="sr-only">Cards you may like</h1><WhatYouSaid taste={taste} signedIn={user !== null} /></div>;
}
