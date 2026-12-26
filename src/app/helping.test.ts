// "Two behind the table": somebody who helps at a table is an ordinary visitor for every server action and every address of the site but the
// ones in ALLOWED. This goes through all of them. One that is new fails until it stands in a list below: denied, unless a helper needs it,
// and then it goes through helpAct() in src/lib/data/helping.ts. The second part then tries each of them as a helper, with the numbers of
// everything the vendor has, and the third tries the same as the vendor, to see that the trying is worth something.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addCardsToCase, changeBoxes, confirmReservation, createList, createShow, createWant, getCase, getOrCreateThread, getRegistration, joinHelp, makeLot, myHelp, openHelp, proposeTrade, registerForShow, requestReservation, saveCasePhoto, saveImport,
  sendMessage, setStatus, tapAway, todayIso, addCardsToList,
} from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { fakeJpeg } from "@/lib/eyes/testkit";
import type { User } from "@/lib/types";

const auth = vi.hoisted(() => ({ user: null as User | null }));
vi.mock("@/lib/auth", async (real) => ({
  ...(await real<object>()), getCurrentUser: async () => auth.user, requireUser: async () => auth.user, signOut: async () => {}, startSession: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "x" }), cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {}, getAll: () => [], has: () => false }) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));

/** "file": what a helper does there. Whatever they do about cards is one tap in helpAct(), which asks helperMay(). */
const ALLOWED: Record<string, string> = {
  // The vendor's code and answers, which look up the table by the vendor's own account; and the helper's yes and stop.
  "app/shows/[slug]/help/actions.ts": "helpAction",
  // POST: helpAct() for a body with a helper's number in it. GET: whether their page has moved, and the code of a card they marked.
  "app/shows/[slug]/live/route.ts": "GET POST",
};
const DENIED: Record<string, string> = {};
const denied = (_why: string, files: Record<string, string>) => Object.assign(DENIED, files);
denied("a card, a list or an import: only who owns it", {
  "app/account/cards.csv/route.ts": "GET",
  "app/my-shows/[slug]/sold.csv/route.ts": "GET",
  "app/my-shows/what-went.csv/route.ts": "GET",
  "app/cards/actions.ts": "quickEditCard oneFewerAction settleNotesAction bulkIntent bulkAddToList bulkAddToShow bulkDelete refreshMarketValues saveCard removeCard notSoldAction soldItAction undoSoldAction goneAction putBackAction looksRightAction lookAgainAction",
  "app/cards/import/preview/route.ts": "POST",
  "app/cards/import/save/route.ts": "POST",
  "app/cards/lists/actions.ts": "createListAction renameListAction deleteListAction removeFromListAction applyListAtShowAction",
  "app/cards/story-actions.ts": "saveStoryAction declineStoryAction",
  "app/missing/[id]/photo/route.ts": "GET POST",
  "app/missing/actions.ts": "startMissingAction foundMissingAction renewMissingAction missingPoliceAction dropMissingPhotoAction disputeMissingAction writeMissingAction missingToCaseAction",
});
denied("a table, a case or what is on it: only whose it is. A helper gets no further here than any stranger", {
  "app/my-shows/[slug]/asks/actions.ts": "answerAskAction putOnFloorAction",
  "app/my-shows/[slug]/away/route.ts": "GET POST",
  "app/my-shows/[slug]/before/actions.ts": "beenAction dealerDoorsAction",
  "app/my-shows/[slug]/boxes/actions.ts": "digBoxAction sayBoxAction",
  "app/my-shows/[slug]/boxes/ops/route.ts": "POST",
  "app/my-shows/[slug]/buy/actions.ts": "walkToBuyAction bringNextAction",
  "app/my-shows/[slug]/buy/buying.ts": "saveBuyingAction buyingIdeaAction buyingFullAction answerAheadAction",
  "app/my-shows/[slug]/handover/[showCardId]/code/route.ts": "GET",
  "app/my-shows/[slug]/last-call/actions.ts": "saveLastCallAction",
  "app/my-shows/[slug]/pack/ticks/route.ts": "POST",
  "app/my-shows/[slug]/photo/actions.ts": "dropPhotoAction photoFitsAction addHereAction",
  "app/my-shows/[slug]/post/actions.ts": "postLinkAction",
  "app/my-shows/[slug]/quick/actions.ts": "startAction",
  "app/my-shows/[slug]/sport/actions.ts": "saySportsAction",
  "app/my-shows/[slug]/both/actions.ts": "decideAction",
  "app/my-shows/[slug]/quick/cards/route.ts": "POST",
  "app/my-shows/[slug]/guess/actions.ts": "coverAction uncoverAction",
  "app/my-shows/[slug]/organizer-actions.ts": "organizerAction nameAction newNameAction",
  "app/my-shows/[slug]/scan/actions.ts": "setCertAction whoseSlabAction missingByCodeAction sawMissingAction",
  "app/my-shows/[slug]/stamp/[showCardId]/code/route.ts": "GET",
  "app/my-shows/[slug]/who/actions.ts": "theyCameAction",
  "app/my-shows/[slug]/who/route.ts": "GET POST",
  "app/my-shows/actions.ts": "joinShowAction updateBoothAction leaveShowAction sayPlacesAction addCardsAction waitingAction readAgainAction twiceAction lastCaseAction applyListAction setCardAction asideAction tookInAction tradeBackAction bulkCaseAction removeFromCaseAction backIntoCaseAction writeToLostAction",
  "app/my-shows/invite-actions.ts": "acceptInviteAction declineInviteAction setInvitesAction",
  "app/shows/[slug]/loops/actions.ts": "loopAction saveOffersAction pauseLoopsAction",
  "app/shows/[slug]/lots/actions.ts": "makeLotAction seekAction splitAction lotAction",
});
denied("a hold, a trade, a conversation, a handover: only the two people in it", {
  "app/handover/actions.ts": "typeHandoverAction takeCardAction keepCardsAction claimDealAction putOutAction finishWantsAction cameAction giveBackAction undoHandoverAction haveItAgainAction newHandoverCodeAction nameInPassportsAction",
  "app/inbox/[threadId]/actions.ts": "sendReply noteAction noAnswerAction",
  "app/reservations/actions.ts": "updateReservation openReservationThread declineAllAction answerTogetherAction cancelTheseAction takeBackAllAction sayBoothAction",
  "app/shows/[slug]/away-actions.ts": "awayAction",
  "app/shows/[slug]/lent/actions.ts": "lentAction addLentCardAction",
  "app/shows/[slug]/vendors/[showVendorId]/table/actions.ts": "showTableAction endTableAction tableCardAction quietAction",
  "app/trades/actions.ts": "answerTrade sendTrade addTradeCard",
});
denied("an account, its alerts and its wants: only their own", {
  "app/_home/actions.ts": "passSpareLineAction",
  "app/account/actions.ts": "signOutAction updateProfileAction deleteAccountAction changePasswordAction spareKeyAction signOutOthersAction",
  "app/account/people-actions.ts": "reportAction tellOrganizerAction blockAction unblockAction firstFromAction restTodayAction",
  "app/alerts/actions.ts": "markSeenAction markAllReadAction",
  // Ways into one's own account. A helper is signed in as themselves, so a code they show or take is about their account and never the vendor's.
  "app/in/actions.ts": "getInAction",
  "app/in/go/route.ts": "POST",
  "app/sets/[id]/page.tsx": "inline",
  "app/shows/[slug]/dig/actions.ts": "addFoundAction",
  "app/sets/actions.ts": "pickSetAction missingListAction saveSetAction stopSetAction tickAction walkHolesAction",
  "app/signin/actions.ts": "signInAction",
  "app/signup/actions.ts": "signUpAction",
  "app/today/route.ts": "GET",
  "app/wants/actions.ts": "saveWantAction saveListAction changeWantAction",
  "app/wants/tell.ts": "tellMeAction",
  "app/wants/slips/route.ts": "POST",
  "components/sightings/actions.ts": "askSightingAction withdrawSightingAction",
});
denied("a show, the desk, a trade night: only who runs it", {
  "app/desk/actions.ts": "claimAction decideAction undoAction pauseAction unpauseAction wayBackAction",
  "app/desk/photo/[photoId]/route.ts": "GET",
  "app/shows/[slug]/edit/map/actions.ts": "saveMapAction",
  "app/shows/[slug]/edit/missing/actions.ts": "inviteAction",
  "app/shows/[slug]/edit/tables/actions.ts": "fixBoothAction notHereAction offShowAction freeTableAction noteAction takeWordBackAction correctWordAction paperAction lineAction addLineAction lastPaperAction dropPaperAction",
  "app/shows/actions.ts": "createShowAction repeatShowAction updateShowAction endShowAction",
});
denied("what any visitor does for themselves", {
  "app/api/asks/route.ts": "POST",
  "app/_lib/price-again.ts": "tryPriceAgain",
  "app/api/copies/[slug]/route.ts": "POST",
  "app/api/guess/[slug]/route.ts": "POST",
  "app/api/kids/[slug]/route.ts": "POST",
  "app/api/looks/route.ts": "POST",
  "app/api/pocket/[slug]/mine/route.ts": "GET",
  "app/api/pocket/[slug]/route.ts": "GET",
  "app/api/sell/[slug]/route.ts": "POST",
  "app/api/what-now/[slug]/route.ts": "GET",
  "app/day/[token]/preview/route.ts": "GET",
  "app/dev/ui/page.tsx": "inline",
  "app/eyes/[id]/answer/route.ts": "POST",
  "app/eyes/actions.ts": "askEyesAction cancelEyesAction thankEyesAction lookerAction offerAction giveBackAction cardEyesAction caseEyesAction",
  "app/eyes/photo/[photoId]/route.ts": "GET",
  "app/preview/[kind]/[file]/route.ts": "GET",
  "app/shows/[slug]/_components/whatNowActions.ts": "passAction passPlainAction",
  "app/shows/[slug]/along/actions.ts": "alongAction",
  "app/shows/[slug]/binders/actions.ts": "openAction joinAction answerAction pickAction swappedAction closeAction showSaleAction hideSaleAction",
  "app/shows/[slug]/board/route.ts": "GET",
  "app/shows/[slug]/cards/[showCardId]/actions.ts": "reserveCard",
  "app/shows/[slug]/cards/[showCardId]/bring-actions.ts": "bringAction",
  "app/shows/[slug]/cards/[showCardId]/copies/actions.ts": "holdCopyAction goBackAction restToWalkAction",
  "app/shows/[slug]/day/actions.ts": "drawAction shareAction stopAction",
  "app/shows/[slug]/got-away/actions.ts": "askAwayAction takeBackAwayAction tellAwayAction",
  "app/shows/[slug]/last-call/actions.ts": "passBoothAction",
  "app/shows/[slug]/photo/actions.ts": "askSpotAction",
  "app/shows/[slug]/photo/[file]/route.ts": "GET POST",
  "app/shows/[slug]/scan/actions.ts": "slabsAction",
  "app/shows/[slug]/sell/actions.ts": "addCardsAction addLineAction addSlabAction sellPickedAction takeOffAction askAheadAction takeBackAskAction sayKindsAction",
  "app/shows/[slug]/together/actions.ts": "joinAction leaveAction linkAction wantsAction myselfAction soloAction meetAction meetAnswerAction answerAction replyAction",
  "app/shows/[slug]/trade-night/actions.ts": "joinAction changeAction friendAction seatAction emptyAction blockMateAction goneAction foundAction binderAction runAction removeAction setUpAction cancelAction",
  "app/shows/[slug]/trade-up/actions.ts": "startAction tradedAction refusedAction keepAction stopAction",
  "app/shows/[slug]/trail/actions.ts": "typeCodeAction keepStampsAction walkTrailAction",
  "app/shows/[slug]/walk/actions.ts": "walkStopAction walkOrderAction walkHereAction restartWalkAction dismissGoneAction rememberWalkAction saveToWalkAction",
  "app/shows/[slug]/warm-up/actions.ts": "finishWarmUpAction acceptWantAction walkTheseAction forgetTasteAction",
  "app/shows/plan.ts": "planShowAction",
  "app/stamp/[showCardId]/[code]/route.ts": "GET",
  "app/sw.js/route.ts": "GET",
});

interface Entry { file: string; name: string; params: { name: string; type: string }[] }
const SRC = join(process.cwd(), "src");
const files = (dir: string): string[] => readdirSync(join(SRC, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [`${dir}/${e.name}`] : []));
/** Every function a browser can call: exports of a "use server" file, the handlers of a route, and "use server" inside of a page. */
function doors(): Entry[] {
  return ["app", "components"].flatMap(files).flatMap((file): Entry[] => {
    const text = readFileSync(join(SRC, file), "utf8"), route = /\/route\.tsx?$/.test(file);
    if (!route && !/["']use server["']/.test(text)) return [];
    const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), [first] = src.statements;
    if (!route && !(first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "use server")) return [{ file, name: "inline", params: [] }];
    const paramsOf = (ps: readonly ts.ParameterDeclaration[]) => ps.map((p) => ({ name: p.name.getText(), type: p.type?.getText() ?? "" }));
    return src.statements.flatMap((s): Entry[] => {
      if (ts.isExportDeclaration(s) && !s.isTypeOnly) return [{ file, name: s.getText(), params: [] }];
      if (!ts.canHaveModifiers(s) || !ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return [];
      if (ts.isFunctionDeclaration(s)) return [{ file, name: s.name!.text, params: paramsOf(s.parameters) }];
      return ts.isVariableStatement(s) ? s.declarationList.declarations.filter((d) => !["dynamic", "runtime", "revalidate"].includes(d.name.getText())).map((d) => ({ file, name: d.name.getText(), params: d.initializer && ts.isArrowFunction(d.initializer) ? paramsOf(d.initializer.parameters) : [] })) : [];
    });
  });
}
const DOORS = doors();
const named = (list: Record<string, string>) => Object.entries(list).flatMap(([file, names]) => names.split(" ").map((n) => `${file}: ${n}`)).sort();

let vendor: User, sam: User, casey: User, slug: string, show: number, reg: number;
const SECRET = "zebrawood";
beforeEach(() => {
  // Noon of today: a minute before the doors close nobody can take the ten minutes away that this sets up.
  vi.useFakeTimers({ now: new Date(`${todayIso()}T12:00:00Z`), toFake: ["Date"] });
  freshDb();
  vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
  vendor = makeUser("Dana"); sam = makeUser("Sam"); casey = makeUser("Casey");
  const s = createShow(vendor.id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
  slug = s.slug; show = s.id;
  registerForShow(vendor.id, show, "A1");
  reg = getRegistration(vendor.id, show)!.id;
  const cards = saveImport(vendor.id, "generic", ["Lugia", "Mew", "Abra", "Eevee", "Onix", "Muk"].map((name) => imported({ name }))).cardIds;
  getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(vendor.id);
  addCardsToCase(vendor.id, show, cards.slice(0, 5));
  const at = getCase(reg).map((e) => e.show_card_id).sort((a, b) => a - b);
  requestReservation(casey.id, at[0]);
  confirmReservation(vendor.id, requestReservation(casey.id, at[1]).id);
  const own = saveImport(casey.id, "generic", [imported({ name: "Pichu" })]).cardIds;
  proposeTrade(casey.id, { attendeeCards: own, vendorCards: [at[2]] });
  setStatus(vendor.id, at[4], "sold");
  makeLot(vendor.id, show, { name: "Two of them", showCardIds: at.slice(2, 4) });
  sendMessage(vendor.id, getOrCreateThread(casey.id, vendor.id).id, SECRET);
  createWant(vendor.id, { query: SECRET });
  addCardsToList(vendor.id, createList(vendor.id, SECRET).id, cards);
  changeBoxes(vendor.id, []);
  tapAway(vendor.id, show, { op: "away", minutes: 10, tap: "t", ageMs: 0 });
  openHelp(vendor.id, show);
  joinHelp(sam.id, show, myHelp(vendor.id, show)!.code!.code);
  expect(myHelp(vendor.id, show)!.helpers).toHaveLength(1);
});

/** Everything that is the vendor's, or between the vendor and somebody who is not the helper. */
function vendors(): string {
  const all = (sql: string, ...p: number[]) => getDb().prepare(sql).all(...p), v = vendor.id;
  return JSON.stringify([
    all("SELECT * FROM users WHERE id = ?", v), all("SELECT * FROM cards WHERE owner_id = ?", v), all("SELECT * FROM lists WHERE owner_id = ?", v), all("SELECT * FROM list_cards"), all("SELECT * FROM shows WHERE organizer_id = ?", v),
    all("SELECT * FROM show_vendors WHERE user_id = ?", v), all("SELECT * FROM show_cards WHERE show_vendor_id = ?", reg), all("SELECT * FROM reservations WHERE requester_id <> ?", sam.id), all("SELECT * FROM trades WHERE attendee_id <> ?", sam.id),
    all("SELECT * FROM messages WHERE sender_id <> ?", sam.id), all("SELECT * FROM wants WHERE user_id = ?", v), all("SELECT id, show_vendor_id, name, note, status, updated_at FROM lots"), all("SELECT * FROM lot_cards"), all("SELECT * FROM handovers"), all("SELECT * FROM box_plans"), all("SELECT * FROM dig_boxes"),
    all("SELECT * FROM booth_breaks"), all("SELECT * FROM last_calls"), all("SELECT * FROM pack_marks"), all("SELECT * FROM buying_lines WHERE user_id = ?", v), all("SELECT * FROM table_helpers WHERE helper_id <> ?", sam.id), all("SELECT * FROM missing_slabs"),
    all("SELECT * FROM card_stories"), all("SELECT * FROM case_photos"), all("SELECT * FROM case_spots"), all("SELECT * FROM table_helped"),
  ]);
}
const IDS = [1, 2, 3, 4, 5], OPS = ["confirm", "decline", "sold", "accept", "back", "on_floor", "remove"];
/** Every number in it is one of the vendor's, and every other field one of the usual words. */
function formOf(id: number, op: string): FormData {
  const form = new FormData();
  for (const n of ["reservationId", "tradeId", "threadId", "id", "show", "showId", "card", "cardId", "showCardId", "showVendorId", "list", "listId", "want", "wantId", "cards", "cardIds", "ids", "to", "vendor"]) form.set(n, String(id));
  for (const n of ["op", "status", "outcome", "reply", "answer", "do", "action", "what", "decision"]) form.set(n, op);
  for (const [n, v] of Object.entries({ location: "behind_case", intent: "pc", name: "Mine now", booth: "Z9", blurb: "Mine now", body: "Mine now", note: "Mine now", story: "Mine now", text: "Mine now", query: "Mine now", category: "Pokemon", quantity: "1", starts_on: todayIso(), ends_on: todayIso(), form: "any", minutes: "10" })) form.set(n, v);
  return form;
}
function argsFor(params: Entry["params"], a: number, b: number, op: string): unknown[] {
  let numbers = 0;
  return params.map(({ name, type }) => {
    if (type === "FormData") return formOf(a, op);
    if (name.startsWith("_") || /State$/.test(type)) return {};
    if (name === "patch") return op === "on_floor" ? { location: "behind_case" } : name && type.includes("intent") ? { intent: "pc", notes: "Mine now" } : { status: "sold" };
    if (name === "sure" || type === "boolean") return op !== "back";
    if (type.startsWith("number[]")) return [b];
    if (/^number/.test(type)) return numbers++ ? b : a;
    if (name === "slug") return slug;
    if (type.startsWith("string[]")) return [String(b)];
    if (type.startsWith("string")) return name === "location" ? "behind_case" : name === "intent" ? "pc" : String(b);
    if (name === "list") return { id: b };
    return name === "input" ? { name: "Mine now", note: "", lotId: b } : { id: b, key: "", showId: a, showCardId: b, op, minutes: 10 };
  });
}
/** Calls one of them in every way there is with these numbers. What came back to the browser, as text. */
async function tryAll({ file, name, params }: Entry): Promise<string> {
  const fn = ((await import(/* @vite-ignore */ join(SRC, file))) as Record<string, (...args: unknown[]) => Promise<unknown>>)[name];
  const back: string[] = [], call = async (...args: unknown[]) => {
    try {
      const r = await fn(...args);
      back.push(r instanceof Response ? (r.status < 300 ? await r.text() : "") : JSON.stringify(r) ?? "");
    } catch {}
  };
  if (file.endsWith("route.ts")) {
    for (const id of IDS) for (const op of OPS) {
      const p = Promise.resolve({ slug, showCardId: String(id), id: String(id), photoId: String(id), token: "x", code: "x", kind: "case", file: `${id}.png` });
      const body = { id, card: id, cards: [id], who: sam.id, op, tap: "x", minutes: 10, ageMs: 0, ops: [{ op, id, key: "x" }], ticks: [{ id, do: op, at: new Date().toISOString(), device: "x", clock: 1 }], showId: show, showCardId: id };
      await call(new Request("http://x/", name === "GET" ? {} : { method: "POST", headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify(body) }), { params: p });
      if (name === "GET") break;
    }
  } else for (const a of IDS) for (const b of params.filter((p) => /^(number|string)/.test(p.type)).length > 1 ? IDS : [a]) for (const op of OPS) await call(...argsFor(params, a, b, op));
  return back.join("\n");
}
/** What it would change, taken back afterwards. */
async function changed(door: Entry): Promise<{ moved: boolean; back: string }> {
  const db = getDb(), before = vendors();
  db.exec("BEGIN");
  try {
    const back = await tryAll(door);
    return { moved: vendors() !== before, back };
  } finally {
    db.exec("ROLLBACK");
  }
}

describe("somebody who helps at a table", () => {
  it("is known to every server action and route: each one is allowed or denied", () => {
    const found = DOORS.map((d) => `${d.file}: ${d.name}`).sort();
    expect(found.length).toBeGreaterThan(200);
    expect(Object.keys(DENIED).filter((f) => f in ALLOWED)).toEqual([]);
    expect(found, "Say in DENIED or ALLOWED above whether somebody who helps at a table may use it").toEqual([...named(ALLOWED), ...named(DENIED)].sort());
  });
  it("can change nothing of the vendor's through any that is denied, and reads nothing private", async () => {
    auth.user = sam;
    const got: string[] = [];
    for (const door of DOORS.filter((d) => d.file in DENIED && d.name !== "inline")) {
      const { moved, back } = await changed(door);
      if (moved || back.toLowerCase().includes(SECRET)) got.push(`${door.file}: ${door.name}`);
    }
    expect(got).toEqual([]);
  }, 120_000);
  it("can neither plan the vendor's glass nor mark the photo of it, and the vendor can", async () => {
    const { POST } = await import("./shows/[slug]/live/route"), at = getCase(reg).map((e) => e.show_card_id), photo = saveCasePhoto(vendor.id, show, fakeJpeg({ w: 1400, h: 1050 }));
    const send = async (who: User, body: object) => { auth.user = who; return (await POST(new Request("http://x/", { method: "POST", headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify({ who: who.id, ...body }) }))).status; };
    const plan = { glass: show, cases: [[2]], at: at.slice(0, 2), laid: true }, marks = { photo, all: [[at[2], 100, 100]] };
    const kept = () => JSON.stringify([getDb().prepare("SELECT * FROM case_plans").all(), getDb().prepare("SELECT dots FROM case_photos").all()]), before = [kept(), vendors()];
    expect([await send(sam, plan), await send(sam, marks)]).toEqual([422, 422]);
    expect([kept(), vendors()]).toEqual(before);
    expect([await send(vendor, plan), await send(vendor, marks)]).toEqual([200, 200]);
    expect(kept()).not.toBe(before[0]);
  });
  it("is told apart from the vendor, who can do all that with the same numbers", async () => {
    auth.user = vendor;
    const can: string[] = [];
    for (const door of DOORS.filter((d) => d.file in DENIED && d.name !== "inline")) if ((await changed(door)).moved) can.push(door.name);
    for (const name of ["setCardAction", "bulkCaseAction", "removeFromCaseAction", "leaveShowAction", "updateBoothAction", "updateReservation", "quickEditCard", "bulkDelete", "deleteListAction", "makeLotAction", "newHandoverCodeAction", "answerTrade"]) expect(can, name).toContain(name);
    expect(can.length).toBeGreaterThan(25);
  }, 120_000);
  it("has one way in: only ./helping knows whose table it is, and no session or account is ever swapped", () => {
    const using = ["app", "components", "lib"].flatMap(files).filter((f) => /table_helpers|table_helped/.test(readFileSync(join(SRC, f), "utf8")));
    expect(using.sort()).toEqual(["lib/data/helping.ts", "lib/data/leave-account.ts", "lib/db/schema.ts", "lib/db/setup.ts", "lib/demo/helped.ts"]);
    const text = readFileSync(join(SRC, "lib/data/helping.ts"), "utf8");
    expect(text).not.toMatch(/export (const|function) actingAt/);
    expect(text).not.toMatch(/createSession\(|getCurrentUser\(|from "@\/lib\/auth"/);
  });
});
