import { describe, expect, it } from "vitest";
import { addUp } from "@/lib/pricing/types";
import { sumSays } from "./TradeSide";

const tcg = { cents: 8800, source: "tcgplayer" as const }, own = { cents: 23000, source: "import" as const };
describe("what stands under a sum", () => {
  it("is nothing when all of it is from outside", () => { expect(sumSays(addUp([tcg, null, tcg]))).toBe(""); expect(sumSays(addUp([]))).toBe(""); });
  it("says which part is from where", () => { expect(addUp([own, tcg]).cents).toBe(31800); expect(sumSays(addUp([own, tcg, undefined]))).toBe("$88 from TCGplayer, $230 from the owner’s own file, which nobody checked."); });
  it("never names a source outside when there is none", () => { expect(sumSays(addUp([own, own]))).toBe("From the owner’s own file, nobody checked it."); });
});
