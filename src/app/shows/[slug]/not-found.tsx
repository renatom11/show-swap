import { Button, EmptyState } from "@/components/ui";

export default function ShowNotFound() {
  return (
    <div className="page">
      <h1 className="sr-only">Not found</h1>
      <EmptyState
        title="We can’t find that show, vendor or card"
        action={
          <>
            <Button href="/shows">Browse shows</Button>
            <Button href="/search" variant="secondary">Search for a card</Button>
          </>
        }
      >
        The link may be old or mistyped, or the vendor may have taken the card or their case down.
      </EmptyState>
    </div>
  );
}
