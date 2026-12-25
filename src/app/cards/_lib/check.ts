// What cannot be right about a card that somebody types in. Pure.

type Typed = { grader: string; grade: string; quantity: number };
export type CardErrors = Partial<Record<"grade" | "quantity", string>>;

/** `before`: the card as it is. What a file said about it, or what was sold since, does not stop somebody who changes something else. */
export function cardErrors(c: Typed, before?: Typed | null): CardErrors {
  const out: CardErrors = {}, grade = c.grade.trim(), n = /^(?:[a-z]+\s*)?(\d+(?:[.,]\d+)?)$/i.exec(grade)?.[1], most = c.grader === "SGC" ? 100 : 10;
  if (n && (grade !== before?.grade || c.grader !== before.grader)) {
    const is = Number(n.replace(",", "."));
    // SGC graded up to 100 for years.
    if (is > most || is < 0.5) out.grade = `There is no ${[c.grader, n].filter(Boolean).join(" ")}. Grades go from 1 to ${most}`;
  }
  if (c.quantity < 1 && (!before || before.quantity >= 1)) out.quantity = before ? "Say 1 or more. Is it gone? Use “Sold it” in My cards, or delete it" : "Say 1 or more";
  return out;
}
