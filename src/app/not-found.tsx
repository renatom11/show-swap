import type { Metadata } from "next";
import { Button, EmptyState } from "@/components/ui";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="page">
      <h1 className="sr-only">Page not found</h1>
      <EmptyState
        title="There’s nothing at this address"
        action={
          <>
            <Button href="/shows">Browse shows</Button>
            <Button href="/search" variant="secondary">Search for a card</Button>
          </>
        }
      >
        The link may be old, or the show, vendor or card may have been taken down.
      </EmptyState>
    </div>
  );
}
