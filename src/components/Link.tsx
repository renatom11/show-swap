import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * The link to use everywhere. Every page here is drawn for the person who asks, so what Next.js fetches ahead for a link in sight holds
 * no part of the page: a tap waits for the server just as long without it, and a long list would send a request for every row
 * (node_modules/next/dist/docs/app/guides/prefetching.md). GoingBar answers the tap at once.
 */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink {...props} prefetch={prefetch} />;
}
