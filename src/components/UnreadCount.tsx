export function UnreadCount({ n, of }: { n: number; of?: string }) {
  return (
    <span className="type-number block min-w-[min(1.25rem,24px)] rounded-full bg-danger px-[min(0.375rem,7px)] text-center text-[min(0.75rem,15px)] leading-[min(1.25rem,24px)] text-on-danger">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> {of}</span>
    </span>
  );
}
