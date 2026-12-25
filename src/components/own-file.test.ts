import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SideTotal, TradeCardRow } from "@/app/trades/_components/TradeSide";
import { importCsv } from "@/lib/importers";

const card = { name: "Mew", category: "", set_name: "", card_number: "", year: null, variant: "", condition: "", grader: "", grade: "", image_url: "" };
const row = (from: string | undefined, mine?: boolean) => renderToStaticMarkup(createElement(TradeCardRow, { card, mine, value: { cents: 500, source: "import", from } }));
it("next to a card of one's own the number is from your file, next to another from its owner's, and in no trade from “the vendor's”", () => {
  expect(row("collectr 2026-12-20", true)).toContain("</b>, from your file");
  expect(row(undefined, true)).toContain("your own file");
  expect(row("collectr 2026-12-20")).toContain("</b>, from the owner’s file");
  expect(renderToStaticMarkup(createElement(SideTotal, { mine: true, values: [{ cents: 500, source: "import" }, { cents: 100, source: "tcgplayer" }] }))).toContain("$5 from your own file");
});
it("a market value in a plain spreadsheet is named as not used, and one in an app's own file is used", () => {
  expect(importCsv("Name,Set,Market Value,Shelf color\nMew,Fossil,120,red\nAbra,Base,85,blue").unused).toEqual(["Market Value", "Shelf color"]);
  expect(importCsv("Name,Set,Market Value\nMew,Fossil,").unused).toBeUndefined();
});
