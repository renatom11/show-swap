// Files as they really arrive: opened in Excel and saved again, written by hand, or the wrong file altogether. Made here, so no real
// person's collection is in the repository. nasty.test.ts reads every one of them through the same code as the import page.
import { crc32, deflateRawSync } from "node:zlib";

const utf8 = (s: string) => new TextEncoder().encode(s);
const utf16 = (s: string, big = false) => {
  const out = new Uint8Array(2 + s.length * 2), view = new DataView(out.buffer);
  view.setUint16(0, 0xfeff, !big);
  for (let i = 0; i < s.length; i++) view.setUint16(2 + i * 2, s.charCodeAt(i), !big);
  return out;
};
/** One byte per character, as old Excel saves "CSV". */
const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

/** A zip with a directory at its end, as Excel and Google Sheets write it. */
export function zip(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [], dir: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), packed = deflateRawSync(raw), n = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 6); head.writeUInt16LE(8, 8); head.writeUInt16LE(n.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(crc32(raw), 16); entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(head, n, packed);
    dir.push(entry, n);
    at += 30 + n.length + packed.length;
  }
  const end = Buffer.alloc(22), size = dir.reduce((s, b) => s + b.length, 0);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(dir.length / 2, 8); end.writeUInt16LE(dir.length / 2, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...dir, end]));
}

type Cell = string | number | { date: number };
const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
/** An Excel workbook: texts in the shared table, numbers as numbers, and dates as Excel keeps them (a day count with a date style). */
export function xlsx(sheets: Record<string, Cell[][]>): Uint8Array {
  const shared: string[] = [];
  const col = (i: number) => String.fromCharCode(65 + i);
  const files: Record<string, string> = {};
  Object.values(sheets).forEach((rows, s) => {
    files[`xl/worksheets/sheet${s + 1}.xml`] = `<?xml version="1.0"?><worksheet><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => {
      const ref = `${col(x)}${y + 1}`;
      if (c === "") return "";
      if (typeof c === "number") return `<c r="${ref}"><v>${c}</v></c>`;
      if (typeof c === "object") return `<c r="${ref}" s="1"><v>${c.date}</v></c>`;
      return `<c r="${ref}" t="s"><v>${shared.push(c) - 1}</v></c>`;
    }).join("")}</row>`).join("")}</sheetData></worksheet>`;
  });
  files["xl/sharedStrings.xml"] = `<sst>${shared.map((t) => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join("")}</sst>`;
  files["xl/styles.xml"] = `<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="17"/></cellXfs></styleSheet>`;
  files["xl/workbook.xml"] = `<workbook><sheets>${Object.keys(sheets).map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
  files["xl/_rels/workbook.xml.rels"] = `<Relationships>${Object.keys(sheets).map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`;
  return zip(files);
}

const NAMES = ["Charizard", "Blastoise", "Venusaur", "Alakazam", "Chansey", "Gyarados", "Machamp", "Mewtwo", "Ninetales", "Zapdos"];
const many = (n: number, line: (i: number, name: string) => string) => Array.from({ length: n }, (_, i) => line(i, NAMES[i % NAMES.length])).join("\n");
const HEAD = "Name,Set,Card Number,Grade,Cert Number,Quantity";
const THREE = `${HEAD}\nCharizard,Base Set,4/102,PSA 9,12345678,1\nPokémon Pikachu,Jungle,60/64,,,2\nリザードン,Base Set,6/102,PSA 10,23456789,1\n`;

/** Excel's work on a list of Base Set and Jungle cards: what can be a day of the year is one now. */
const DATES = `Name,Set,Card Number,Grade
Alakazam,Base Set,Jan-02,
Charizard,Base Set,4-Feb,PSA 9
Clefable,Jungle,Jan-64,
Electrode,Jungle,Feb-64,
Pikachu,Base Set,58/102,
Raichu,Base Set,14/102,
Snorlax,Jungle,27/64,
Mew,Promo,9-Aug,
`;

/** Name -> the file. The name's ending is what a browser would see. */
export const NASTY: Record<string, () => Uint8Array> = {
  "plain.csv": () => utf8(THREE),
  "bom.csv": () => utf8(`\uFEFF${THREE}`),
  "utf16-excel.txt": () => utf16(THREE.replaceAll(",", "\t")),
  "utf16-big.csv": () => utf16(THREE, true),
  "old-excel.csv": () => bytes(THREE.split("\n").slice(0, 3).join("\n")),
  "old-mac-excel.csv": () => bytes(THREE.split("\n").slice(0, 3).join("\n").replaceAll("é", "\x8e")),
  "semicolons.csv": () => utf8("Name;Set;Card Number;Market Value\nCharizard;Base Set;4/102;1.234,50\nMew;Fossil, first print;8;12,5\n"),
  "sep-line.csv": () => utf8("sep=,\r\nFolder Name,Quantity,Trade Quantity,Card Name,Set Code,Set Name,Card Number,Condition,Printing,Language,Price Bought,Date Bought,LOW,MID,MARKET\r\nShow,3,1,Hitmonchan,BS,Base Set,7,NearMint,Holofoil,English,0.10,2026-04-06,0.01,0.15,0.21\r\nShow,1,0,Clefable,S2,Rebellion Crash,040 / 096,NearMint,Normal,Japanese,2.00,2026-04-06,1.49,1.49,2.00\r\n"),
  "line-breaks.csv": () => utf8('Name,Set,Notes,Quantity\n"Charizard\n(holo)",Base Set,"Clean\r\n\r\ncorners, ""sharp""",1\nMew,Fossil,,1\n'),
  "dates.csv": () => utf8(DATES),
  "certs-rounded.csv": () => utf8(`${HEAD}\n${many(40, (i, n) => `${n},Set ${i},${i + 1},PSA 9,${i % 2 ? "1.23E+08" : "1,23E+08".replace(",", ".")},1`)}\nMew,Fossil,8,PSA 8,"8,77E+07",1\n`),
  "zeros-lost.csv": () => utf8("Name,Set,Card Number,Grader,Grade,Cert Number\nMew,Fossil,8,BGS,9.5,9876543\nMew,Fossil,8,PSA,9,12345678\n"),
  "title-and-totals.csv": () => utf8(`Smith Cards,,,,,\nShow inventory as of 12/20/2026,,,,,\n,,,,,\n${HEAD}\nCharizard,Base Set,4/102,PSA 9,12345678,1\nMew,Fossil,8/62,,,3\n,,,,,\nTotal,,,,,4\nGrand Total: 2 cards,,,,,\n`),
  "sheets-pasted.csv": () => utf8("Name,Set,Card Number,Quantity\nCharizard,Base Set,4/102,1\n\nName,Set,Card Number,Quantity\nMew,Fossil,8/62,2\n\nPlayer,Grader,Grade,Card Number\nKen Griffey Jr.,PSA,9,1\n"),
  "empty-columns.csv": () => utf8(",Name,,Set,,,Quantity,,\n,Charizard,,Base Set,,,1,,\n,Mew,,Fossil,,,2,,\n"),
  "one-column.csv": () => utf8("1999 Pokemon Base Set Charizard #4 PSA 9\n1989 Upper Deck Ken Griffey Jr. #1 PSA 10\n2021 Panini Prizm Cade Cunningham Silver #282 BGS 9.5\nUmbreon VMAX Evolving Skies 215/203\n"),
  "one-column-heading.csv": () => utf8("My cards\n1999 Pokemon Base Set Charizard #4 PSA 9\n1989 Upper Deck Ken Griffey Jr. #1 PSA 10\n"),
  "no-headings.csv": () => utf8("Charizard,Base Set,4/102,PSA 9\nMew,Fossil,8/62,\nKen Griffey Jr.,1989 Upper Deck,1,PSA 10\n"),
  "strange-headings.csv": () => utf8("Pokemon,From,No.,Slab,$$\nCharizard,Base Set,4/102,PSA 9,900\nMew,Fossil,8/62,,20\n"),
  "grades.csv": () => utf8("Name,Set,Card Number,Grade\nA one,S,1,PSA10\nB two,S,2,Gem Mint 10\nC three,S,3,BGS 9.5 Q\nD four,S,4,PSA 8 (OC)\nE five,S,5,psa-9\nF six,S,6,CGC 10.0 Pristine\nG seven,S,7,10 PSA\nH eight,S,8,NM\n"),
  "bare-grades.csv": () => utf8("Player,Year,Set,Card #,Grade\nKen Griffey Jr.,1989,Upper Deck,1,10\nCade Cunningham,2021,Prizm,282,9\nLuka Doncic,2018,Prizm,280,\n"),
  "words.csv": () => utf8("Name,Set,Number,Foil,Language,Edition\nLightning Bolt,Alpha,161,yes,English,\nCharizard,Base Set,4/102,holo,English,1st Edition\nPikachu,151,25,,Japanese,\nMew,Fossil,8,no,EN,\n"),
  "japanese.csv": () => utf8("名前,セット,番号,数量\nリザードンex,ポケモンカード151,201/165,1\nピカチュウ,ポケモンカード151,173/165,2\n"),
  "own-prices.csv": () => utf8("Name,Set,Number,Price,Cost,Sticker,Est.,My value\nCharizard,Base Set,4/102,777,111,778,779,776\nMew,Fossil,8/62,775,112,774,773,772\n"),
  "home-made-value.csv": () => utf8("Card,Set,Number,Value\nCharizard,Base Set,4/102,777\nMew,Fossil,8/62,775\n"),
  "big.csv": () => utf8(`Name,Set,Card Number,Condition,Quantity,Paid\n${many(5000, (i, n) => `${n} ${i},Set ${i % 40},${i % 200}/200,NM,1,${i}`)}\n`),
  "excel.xlsx": () => xlsx({
    Slabs: [["Card show list"], ["Name", "Set", "Card Number", "Grade", "Cert Number", "Cost"], ["Charizard", "Base Set", "4/102", "PSA 9", 123456789, 555], ["Clefable", "Jungle", { date: 23377 }, "", "", 5], ["Snorlax", "Jungle", "11/64", "", "", 9], ["Pikachu & friends", "Jungle", 60, "", "", 1]],
    Sold: [["Name", "Sold for"], ["Lugia", 900]],
  }),
  "notes-of-cost.csv": () => utf8("Name,Set,Notes\nCharizard,Base Set,paid $400 to Dave\nMew,Fossil,clean back\n"),
  "photo.jpg": () => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 2, 3, 200, 201]),
  "photo.heic": () => Uint8Array.from([0, 0, 0, 24, ...bytes("ftypheic"), 0, 0, 0, 0]),
  "list.pdf": () => utf8("%PDF-1.7\n1 0 obj\n"),
  "old.xls": () => Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
  "empty.csv": () => utf8("\n\n"),
};

/** The heading rows of real exports that were published on the web (see FORMATS.md), over made-up cards. */
export const REAL: Record<string, string> = {
  collectr2025: "Portfolio Name,Category,Set,Product Name,Card Number,Rarity,Variance,Grade,Card Condition,Average Cost Paid,Quantity,Market Price (As of 2025-05-08),Watchlist,Date Added\n,Pokemon,Stellar Crown,Zeraora,151/142,Illustration Rare,,,,,,7.16,true,\nMain,Pokemon,Astral Radiance,Adaman ,135/189,Holo Rare,Holofoil,CGC 8.5,Near Mint,55.55,1,12.2,false,2025-01-21\n",
  collectr2026: "Portfolio Name,Category,Set,Product Name,Card Number,Rarity,Variance,Grade,Card Condition,Average Cost Paid,Quantity,Market Price (As of 2026-08-26),Price Override,Watchlist,Date Added,Notes\nMain,One Piece,Romance Dawn,Shanks,OP01-120,SR,Foil,BGS 9.5 Gem Mint,Near Mint,55.55,1,205.59,777,false,2026-08-26,\nMain,Pokemon,Jungle,Snorlax ,11/64,Holo Rare,1st Edition Holofoil,Ungraded,Near Mint,0,2,\"1,055.48\",0,false,2026-08-26,\n",
  tcgplayerApp: "Quantity,Name,Simple Name,Set,Card Number,Set Code,Printing,Condition,Language,Rarity,Product ID,SKU,Price,Price Each\n5,Water Energy,Water Energy,Base Set,102/102,BS,Normal,Near Mint,English,Common,42350,460401,$1.65,$0.33\n1,Clefable,Clefable,Jungle,001/064,JU,1st Edition,Lightly Played,English,Rare,42351,460402,$9.00,$9.00\n",
  pricecharting: "id,product-name,console-name,price-in-pennies,include-string,condition-string,sku,notes,cost-basis-in-pennies,quantity,date-entered,date-purchased,grading-company,grading-cert-id,folder\n1937002,Ken Griffey Jr. #1,Baseball Cards 1989 Upper Deck,10000,Ungraded,Normal wear,,,5555,1,2026-05-17,,,0,Collection\n11068969,Charizard [1st Edition] #4,Pokemon Base Set,1338200,PSA 10,Normal wear,,,5555,1,2026-05-17,2026-05-17,,0,Collection\n",
  sorted: "List Type,List Name,Collection,Format,Board,Quantity,Card Name,Set Code,Set Name,Card Number,Condition,Printing,Rarity,Language,Price Bought,Date Bought,Parent List Type,Parent List Name,Current Price (tcgplayer_marketsellprice),List Cover Image,Parent List Cover Image\nFolder,Pokemon ALL,pok,,,2,Clefable,JU,Jungle,001,NearMint,Normal,Rare,en,55.55,2026-08-31,,,0.16,235060,\n",
  tcgcollector: "TCG region,Expansion,Card number,Card number sorting order,Card name,Rarity,Card variant,Card language,Card condition,Note,Quantity\nInternational,Journey Together,002/159,2,Metapod,Common,Reverse Holo,English,Near Mint,,2\n",
  moxfield: "Count,Tradelist Count,Name,Edition,Condition,Language,Foil,Tags,Last Modified,Collector Number,Alter,Proxy,Purchase Price\n1,4,Sol Ring,cmr,Near Mint,English,foil,,2026-01-02,472,False,False,55.55\n",
  manabox: "Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,ManaBox ID,Scryfall ID,Purchase price,Misprint,Altered,Condition,Language,Purchase price currency\nSol Ring,CMR,Commander Legends,472,normal,uncommon,1,99,aaaa-bbbb,55.55,false,false,near_mint,en,USD\n",
};
export const REAL_BYTES = Object.fromEntries(Object.entries(REAL).map(([k, v]) => [`${k}.csv`, utf8(v)]));
