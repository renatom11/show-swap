// The importer against a slow model of the vendor's other app, which knows which copy every line of the file really is.
import { expect, it } from "vitest";
import { importCsv } from "@/lib/importers";
import { addCardsToCase, createShow, getCase, getRegistration, listMyCards, registerForShow, saveImport, setStatus, updateCard } from "./index";
import { freshDb, makeUser } from "./testkit";

/** One copy in the other app. `card`: which card it is, whatever that is called today. */
interface Copy { card: number; cond: string; grade: string; q: number; v: number }
interface Name { id: number; name: string; set: string; number: string }
const RUNS = Number(process.env.RUNS ?? 60);

it("any order, renames, blanks filled in by hand, edits, sales and cards that come and go", () => {
  for (let run = 0; run < RUNS; run++) {
    freshDb();
    let seed = run * 7919 + 1;
    const r = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    const ri = (n: number) => Math.floor(r() * n);
    const pick = <T,>(a: readonly T[]) => a[ri(a.length)];
    const u = makeUser().id;
    const show = createShow(u, { name: "S", starts_on: "2099-01-01", ends_on: "2099-01-02" });
    registerForShow(u, show.id, "1");
    // Cards 2 and 3 are two cards under one id. The rest have an id each.
    const names: Name[] = [0, 1, 2, 3].map((c) => ({ id: Math.min(c, 2), name: `Mon${"abcd"[c]}`, set: "Jungle", number: `${c + 1}/64` }));
    const noSet = r() < 0.4, noNumber = r() < 0.2;
    const app: Copy[] = [], away: Copy[] = [];
    const rowOf = new Map<Copy, number>(); // where the model says each copy is, for those that were in an earlier file
    const notes = new Map<number, string>();
    const sold = new Map<number, string>();
    // How often a card was renamed since a copy of it was last in a file. After two times nobody can say that it is the same one.
    const missed = new Map<Copy, number>();
    const forgotten = new Set<number>();
    // One of several copies was sold here (./copies.ts): the old number takes it off, and nobody says that the file knows of it.
    const copies = new Map<number, { have: number; sold: number }>();
    const left = (id: number, inFile: number) => { const o = copies.get(id); return !o || (inFile <= o.have || !o.sold) ? inFile : inFile === o.have + o.sold ? o.have : Math.max(o.have, inFile - o.sold); };
    const says = (c: { condition: string; grader: string; grade: string }) => `${c.condition}/${`${c.grader} ${c.grade}`.trim()}`;
    for (let step = 0; step < 9; step++) {
      const at = () => `run ${run} step ${step}`;
      // The other app: new copies, some that were there before, some that go, new figures, another order.
      for (let i = 0; i < 3; i++) {
        const slab = r() < 0.2;
        const c: Copy = { card: ri(4), cond: slab ? "" : pick(["NM", "LP", "MP", "HP"]), grade: slab ? pick(["PSA 9", "PSA 10"]) : "", q: 1, v: 1 };
        const is = (o: Copy) => o.card === c.card && o.cond === c.cond && o.grade === c.grade;
        if (![...app, ...away].some(is)) app.push(c);
      }
      if (r() < 0.4 && away.length) app.push(...away.splice(ri(away.length), 1));
      if (r() < 0.5 && app.length > 2) away.push(...app.splice(ri(app.length), 1));
      for (const c of app) if (r() < 0.4) { c.q = 1 + ri(4); c.v = 1 + ri(99); }
      for (let i = app.length - 1; i > 0; i--) { const j = ri(i + 1); [app[i], app[j]] = [app[j], app[i]]; }
      if (r() < 0.4) {
        const n = pick(names);
        const what = pick(["name", "set", "number"] as const);
        // Two cards under one id: a name both of them could have come from cannot be told apart, so only their set changes.
        if (n.id === 2) { if (!noSet) for (const o of names.slice(2)) o.set = `Set ${step}`; }
        else if (what === "name") n.name = `${n.name.split(" ")[0]} v${step}`;
        else if (what === "set" || noNumber) n.set = `Set ${step}`;
        else n.number = `${step + 10}/99`;
        for (const o of [...app, ...away]) if (names[o.card].id === n.id) missed.set(o, (missed.get(o) ?? 0) + 1);
      }
      const head = ["Name", !noSet && "Set", !noNumber && "Number", "Condition", "Grade", "Quantity", "Market Price", "Product ID"].filter(Boolean).join(",");
      const file = [head, ...app.map((c) => { const n = names[c.card]; return [n.name, ...(noSet ? [] : [n.set]), ...(noNumber ? [] : [n.number]), c.cond, c.grade, c.q, `$${c.v}`, 100 + n.id].join(","); })].join("\n");

      const before = listMyCards(u, { limit: 2000 });
      const res = saveImport(u, "generic", importCsv(file, "generic").cards);
      const rows = listMyCards(u, { limit: 2000 });
      const byId = new Map(rows.map((c) => [c.id, c]));
      expect(rows.length - before.length, at()).toBe(res.created);

      for (const c of app) {
        const old = rowOf.get(c);
        if (old !== undefined && (missed.get(c) ?? 0) > 1) { rowOf.delete(c); forgotten.add(old); }
        missed.delete(c);
      }
      const known = new Set(app.map((c) => rowOf.get(c)).filter((x) => x !== undefined));
      const taken = new Set<number>();
      for (const c of app) {
        const n = names[c.card];
        // The slow part: every row is asked whether it says what this line of the file says.
        const hits = rows.filter((x) => !taken.has(x.id) && x.name === n.name && says(x) === `${c.cond}/${c.grade}` && x.quantity === left(x.id, c.q) && x.market_cents === c.v * 100 && (noSet || x.set_name === n.set) && (noNumber || x.card_number === n.number));
        const was = rowOf.get(c);
        const row = was === undefined ? hits.find((h) => !known.has(h.id)) : byId.get(was);
        expect(row && hits.includes(row), `${at()}: ${JSON.stringify({ ...c, ...n, was, now: row })}`).toBe(true);
        expect(row!.notes, at()).toBe(notes.get(row!.id) ?? "");
        taken.add(row!.id);
        const o = copies.get(row!.id);
        if (o) copies.set(row!.id, { have: row!.quantity, sold: o.sold });
        forgotten.delete(row!.id);
        rowOf.set(c, row!.id);
        // Somebody who is away has lost their row for good once another copy has it.
        for (const o of away) if (rowOf.get(o) === row!.id) rowOf.delete(o);
      }
      for (const [id, said] of sold) expect(says(byId.get(id)!), `${at()}: a sold card is another one now`).toBe(said);
      // No row that is not somebody's: as many as there are copies in the app, or in an earlier file.
      const owners = new Set([...app, ...away].map((c) => rowOf.get(c)).filter((x) => x !== undefined));
      expect(rows.map((x) => x.id).filter((id) => !owners.has(id) && !forgotten.has(id)), at()).toEqual([]);

      // Here: notes, intent, blanks filled in, texts changed, a sale.
      for (const x of rows) {
        if (r() < 0.4) { const note = `n${run}.${step}.${x.id}`; updateCard(u, x.id, { notes: note }); notes.set(x.id, note); }
        if (r() < 0.2) updateCard(u, x.id, { intent: pick(["for_sale", "for_trade", "pc"] as const) });
        if (noSet && r() < 0.3) updateCard(u, x.id, { set_name: "Jungle" });
        if (noNumber && r() < 0.3) updateCard(u, x.id, { card_number: `${"abcd".indexOf(x.name[3]) + 1}/64` });
        if (!noSet && !noNumber && r() < 0.1) updateCard(u, x.id, { set_name: "My own words" });
        if (r() < 0.05 && !sold.has(x.id)) {
          addCardsToCase(u, show.id, [x.id]);
          setStatus(u, getCase(getRegistration(u, show.id)!.id).find((c) => c.id === x.id)!.show_card_id, "sold");
          // What is left of several copies is still there, and no sale names it.
          if (x.quantity > 1) copies.set(x.id, { have: x.quantity - 1, sold: (copies.get(x.id)?.sold ?? 0) + 1 });
          else sold.set(x.id, says(x));
        }
      }
    }
  }
}, 60_000 + RUNS * 500);
