import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { showToday } from "@/lib/format";
import { exif, fakeJpeg, fakeWebp } from "@/lib/eyes/testkit";
import type { CardLocation, Show, User } from "@/lib/types";
import {
  MAX_EYES_DAY, MAX_EYES_OPEN, PHOTO_CAPS, addCardsToCase, addToWalk, answerEyes, askEyes, cancelEyes, createShow, eyesCount, eyesForWalk, eyesOnCard, eyesWaiting, finishStop, getCase, getEyes,
  getEyesPhoto, getRegistration, getWalk, leaveShow, listNotifications, myEyes, passEyes, registerForShow, removeFromCase, reportEyes, saveImport, saveShowMap, setCardEyes, setCaseEyes,
  setLocation, setLooker, setStatus, setWalkHere, takeEyes, thankEyes, tidyEyes, vendorEyes, setShowHours,
} from ".";
import { freshDb, imported, makeNewcomer, makeUser } from "./testkit";

const ZONE = "America/Detroit";
const day = showToday(ZONE);
const plus = (n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** An instant today at this hour where the show is, whatever the offset is today. */
function hour(h: number, on = 0): Date {
  const utc = new Date(`${plus(on)}T${String(h).padStart(2, "0")}:00:00Z`);
  const there = Number(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "2-digit", hourCycle: "h23" }).format(utc));
  return new Date(utc.getTime() + ((h - there + 24) % 24) * 3_600_000);
}
const NOON = hour(12);
const later = (minutes: number, from = NOON) => new Date(from.getTime() + minutes * 60_000);

let organizer: User, asker: User, looker: User, show: Show;
function vendor(name: string, booth: string, cards: (string | [string, Partial<Parameters<typeof imported>[0]>, CardLocation?])[]) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  for (const c of cards) {
    const [card, over, at] = typeof c === "string" ? [c, {}, undefined] : c;
    addCardsToCase(user.id, show.id, saveImport(user.id, "generic", [imported({ name: card, intent: "for_sale", ...over })]).cardIds, at);
  }
  const reg = getRegistration(user.id, show.id)!.id;
  return { user, reg, id: Object.fromEntries(getCase(reg).map((e) => [e.name, e.show_card_id])) as Record<string, number> };
}
type V = ReturnType<typeof vendor>;
let vault: V, pulls: V;
const walk = (who = looker, at = NOON) => eyesForWalk(who.id, show, getWalk(who.id, show.id, at), at);
const alerts = (u: User) => listNotifications(u.id).filter((n) => n.kind === "eyes").map((n) => n.text);
const ask = (items = ["corners", "surface"], question = "", who = asker, card = vault.id.Lugia, at = NOON) => askEyes(who.id, card, { items, question }, at);
const GOOD = { corners: "good", surface: "soso" };
/** Asked, taken and answered. */
function seen(photos: Uint8Array[] = [], at = NOON): number {
  const id = ask();
  takeEyes(looker.id, id, at);
  answerEyes(looker.id, id, { verdicts: GOOD, note: "Lovely card.", photos }, at);
  return id;
}

beforeEach(() => {
  freshDb();
  [organizer, asker, looker] = ["Org", "Asa Faraway", "Lou Looker"].map((n) => makeUser(n));
  show = createShow(organizer.id, { name: "Big Show", starts_on: day, ends_on: plus(1), timezone: ZONE });
  setShowHours(organizer.id, show.id, [{ opens: 600, closes: 1020 }, { opens: 600, closes: 960 }]);
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
  vault = vendor("Vault", "C5", ["Lugia", "Pidgey", "Abra", "Onix", "Muk", "Jynx", "Ditto", ["Slab", { grader: "PSA", grade: "9", cert_number: "123" }], ["Away", {}, "off_site"]]);
  pulls = vendor("Pulls", "C6", ["Magikarp"]);
  addToWalk(looker.id, vault.id.Pidgey, NOON);
  setLooker(looker.id, show.id, true, NOON);
});

describe("asking", () => {
  it("offers what fits the card, tells the vendor once, and keeps one open request per card", () => {
    expect(eyesOnCard(asker.id, vault.id.Lugia, NOON)).toMatchObject({ why_not: null, mine: null, items: ["corners", "centering", "surface", "lines", "buy"] });
    expect(eyesOnCard(null, vault.id.Slab, NOON)!.items.slice(0, 2)).toEqual(["slab", "cert"]);
    const id = ask(["corners", "slab"], " Is it\n clean? ");
    expect(ask()).toBe(id);
    ask(["corners"], "", makeUser("Another"));
    expect(alerts(vault.user)).toHaveLength(1);
    expect(getEyes(asker.id, id, NOON)).toMatchObject({ role: "asker", items: ["corners"], question: "Is it clean?", status: "open", can_answer: false });
    expect(eyesWaiting(vault.user.id, show.id, NOON)).toHaveLength(2);
  });
  it("refuses what makes no sense", () => {
    expect(() => ask([], "")).toThrow(/Pick something/);
    expect(() => ask(["corners", "surface", "lines", "buy"])).toThrow(/up to 3/);
    expect(() => ask(["corners"], "x".repeat(141))).toThrow(/140/);
    expect(() => ask(["corners"], "", vault.user)).toThrow(/your own/);
    expect(() => ask(["corners"], "", asker, vault.id.Away)).toThrow(/not at the show/);
    expect(() => ask(["corners"], "", asker, vault.id.Lugia, hour(18))).toThrow(/doors have closed/);
    expect(() => ask(["corners"], "", asker, vault.id.Lugia, hour(12, 3))).toThrow(/while the show is on/);
    setStatus(vault.user.id, vault.id.Lugia, "sold");
    expect(() => ask()).toThrow(/sold/);
    expect(eyesOnCard(vault.user.id, vault.id.Pidgey, NOON)).toBeNull();
  });
  it("has a fair limit, which taking requests back does not get around", () => {
    const names = ["Lugia", "Pidgey", "Abra", "Onix", "Muk", "Jynx", "Ditto"];
    const ids = names.slice(0, MAX_EYES_OPEN).map((n) => ask(["corners"], "", asker, vault.id[n]));
    expect(() => ask(["corners"], "", asker, vault.id.Onix)).toThrow(/waiting for a look/);
    ids.forEach((id) => cancelEyes(asker.id, id));
    names.slice(MAX_EYES_OPEN, MAX_EYES_DAY).forEach((n) => cancelEyes(asker.id, ask(["corners"], "", asker, vault.id[n])));
    expect(() => ask(["corners"], "", asker, vault.id.Ditto)).toThrow(/for one day/);
    expect(ask(["corners"], "", asker, vault.id.Ditto, hour(12, 1))).toBeGreaterThan(0);
  });
});

describe("who is asked", () => {
  it("is somebody who offered and is going to that very booth, without an alert", () => {
    const id = ask(["corners"], "Is it real?");
    expect(walk()).toMatchObject({ on: true, taken: null, offer: { id, how: "at", booth: "C5", items: ["corners"], has_question: true, after_it: false } });
    expect(alerts(looker)).toEqual([]);
    setLooker(looker.id, show.id, false, NOON);
    expect(walk()).toEqual({ on: false, offer: null, taken: null });
  });
  it("is somebody who walks past it or has a stop right next to it, and nobody else", () => {
    ask();
    const [next, far] = [makeUser("Next"), makeUser("Far")];
    const other = vendor("Corner", "A1", ["Mew"]);
    addToWalk(next.id, pulls.id.Magikarp, NOON);
    addToWalk(far.id, other.id.Mew, NOON);
    for (const u of [next, far]) setLooker(u.id, show.id, true, NOON);
    expect(["past", "next"]).toContain(walk(next).offer?.how);
    expect(walk(far).offer).toBeNull();
    // Standing right beside it, with a stop elsewhere to come, does not turn them round.
    expect(getEyes(asker.id, 1, NOON)!.passing).toBe(true);
    expect(() => takeEyes(far.id, 1, NOON)).toThrow(/not open any more/);
    expect(getEyes(far.id, 1, NOON)).toBeNull();
  });
  it("still works after the last stop, from where they stand", () => {
    ask();
    finishStop(looker.id, show.id, vault.reg, NOON);
    expect(walk().offer).toMatchObject({ how: "at" });
  });
  it("never offers people their own request, a card of their own, one of their own booth, or anything with the doors shut", () => {
    ask();
    setLooker(asker.id, show.id, true, NOON);
    addToWalk(asker.id, vault.id.Pidgey, NOON);
    setLooker(vault.user.id, show.id, true, NOON);
    addToWalk(vault.user.id, pulls.id.Magikarp, NOON);
    expect(walk(asker).offer).toBeNull();
    expect(walk(vault.user).offer).toBeNull();
    expect(walk(looker, hour(9)).offer).toBeNull();
    expect(walk(looker, hour(17)).offer).toBeNull();
  });
  it("tells the asker honestly when nobody is passing", () => {
    const id = ask(["corners"], "", asker, vault.id.Abra);
    expect(getEyes(asker.id, id, NOON)!.passing).toBe(true);
    setLooker(looker.id, show.id, false, NOON);
    expect(getEyes(asker.id, id, later(2))!.passing).toBe(false);
    // Offered yesterday and not seen since.
    getDb().prepare("INSERT INTO eyes_lookers (user_id, show_id, day) VALUES (?, ?, ?)").run(looker.id, show.id, plus(-1));
    expect(getEyes(asker.id, id, later(4))!.passing).toBe(false);
    setWalkHere(looker.id, show.id, "A1", later(5));
    expect(getEyes(asker.id, id, later(6))!.passing).toBe(true);
  });
  it("leaves that booth alone for the day after “Not this time”", () => {
    const id = ask();
    ask(["corners"], "", makeUser("Another"), vault.id.Abra);
    passEyes(looker.id, id);
    expect(walk().offer).toBeNull();
  });
  it("works at a show without a map, for the booth itself only", () => {
    getDb().prepare("DELETE FROM show_maps").run();
    ask();
    expect(walk().offer).toMatchObject({ how: "at" });
    const next = makeUser("Next");
    addToWalk(next.id, pulls.id.Magikarp, NOON);
    setLooker(next.id, show.id, true, NOON);
    expect(walk(next).offer).toBeNull();
  });
});

describe("looking", () => {
  it("answers, names the two to each other only then, and counts for the looker alone", () => {
    const id = ask(["corners", "surface"], "Would it sit well next to a 9?");
    takeEyes(looker.id, id, NOON);
    expect(getEyes(asker.id, id, NOON)).toMatchObject({ taken: true, answers: [] });
    expect(JSON.stringify([getEyes(looker.id, id, NOON), getEyes(vault.user.id, id, NOON)])).not.toContain("Asa Faraway");
    expect(walk()).toMatchObject({ offer: null, taken: { id, name: "Lugia" } });
    expect(() => answerEyes(looker.id, id, { verdicts: { corners: "good" } }, NOON)).toThrow(/scratches/);
    expect(() => answerEyes(looker.id, id, { verdicts: { corners: "good", surface: "lovely" } }, NOON)).toThrow(/scratches/);
    answerEyes(looker.id, id, { verdicts: GOOD, note: "Yes,\nit would." }, NOON);
    const report = getEyes(asker.id, id, NOON)!;
    expect(report).toMatchObject({ status: "answered", answers: [{ role: "looker", name: "Lou Looker", verdicts: GOOD, note: "Yes, it would.", thanked: false }] });
    expect(getEyes(looker.id, id, NOON)!.asker_name).toBe("Asa Faraway");
    const vendorSees = getEyes(vault.user.id, id, NOON)!;
    expect(vendorSees).toMatchObject({ asker_name: null, answers: [{ name: null }] });
    expect(alerts(asker)).toEqual([expect.stringContaining("Lou Looker went to look at Lugia for you")]);
    expect([eyesCount(looker.id), eyesCount(asker.id)]).toEqual([1, 0]);
    expect(() => answerEyes(looker.id, id, { verdicts: GOOD }, NOON)).toThrow(/already/);
    expect(myEyes(looker.id, NOON).looked).toHaveLength(1);
    expect(myEyes(asker.id, NOON).asked).toHaveLength(1);

    thankEyes(asker.id, report.answers[0].id);
    thankEyes(asker.id, report.answers[0].id);
    expect(alerts(looker)).toEqual(["Asa Faraway says thank you for looking at the Lugia."]);
    expect(() => thankEyes(looker.id, report.answers[0].id)).toThrow(/nobody to thank/);
  });
  it("goes to somebody else when the looker gives it back or wanders off, who can still answer until then", () => {
    const id = ask();
    const other = makeUser("Other");
    addToWalk(other.id, vault.id.Pidgey, NOON);
    setLooker(other.id, show.id, true, NOON);
    takeEyes(looker.id, id, NOON);
    expect(walk(other).offer).toBeNull();
    expect(() => takeEyes(other.id, id, NOON)).toThrow(/Somebody else/);
    passEyes(looker.id, id);
    expect(getEyes(looker.id, id, NOON)).toBeNull();
    takeEyes(other.id, id, NOON);
    // Fifteen minutes on it is open again, and still theirs as long as nobody took it.
    expect(getEyes(other.id, id, later(20))).toMatchObject({ taken: false, can_answer: true });
    const third = makeUser("Third");
    addToWalk(third.id, vault.id.Pidgey, NOON);
    setLooker(third.id, show.id, true, NOON);
    takeEyes(third.id, id, later(20));
    expect(() => answerEyes(other.id, id, { verdicts: GOOD }, later(21))).toThrow(/taken this one over/);
    answerEyes(third.id, id, { verdicts: GOOD }, later(21));
  });
  it("tells a rival beforehand that the asker will read it, and the vendor never", () => {
    addToWalk(looker.id, vault.id.Lugia, NOON);
    const id = ask();
    expect(walk().offer).toMatchObject({ after_it: true });
    takeEyes(looker.id, id, NOON);
    expect(getEyes(looker.id, id, NOON)!.after_it).toBe(true);
    answerEyes(looker.id, id, { verdicts: GOOD }, NOON);
    expect(getEyes(asker.id, id, NOON)!.answers[0].after_it).toBe(true);
    const vendorSees = getEyes(vault.user.id, id, NOON)!;
    expect([vendorSees.after_it, vendorSees.answers[0].after_it]).toEqual([false, false]);
  });
  it("lets the vendor answer as well, before or after, without a looker reading it", () => {
    const id = ask();
    answerEyes(vault.user.id, id, { verdicts: { corners: "good", surface: "good" }, note: "Mint!" }, NOON);
    expect(eyesWaiting(vault.user.id, show.id, NOON)).toEqual([]);
    expect(walk().offer?.id).toBe(id);
    takeEyes(looker.id, id, NOON);
    expect(getEyes(looker.id, id, NOON)!.answers).toEqual([]);
    answerEyes(looker.id, id, { verdicts: GOOD }, NOON);
    expect(getEyes(asker.id, id, NOON)!.answers.map((a) => [a.role, a.name])).toEqual([["looker", "Lou Looker"], ["vendor", "Vault"]]);
    expect(eyesCount(vault.user.id)).toBe(0);
    const second = ask(["corners"], "", asker, vault.id.Pidgey);
    takeEyes(looker.id, second, NOON);
    answerEyes(looker.id, second, { verdicts: { corners: "bad" } }, NOON);
    answerEyes(vault.user.id, second, { verdicts: { corners: "good" } }, NOON);
    expect(getEyes(asker.id, second, NOON)!.answers).toHaveLength(2);
  });
});

describe("how it ends", () => {
  it.each([
    ["sold", () => void setStatus(vault.user.id, vault.id.Lugia, "sold"), /it was sold/],
    ["taken home", () => void setLocation(vault.user.id, vault.id.Lugia, "off_site"), /no longer at the booth/],
    ["taken out of the case", () => removeFromCase(vault.user.id, vault.id.Lugia), /no longer in that case/],
    ["gone with its vendor", () => leaveShow(vault.user.id, show.id), /no longer in that case/],
  ])("when the card is %s, both hear it and nobody can answer", (_, act, text) => {
    const id = ask();
    takeEyes(looker.id, id, NOON);
    act();
    // Real time decides whether somebody is on their way, so only the asker's alert is certain here.
    expect(alerts(asker)).toEqual([expect.stringMatching(text)]);
    expect(getEyes(asker.id, id, NOON)).toMatchObject({ status: "gone", title: "Lugia" });
    expect(() => answerEyes(looker.id, id, { verdicts: GOOD }, NOON)).toThrow(/gone in the meantime/);
  });
  it("when the asker takes it back", () => {
    const id = ask();
    expect(() => cancelEyes(looker.id, id)).toThrow(/not yours/);
    cancelEyes(asker.id, id);
    expect(alerts(asker)).toEqual([]);
    expect(walk().offer).toBeNull();
    expect(() => takeEyes(looker.id, id, NOON)).toThrow(/no longer need/);
  });
  it("when the doors close, except for somebody who is standing there", () => {
    const [a, b] = [ask(), ask(["corners"], "", asker, vault.id.Abra)];
    takeEyes(looker.id, a, hour(16));
    const last = later(55, hour(16));
    getDb().prepare("UPDATE eyes_requests SET taken_at = ? WHERE id = ?").run(last.toISOString(), a);
    tidyEyes(later(5, last));
    expect(getEyes(asker.id, b, later(5, last))!.status).toBe("closed");
    expect(alerts(asker)).toEqual([expect.stringMatching(/closed before anybody could look at Abra/)]);
    answerEyes(looker.id, a, { verdicts: GOOD }, later(6, last));
    expect(getEyes(asker.id, a, later(6, last))!.status).toBe("answered");
    // The next morning is another day.
    const c = ask(["corners"], "", asker, vault.id.Muk);
    expect(getEyes(asker.id, c, hour(12, 1))!.status).toBe("closed");
  });
  it("when the vendor would rather not, for one card or for all of them", () => {
    const id = ask();
    expect(() => setCardEyes(looker.id, vault.id.Lugia, false)).toThrow(/not in your case/);
    setCardEyes(vault.user.id, vault.id.Lugia, false);
    expect(getEyes(asker.id, id, NOON)!.status).toBe("declined");
    expect(alerts(asker)).toEqual([expect.stringMatching(/Vault would rather not/)]);
    expect(() => ask()).toThrow(/rather not/);
    expect(vendorEyes(vault.user.id, show.id, NOON)).toMatchObject({ all_off: false, cards_off: [{ show_card_id: vault.id.Lugia }] });
    const other = ask(["corners"], "", asker, vault.id.Abra);
    setCaseEyes(vault.user.id, show.id, false);
    expect(getEyes(asker.id, other, NOON)!.status).toBe("declined");
    expect(eyesOnCard(asker.id, vault.id.Muk, NOON)!.why_not).toMatch(/rather not/);
    setCaseEyes(vault.user.id, show.id, true);
    setCardEyes(vault.user.id, vault.id.Lugia, true);
    expect(ask()).toBeGreaterThan(other);
    expect(() => vendorEyes(looker.id, show.id, NOON)).toThrow(/not a vendor/);
  });
});

describe("pictures", () => {
  const stored = () => getDb().prepare("SELECT COUNT(*) AS n FROM eyes_photos").get() as { n: number };

  it("are for the asker, the looker and the vendor, without what the phone wrote in them", () => {
    const id = seen([fakeJpeg({ extra: exif }), fakeWebp()]);
    const { photos } = getEyes(asker.id, id, NOON)!.answers[0];
    expect(photos).toHaveLength(2);
    for (const u of [asker, looker, vault.user]) {
      expect(getEyesPhoto(u.id, photos[0].id, NOON)).toMatchObject({ type: "image/jpeg" });
      expect([...getEyesPhoto(u.id, photos[0].id, NOON)!.bytes]).toEqual([...fakeJpeg()]);
      expect([...getEyesPhoto(u.id, photos[1].id, NOON)!.bytes]).toEqual([...fakeWebp()]);
    }
    for (const u of [organizer, pulls.user, makeUser("Stranger")]) expect(getEyesPhoto(u.id, photos[0].id, NOON)).toBeNull();
  });
  it("are gone after 14 days, and refused from that moment even if nobody has cleaned up", () => {
    const id = seen([fakeJpeg()]);
    const [photo] = getEyes(asker.id, id, NOON)!.answers[0].photos;
    const [before, after] = [later(14 * 1440 - 1), later(14 * 1440 + 1)];
    expect(getEyesPhoto(asker.id, photo.id, before)).not.toBeNull();
    expect(getEyesPhoto(asker.id, photo.id, after)).toBeNull();
    expect(getEyes(asker.id, id, after)!.answers[0]).toMatchObject({ photos: [], photo_count: 1, note: "Lovely card." });
    tidyEyes(before);
    expect(stored().n).toBe(1);
    tidyEyes(after);
    expect(stored().n).toBe(0);
  });
  it("cannot fill the disk, and a bad one stops the whole answer", () => {
    const id = ask();
    takeEyes(looker.id, id, NOON);
    const send = (photos: Uint8Array[]) => answerEyes(looker.id, id, { verdicts: GOOD, photos }, NOON);
    expect(() => send(Array(4).fill(fakeJpeg()))).toThrow(/Up to 3/);
    expect(() => send([fakeJpeg(), new Uint8Array([1, 2, 3])])).toThrow(/JPEG or WebP/);
    const caps = { ...PHOTO_CAPS };
    try {
      PHOTO_CAPS.person = 1;
      expect(() => send([fakeJpeg(), fakeJpeg()])).toThrow(/one person/);
      Object.assign(PHOTO_CAPS, caps, { show: 1 });
      expect(() => send([fakeJpeg(), fakeJpeg()])).toThrow(/no more room/);
      Object.assign(PHOTO_CAPS, caps, { all: 1 });
      expect(() => send([fakeJpeg(), fakeJpeg()])).toThrow(/no more room/);
    } finally { Object.assign(PHOTO_CAPS, caps); }
    expect([stored().n, getEyes(asker.id, id, NOON)!.status]).toEqual([0, "open"]);
    send([]);
  });
  it("leave room for others when made-up accounts and shows pile up", () => {
    const db = getDb(), now = NOON.toISOString();
    const req = ask();
    takeEyes(looker.id, req, NOON);
    const send = (n: number) => answerEyes(looker.id, req, { verdicts: GOOD, photos: Array(n).fill(fakeJpeg()) }, NOON);
    const pile = (by: number, at: number, n: number) => {
      const r = Number(db.prepare("INSERT INTO eyes_requests (show_id, vendor_id, asker_id, name, title, day, created_at, updated_at) VALUES (?, ?, ?, 'x', 'x', ?, ?, ?)").run(at, vault.user.id, asker.id, day, now, now).lastInsertRowid);
      const a = Number(db.prepare("INSERT INTO eyes_answers (request_id, by_id, role, created_at) VALUES (?, ?, 'looker', ?)").run(r, by, now).lastInsertRowid);
      const put = db.prepare("INSERT INTO eyes_photos (answer_id, by_id, show_id, type, width, height, data, created_at) VALUES (?, ?, ?, 'image/jpeg', 1, 1, 'AAAA', ?)");
      for (let i = 0; i < n; i++) put.run(a, by, at, now);
    };
    const old = (u: User) => db.prepare("UPDATE users SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(u.id);
    // Everybody signed up today. A new account has a few.
    db.prepare("UPDATE users SET created_at = ?").run(now);
    pile(looker.id, show.id, PHOTO_CAPS.fresh - 1);
    expect(() => send(2)).toThrow(/first 7 days/);
    old(looker);
    // New accounts fill half of a show's room between them. Then an older one still gets in, a new one does not.
    const fresh = makeNewcomer("Fresh");
    pile(fresh.id, show.id, PHOTO_CAPS.show / 2);
    db.prepare("UPDATE users SET created_at = ? WHERE id = ?").run(now, looker.id);
    db.prepare("DELETE FROM eyes_photos WHERE by_id = ?").run(looker.id);
    expect(() => send(1)).toThrow(/no more room/);
    old(looker);
    // Shows nobody goes to: each gets a tenth of what is left, so there is always something for the next.
    const free = () => PHOTO_CAPS.all - (db.prepare("SELECT COUNT(*) AS n FROM eyes_photos").get() as { n: number }).n;
    db.prepare("DELETE FROM eyes_photos").run();
    // Listed over some days: five a day is the most (./shows).
    for (let i = 0; i < 12; i++) db.prepare("UPDATE shows SET created_at = '2020-01-01T00:00:00.000Z'").run(), pile(fresh.id, createShow(fresh.id, { name: `Fake ${i}`, starts_on: day }).id, Math.floor(Math.min(PHOTO_CAPS.show, free() / 10)));
    expect(free()).toBeGreaterThan(700);
    send(3);
  });
  it("stay well under the row limit at their largest", () => {
    seen([fakeJpeg({ pad: 200_000 })]);
    expect((getDb().prepare("SELECT length(data) AS n FROM eyes_photos").get() as { n: number }).n).toBeLessThan(300_000);
  });
});

describe("reporting", () => {
  it("hides an answer and its pictures from everybody at once", () => {
    const id = seen([fakeJpeg()]);
    const [a] = getEyes(asker.id, id, NOON)!.answers;
    expect(() => reportEyes(looker.id, id, a.id)).toThrow(/your own/);
    expect(() => reportEyes(organizer.id, id, a.id)).toThrow(/not here/);
    reportEyes(asker.id, id, a.id);
    for (const u of [asker, looker, vault.user]) {
      expect(getEyes(u.id, id, NOON)!.answers[0]).toMatchObject({ hidden: true, note: "", photos: [], verdicts: {}, photo_count: 0 });
      expect(getEyesPhoto(u.id, a.photos[0].id, NOON)).toBeNull();
    }
    expect(eyesCount(looker.id)).toBe(0);
    expect(() => thankEyes(asker.id, a.id)).toThrow();
  });
  it("by the vendor of the card takes the words and pictures, not what was ticked, and never stops the looker", () => {
    const id = seen([fakeJpeg()]);
    const [a] = getEyes(asker.id, id, NOON)!.answers;
    reportEyes(vault.user.id, id, a.id);
    for (const u of [asker, looker, vault.user]) {
      expect(getEyes(u.id, id, NOON)!.answers[0]).toMatchObject({ hidden: false, trimmed: true, note: "", photos: [], photo_count: 0, verdicts: GOOD });
      expect(getEyesPhoto(u.id, a.photos[0].id, NOON)).toBeNull();
    }
    expect([eyesCount(looker.id), myEyes(asker.id, NOON).asked[0].answers]).toEqual([1, 1]);
    // Another vendor does the same.
    addToWalk(looker.id, pulls.id.Magikarp, NOON);
    const other = ask(["corners"], "", asker, pulls.id.Magikarp);
    takeEyes(looker.id, other, NOON);
    answerEyes(looker.id, other, { verdicts: { corners: "soso" } }, NOON);
    reportEyes(pulls.user.id, other, getEyes(asker.id, other, NOON)!.answers[0].id);
    expect(() => takeEyes(looker.id, ask(["corners"], "", asker, vault.id.Pidgey), NOON)).not.toThrow();
    // What is left can be reported by the person who asked, and then all of it is gone.
    reportEyes(asker.id, id, a.id);
    expect(getEyes(asker.id, id, NOON)!.answers[0]).toMatchObject({ hidden: true, trimmed: false, verdicts: {} });
    reportEyes(vault.user.id, id, a.id);
    expect(getEyes(asker.id, id, NOON)!.answers[0].hidden).toBe(true);
  });
  it("of two questions by one vendor does not stop the asker", () => {
    reportEyes(vault.user.id, ask([], "Is the back clean?"), null);
    reportEyes(vault.user.id, ask([], "Is the back clean?", asker, vault.id.Pidgey), null);
    expect(() => ask(["corners"], "", asker, pulls.id.Magikarp)).not.toThrow();
  });
  it("takes a question down, and after two of them stops the asker for a while", () => {
    const id = ask([], "Something rude");
    takeEyes(looker.id, id, NOON);
    expect(() => reportEyes(asker.id, id, null, NOON)).toThrow(/your own/);
    reportEyes(looker.id, id, null, NOON);
    expect(getEyes(looker.id, id, NOON)).toMatchObject({ status: "hidden", question: "", can_answer: false });
    expect(alerts(asker)).toEqual([expect.stringMatching(/reported/)]);
    const second = ask(["corners"], "Rude again");
    takeEyes(looker.id, second, NOON);
    answerEyes(looker.id, second, { verdicts: GOOD }, NOON);
    reportEyes(vault.user.id, second, null, NOON);
    expect(getEyes(vault.user.id, second, NOON)).toMatchObject({ status: "answered", question: "" });
    expect(() => ask(["corners"], "", asker, vault.id.Abra)).toThrow(/reported/);
  });
  it("asks somebody no more once two different people have reported what they wrote", () => {
    ask(["corners"], "", makeUser("Third"), vault.id.Muk);
    getDb().prepare("UPDATE eyes_requests SET status = 'cancelled'").run();
    const add = (by: number, n: number) => {
      const id = ask(["corners"], "", makeUser(`Asker ${n}`), vault.id.Abra);
      getDb().prepare("INSERT INTO eyes_answers (request_id, by_id, role, hidden_by, created_at) VALUES (?, ?, 'looker', ?, ?)").run(id, looker.id, by, NOON.toISOString());
      getDb().prepare("UPDATE eyes_requests SET status = 'answered' WHERE id = ?").run(id);
    };
    add(organizer.id, 1);
    add(organizer.id, 2);
    ask();
    expect(walk().offer).not.toBeNull();
    add(pulls.user.id, 3);
    expect(walk().offer).toBeNull();
  });
});
