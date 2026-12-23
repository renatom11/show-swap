// Blocks and pauses where the app itself brings people together: loops, splits and second looks.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  acceptLoop, addCardsToCase, answerSplit, blockPerson, claimDesk, createShow, createUser, createWant, decide, getCase, getCaseEntry, getDesk, getDeskPhoto, getEyes, getLotPage, getRegistration, joinLoop,
  listNotifications, loopBoard, makeLot, pausePerson, registerForShow, report, saveImport, saveLoopOffers, holdLot, todayIso, undoDecision,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";

let fan: User, a: User, b: User, show: Show;
const day = (n: number) => new Date(Date.parse(`${todayIso(new Date(), "UTC")}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const own = (who: User, name: string) => saveImport(who.id, "collectr", [imported({ name, intent: "sale_or_trade", market_cents: 20_000, dedupe_key: name })]).cardIds[0];
const alerts = (u: User) => listNotifications(u.id).map((n) => n.text).join("\n");
const cased = (who: User, name: string) => {
  const id = own(who, name);
  addCardsToCase(who.id, show.id, [id]);
  return getCase(getRegistration(who.id, show.id)!.id).find((e) => e.id === id)!.show_card_id;
};

beforeEach(() => {
  freshDb();
  const org = makeUser("Org");
  fan = makeUser("Casey"); a = makeUser("Vintage Vault"); b = makeUser("Paldea Pulls");
  show = createShow(org.id, { name: "Big Show", starts_on: day(-1), ends_on: day(2), timezone: "UTC" });
  registerForShow(a.id, show.id, "A12");
  registerForShow(b.id, show.id, "B07");
});

describe("a trade loop", () => {
  beforeEach(() => {
    const mine = own(fan, "Typhlosion");
    cased(a, "Gengar"); cased(b, "Umbreon");
    createWant(a.id, { query: "typhlosion" }); createWant(b.id, { query: "gengar" }); createWant(fan.id, { query: "umbreon" });
    saveLoopOffers(fan.id, show.id, [mine]);
  });
  const found = () => [fan, a, b].map((u) => loopBoard(u.id, show.id).found.length);
  it("is not suggested to anybody when two in it are apart, also to the third who knows nothing of it", () => {
    expect(found()).toEqual([1, 1, 1]);
    const { key } = loopBoard(fan.id, show.id).found[0];
    blockPerson(a.id, b.id);
    expect(found()).toEqual([0, 0, 0]);
    expect(() => joinLoop(fan.id, show.id, key)).toThrow();
  });
  it("ends when one of them blocks another, whatever had been agreed, and says nothing about it", () => {
    const l = joinLoop(fan.id, show.id, loopBoard(fan.id, show.id).found[0].key);
    acceptLoop(a.id, l.id!); acceptLoop(b.id, l.id!);
    blockPerson(b.id, fan.id);
    expect((getDb().prepare("SELECT status FROM loops WHERE id = ?").get(l.id!) as { status: string }).status).toBe("off");
    for (const u of [fan, a]) expect(alerts(u)).not.toMatch(/block/i);
    expect(found()).toEqual([0, 0, 0]);
  });
});

describe("splitting a lot", () => {
  let lot: number, sam: User, shown: number[];
  const people = () => (getDb().prepare("SELECT user_id AS id FROM lot_split_people p JOIN lot_splits s ON s.id = p.split_id WHERE s.lot_id = ? AND s.status = 'asking' ORDER BY user_id").all(lot) as { id: number }[]).map((r) => r.id);
  const make = () => { lot = makeLot(a.id, show.id, { name: "Four", showCardIds: shown }); };
  beforeEach(() => {
    sam = makeUser("Sam");
    shown = ["Alakazam", "Blastoise", "Chansey", "Dratini"].map((n) => cased(a, n));
    for (const [u, ...names] of [[fan, "Alakazam", "Blastoise"], [sam, "Chansey", "Dratini"]] as [User, ...string[]][]) for (const query of names) createWant(u.id, { query, show_id: show.id });
  });
  it("asks two strangers, but never two of whom one blocked the other, nor somebody the vendor blocked", () => {
    make();
    expect(people()).toEqual([fan.id, sam.id]);
    getDb().prepare("DELETE FROM lots").run();
    blockPerson(sam.id, fan.id);
    make();
    expect(people()).toEqual([]);
  });
  it("finds another group instead of giving up", () => {
    const jo = makeUser("Jo");
    for (const query of ["Chansey", "Dratini"]) createWant(jo.id, { query, show_id: show.id });
    blockPerson(sam.id, fan.id);
    make();
    expect(people()).toEqual([fan.id, jo.id]);
  });
  it("ends for a group that was held for them when one blocks the vendor", () => {
    make();
    const split = getLotPage(fan.id, show.id, lot)!.split!;
    answerSplit(fan.id, split.id, true); answerSplit(sam.id, split.id, true);
    holdLot(a.id, split.id);
    expect(getCaseEntry(shown[0])?.status).toBe("reserved");
    blockPerson(fan.id, a.id);
    expect(getLotPage(sam.id, show.id, lot)!.split!.status).toBe("off");
    expect(getCaseEntry(shown[0])?.status).toBe("available");
    expect(alerts(sam) + alerts(a)).not.toMatch(/block/i);
  });
});

describe("a second look that is reported", () => {
  const KEY = "a-long-enough-owner-key";
  let owner: User, request: number, answer: number, photo: number;
  beforeEach(() => {
    owner = createUser({ email: "boss@example.com", name: "Boss", password: "password1" });
    process.env.SHOWSWAP_OWNERS = `boss@example.com=${KEY}`;
    claimDesk(owner.id, KEY);
    const sc = cased(a, "Lugia");
    const db = getDb(), now = new Date().toISOString();
    request = Number(db.prepare("INSERT INTO eyes_requests (show_id, show_card_id, vendor_id, asker_id, name, title, question, day, status, looker_id, created_at, updated_at) VALUES (?, ?, ?, ?, 'Lugia', 'Lugia', 'Is it nice?', ?, 'answered', ?, ?, ?)")
      .run(show.id, sc, a.id, fan.id, day(0), b.id, now, now).lastInsertRowid);
    answer = Number(db.prepare("INSERT INTO eyes_answers (request_id, by_id, role, note, photos, created_at) VALUES (?, ?, 'looker', 'Ugly words', 1, ?)").run(request, b.id, now).lastInsertRowid);
    photo = Number(db.prepare("INSERT INTO eyes_photos (answer_id, by_id, show_id, type, width, height, data, created_at) VALUES (?, ?, ?, 'image/jpeg', 1, 1, 'AAAA', ?)").run(answer, b.id, show.id, now).lastInsertRowid);
  });
  const shownTo = (u: User) => getEyes(u.id, request)!.answers[0];
  it("disappears at once, can be looked at on the desk, and is back when the owner leaves it", () => {
    expect(getDeskPhoto(owner.id, photo)).toBeNull(); // not before anybody reported it
    report(fan.id, "eyes_answer", answer, "Not nice");
    expect(shownTo(fan)).toMatchObject({ hidden: true, note: "" });
    expect(getDesk(owner.id).waiting).toMatchObject([{ kind: "eyes_answer", hidden: true, photos: [photo], shown: { text: "Ugly words" }, about: { name: "Paldea Pulls" } }]);
    expect(getDeskPhoto(owner.id, photo)?.type).toBe("image/jpeg");
    expect(() => getDeskPhoto(fan.id, photo)).toThrow("Not found");
    decide(owner.id, "eyes_answer", answer, "left");
    expect(shownTo(fan)).toMatchObject({ hidden: false, note: "Ugly words" });
    // Looked at once and left: the next report waits, and hides nothing.
    report(a.id, "eyes_answer", answer);
    expect(shownTo(fan).hidden).toBe(false);
    decide(owner.id, "eyes_answer", answer, "removed");
    expect(shownTo(fan).hidden).toBe(true);
    undoDecision(owner.id, "eyes_answer", answer);
    expect(shownTo(fan).hidden).toBe(false);
  });
  it("works the same for the question, and its author hears that it is back", () => {
    report(b.id, "eyes_question", request);
    expect(getEyes(b.id, request)!.question).toBe("");
    decide(owner.id, "eyes_question", request, "left");
    expect(getEyes(b.id, request)).toMatchObject({ question: "Is it nice?", status: "answered" });
    expect(alerts(fan)).toMatch(/Your question about Lugia is back/);
    expect(alerts(fan)).not.toMatch(/Paldea/);
  });
  it("lets a paused person neither answer nor look", () => {
    report(fan.id, "eyes_answer", answer);
    pausePerson(owner.id, b.id);
    expect(getDb().prepare("SELECT 1 FROM eyes_lookers WHERE user_id = ?").get(b.id)).toBeUndefined();
  });
});
