// "Who took them?", and then "How many did they take?": one panel that stays on the page and goes from one question to the next.
import { useState, type ComponentProps } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("../../cards/actions", () => ({}));
vi.mock("../actions", () => ({}));
vi.mock("./guess/actions", () => ({}));
const { AskPanel } = await import("./CaseManager");
type Ask = ComponentProps<typeof AskPanel>["ask"];

const base = { ids: [1], status: "sold" as const, bulk: false, effect: "", yes: "Somebody else", no: "Cancel", danger: false };
const who: Ask = { ...base, question: "Who took it?", who: [{ id: 7, name: "Judy", n: 4 }] };
const many: Ask = { ...base, question: "How many did Judy take?", many: { hold: 7, n: 4 } };
/** The same panel, asked one after the other: what it remembers from the first question is still there at the second. */
function Steps({ asks }: { asks: Ask[] }) {
  const [step, setStep] = useState(0), panel = AskPanel({ ask: asks[step], onYes: () => {}, onNo: () => {} });
  if (step < asks.length - 1) setStep(step + 1);
  return panel;
}
const chosen = (asks: Ask[]) => { const html = renderToStaticMarkup(createElement(Steps, { asks })); return [/<option value="(\d+)" selected="">/.exec(html)?.[1], html.includes("4 sold"), html.includes("Judy take")]; };

it("starts with the number that is kept for them, also after it was asked who took them", () => {
  expect(chosen([many])).toEqual(["4", true, true]);
  expect(chosen([who, many])).toEqual(["4", true, true]);
});
