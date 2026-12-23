import { photoElsewhere } from "@/lib/photo-hosts";

/** For a card whose photo is on a site we do not load from: opening it is the visitor's choice. Nothing for any other card. */
export function PhotoLink({ url, className }: { url: string; className?: string }) {
  const at = photoElsewhere(url);
  if (!at) return null;
  return (
    <p className={className}>
      <a href={at.href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4 wrap-anywhere">
        See the photo on {at.host}
      </a>
    </p>
  );
}
