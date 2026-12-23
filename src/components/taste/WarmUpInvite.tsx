import { cx } from "@/components/cx";
import { Button } from "@/components/ui";

export interface WarmUpInviteProps {
  slug: string;
  /** Already played: point to what it found instead. */
  played: boolean;
  /** Named where the page is not about this show. */
  showName?: string;
  /** What this page would show then. */
  children: string;
  className?: string;
}

/** For somebody ShowSwap knows nothing about yet, wherever that leaves a page empty. */
export function WarmUpInvite({ slug, played, showName, children, className }: WarmUpInviteProps) {
  return (
    <section aria-labelledby="warm-up-invite" className={cx("felt overflow-hidden rounded-xl p-5 md:p-6", className)}>
      <div className="flex items-center gap-5">
        <div className="min-w-0 flex-1">
          <h2 id="warm-up-invite" className="type-title text-2xl">{played ? "We know what you like" : "Would you cross the hall for this?"}</h2>
          <p className="mt-2 max-w-xl text-on-felt">
            {played ? "What you said yes to already found booths for you." : "Say yes or no to a dozen cards. It takes a minute, and there is nothing to type."} {children}
          </p>
        </div>
        <span aria-hidden="true" className="relative mr-2 hidden h-28 w-24 shrink-0 min-[24rem]:block">
          <span className="absolute inset-y-1 left-0 aspect-[5/7] -rotate-12 rounded-md border-4 border-[#f5f5ef] bg-[#7a2f3d]" />
          <span className="absolute inset-y-1 left-4 aspect-[5/7] rotate-6 rounded-md border-4 border-[#f2cf45] bg-[#1d5fb0] shadow-lg" />
        </span>
      </div>
      <Button href={`/shows/${slug}/warm-up`} size="lg" className="mt-4 w-full sm:w-auto">
        {played ? "See your booths" : showName ? `Show me cards from ${showName}` : "Show me some cards"}
      </Button>
    </section>
  );
}
