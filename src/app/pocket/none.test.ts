import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }));

it("the server draws the same with the stand-in as with the saved copy itself", async () => {
  const [real, none] = await Promise.all([import("./PocketApp"), import("./none")]);
  const html = renderToString(createElement(real.PocketApp));
  expect(html).toContain("Opening the copy on this phone…");
  expect(renderToString(createElement(none.PocketApp))).toBe(html);
});

it("the page comes to it through a client component, or the phone would get the stand-in too", () => {
  expect(readFileSync("src/app/pocket/page.tsx", "utf8")).not.toMatch(/from "[^"]*\/PocketApp"/);
  expect(readFileSync("src/app/pocket/Pocket.tsx", "utf8")).toMatch(/^"use client";/);
});
