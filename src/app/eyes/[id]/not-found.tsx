import { Button, EmptyState } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="page max-w-2xl!">
      <EmptyState title="Nothing to see here" action={<Button href="/eyes">Your second looks</Button>}>
        Only the people who take part can open this page. If you had offered to look, somebody else has taken it over in the meantime. Thank you for offering.
      </EmptyState>
    </div>
  );
}
