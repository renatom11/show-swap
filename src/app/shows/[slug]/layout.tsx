import { PocketKeeper } from "@/components/pocket/PocketKeeper";
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug, isPocketable } from "@/lib/data";
import { offlineEnabled } from "@/lib/pocket/worker";

/** Every page of a show that is on, or about to be, keeps the phone's copy of that show fresh (src/lib/pocket). */
export default async function ShowLayout({ children, params }: LayoutProps<"/shows/[slug]">) {
  const show = offlineEnabled() ? getShowBySlug((await params).slug) : null;
  if (!show || !isPocketable(show)) return children;
  const user = await getCurrentUser();
  return (
    <>
      {children}
      <PocketKeeper slug={show.slug} who={user?.id ?? null} />
    </>
  );
}
