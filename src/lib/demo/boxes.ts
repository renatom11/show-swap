// "Find it in the box": how four demo vendors with a lot of raw cards have sorted them. Four rows: where each card lies is worked out.
import { plainBox } from "@/lib/boxes/plan";
import type { Box, Rule } from "@/lib/boxes/types";
import { changeBoxes } from "@/lib/data";
import type { Demo } from "./kit";

const box = (key: string, name: string, over: Partial<Omit<Box, "rule">>, rule: Partial<Rule> = {}): Box => {
  const plain = plainBox(key);
  return { ...plain, name, ...over, rule: { ...plain.rule, ...rule } };
};
const SLABS = box("case", "Glass case", { kind: "case" }, { form: "slab" });
const BOXES: Record<string, Box[]> = {
  dollarbox: [
    box("white", "White box", { rows: 3, sort: "set", tell: true }, { game: "pokemon" }),
    box("sports", "Sports box", { rows: 2, sort: "last", tell: true }),
  ],
  reverse: [
    box("long", "Long box", { rows: 4, sort: "set", tell: true }, { game: "pokemon" }),
    box("binder", "Black binder", { kind: "binder", sort: "set" }, { game: "pokemon", part: "era:sv" }),
    SLABS,
  ],
  vintage: [box("red", "Red box", { rows: 2, sort: "set" }, { game: "pokemon" }), SLABS],
  theo: [box("binder", "Binder", { kind: "binder", sort: "set" }, { game: "pokemon" })],
};

export function boxed(d: Demo): void {
  for (const [who, boxes] of Object.entries(BOXES)) {
    d.step(() => {
      const user = d.user(who);
      // Somebody playing the vendor has said it already.
      if (!d.has("SELECT 1 FROM box_plans WHERE user_id = ?", user)) changeBoxes(user, boxes.map((b) => ({ op: "save", box: b })));
    });
  }
}
