// "How many?" is asked where there is more than one to ask for, and nowhere else: what the forms show, on both sides.
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("./reservations/actions", () => ({ openReservationThread: () => {}, updateReservation: () => {} }));
vi.mock("./shows/[slug]/cards/[showCardId]/actions", () => ({ reserveCard: () => {} }));
const { ReservationActions } = await import("./reservations/_components/ReservationActions");
const { ReserveForm } = await import("./shows/[slug]/cards/[showCardId]/_components/ReserveForm");
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));
const answer = (p: Partial<ComponentProps<typeof ReservationActions>>) => renderToStaticMarkup(createElement(ReservationActions, { reservationId: 1, ops: [], ...p }));

describe("asking", () => {
  const form = (many?: number) => renderToStaticMarkup(createElement(ReserveForm, { showCardId: 1, submitLabel: "Ask", many }));
  it("a slab, or a card nobody needs twice: the form as it was", () => { expect(form()).not.toMatch(/How many|copies/); expect(buttons(form())).toEqual(["Ask"]); });
  it("several: starts with the number from the want list, and ends at 20", () => {
    expect(form(4)).toContain("How many?");
    expect(form(4)).toMatch(/<option value="4" selected="">/);
    expect([...form(4).matchAll(/<option/g)]).toHaveLength(20);
  });
});
describe("answering", () => {
  const ops = [{ op: "confirm" as const, label: "Hold it for them" }, { op: "decline" as const, label: "Decline" }];
  it("one: the same two buttons as before", () => { const html = answer({ ops }); expect(buttons(html)).toEqual(["Hold it for them", "Decline"]); expect(html).not.toContain("copies"); });
  it("several: Fewer stands beside it, and the offer goes along", () => {
    const html = answer({ ops: [{ ...ops[0], label: "Hold 4 for them" }, ops[1]], offer: { copies: 4, less: false } });
    expect(buttons(html)).toEqual(["Hold 4 for them", "Decline", "Fewer"]);
    expect(html).toContain('name="copies" value="4"');
  });
  it("Sold on one is one tap; on several it asks first", () => {
    const sold = [{ op: "sold" as const, label: "Sold" }];
    expect(answer({ ops: sold })).toMatch(/type="submit"[^>]*|value="sold"/);
    expect(answer({ ops: sold })).toContain('value="sold"');
    expect(answer({ ops: sold, kept: 4 })).not.toContain('value="sold"');
  });
});
