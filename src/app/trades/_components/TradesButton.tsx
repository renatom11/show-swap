import { Button } from "@/components/ui";

/** Link to /trades with how many proposals wait for an answer. For the inbox and reservations headers. */
export function TradesButton({ waiting }: { waiting: number }) {
  return (
    <Button href="/trades" variant="secondary" size="sm">
      Trades
      {waiting > 0 && <span className="type-number min-w-6 rounded-full bg-danger px-1.5 text-center text-sm leading-6 text-on-danger">{waiting}<span className="sr-only"> waiting for your answer</span></span>}
    </Button>
  );
}
