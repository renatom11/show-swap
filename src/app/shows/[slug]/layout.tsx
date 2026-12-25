import { CalledOff } from "@/components/CalledOff";
import { PocketKeeper } from "@/components/pocket/PocketKeeper";
import { getCurrentUser } from "@/lib/auth";
import { getShowOnly, isPocketable } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { offlineEnabled } from "@/lib/pocket/worker";

/** Every page of a show that is on, or about to be, keeps the phone's copy of that show fresh (src/lib/pocket). And each says when the show is called off. */
export default async function ShowLayout({ children, params }: LayoutProps<"/shows/[slug]">) {
  const show = getShowOnly((await params).slug);
  if (show?.called_off && showPhase(show) !== "past") return <><div className="no-print page-x py-4"><CalledOff>Holds you have there are still open: write to the vendor if you want to see a card somewhere else.</CalledOff></div>{children}</>;
  if (!show || !offlineEnabled() || !isPocketable(show)) return children;
  const user = await getCurrentUser();
  return (
    <>
      {children}
      <PocketKeeper slug={show.slug} who={user?.id ?? null} />
    </>
  );
}
