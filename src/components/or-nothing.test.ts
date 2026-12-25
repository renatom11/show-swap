import { expect, it } from "vitest";
import { orNothing } from "./or-nothing";

it("stays without an extra that did not come, and draws one that did", async () => {
  const Extra = () => "extra";
  expect(await orNothing(async () => Extra)()).toBe(Extra);
  const none = await orNothing(() => Promise.reject(new Error("ChunkLoadError")))();
  expect((none as () => unknown)()).toBeNull();
});
