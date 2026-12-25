// "Get back in", attacked: whoever has a photo of the code, half of what it takes, the wrong moment, or an account that is not theirs.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import { ALPHABET, readFragment } from "@/lib/ways-in/words";
import {
  MAX_WRONG_ADDRESS, MAX_WRONG_BUSY, MAX_WRONG_EMAIL, MAX_WRONG_HERE, answerPhone, askWithPhone, changePassword, claimDesk, createSession, createUser, deleteAccount, deleteSession, findLockedOut, getDesk, hasSpareKey, knownBrowser, listNotifications,
  lookPhoneCode, lookWayBack, makeSpareKey, makeWayBack, offerSpareKey, passSpareLine, wantsSpareLine, otherDevices, pauseOf, phoneNow, redeemPhone, resetWithKey, resetWithLink, showPhoneCode, signInFrom, signOutOthers, userFromToken,
} from "./index";
import { MAX_WRONG_OWN } from "./own-password";
import { siteContact } from "@/lib/ways-in/contact";
import { freshDb, makeUser } from "./testkit";
import { PHONE_CODE_OFF, PHONE_CODE_USED, PHONE_NO } from "./ways-in";

const T = Date.parse("2027-03-05T08:00:00Z"), MIN = 60_000, HOME = { address: "198.51.100.4" }, HALL = { address: "203.0.113.7" };
const CLAIM = "a".repeat(48), OTHER = "b".repeat(48), KEY = "0123456789abcdef0123456789abcdef";
let dana: User, mallory: User, phone: string;
const count = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const alerts = (u: User) => listNotifications(u.id).map((n) => n.text);
/** Everything that is stored, as text. */
const stored = () => ["account_keys", "phone_codes", "sign_in_tries", "desk_log", "notifications", "users", "app_secrets"].map((t) => JSON.stringify(getDb().prepare(`SELECT * FROM ${t}`).all())).join();
const canSignIn = (password: string, u = dana) => { try { return signInFrom(u.email, password, HOME, Date.now()).id === u.id; } catch { return false; } };

beforeEach(() => {
  vi.useFakeTimers({ now: T, toFake: ["Date"] });
  freshDb();
  dana = makeUser("Dana"); mallory = makeUser("Mallory");
  phone = createSession(dana.id).token;
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("use another phone", () => {
  const letIn = () => { const { code } = showPhoneCode(dana.id, phone), { number } = askWithPhone(code, CLAIM); answerPhone(dana.id, phone, number); return redeemPhone(CLAIM); };
  it("lets one phone in after a number from its screen was typed on the first, and tells the person", () => {
    const { code } = showPhoneCode(dana.id, phone);
    expect(code).toMatch(new RegExp(`^[${ALPHABET}]{8}$`));
    expect(lookPhoneCode(` ${code.slice(0, 4).toLowerCase()} - ${code.slice(4)} `)).toBe("Dana");
    expect(phoneNow(dana.id, phone).state).toBe("open");
    const { number } = askWithPhone(code, CLAIM);
    expect(number).toMatch(/^[1-9]\d$/);
    expect(redeemPhone(CLAIM)).toBeNull();
    // The first phone is told that somebody asks, and not the number.
    expect(phoneNow(dana.id, phone)).toEqual({ state: "asked", left: 2 * MIN });
    answerPhone(dana.id, phone, ` ${number[0]} ${number[1]} `);
    expect(redeemPhone(CLAIM)).toBe(dana.id);
    expect(phoneNow(dana.id, phone).state).toBe("done");
    expect(alerts(dana)[0]).toMatch(/Another device was signed in/);
  });
  it("works once", () => {
    letIn();
    expect(() => redeemPhone(CLAIM)).toThrow(PHONE_NO);
  });
  it("is not used up by looking, however often, and nothing is written", () => {
    const { code } = showPhoneCode(dana.id, phone), before = stored();
    for (let i = 0; i < 20; i++) lookPhoneCode(code);
    expect(stored()).toBe(before);
    expect(askWithPhone(code, CLAIM).name).toBe("Dana");
  });
  it("goes to the first of two devices with one code, and the second hears that somebody was faster", () => {
    const { code } = showPhoneCode(dana.id, phone), thief = askWithPhone(code, OTHER);
    expect(() => lookPhoneCode(code)).toThrow(PHONE_CODE_USED);
    expect(() => askWithPhone(code, CLAIM)).toThrow(PHONE_CODE_USED);
    // Asking again after a lost answer is the same as once.
    expect(askWithPhone(code, OTHER).number).toBe(thief.number);
    // The person's own phone shows no number, so they say no.
    answerPhone(dana.id, phone, "");
    expect(() => redeemPhone(OTHER)).toThrow(PHONE_NO);
    expect(() => askWithPhone(code, OTHER)).toThrow(PHONE_CODE_OFF);
  });
  it("ends with one wrong number: a yes without looking lets nobody in", () => {
    const { code } = showPhoneCode(dana.id, phone), { number } = askWithPhone(code, OTHER);
    expect(() => answerPhone(dana.id, phone, number === "47" ? "48" : "47")).toThrow(/Nobody was let in/);
    expect(() => answerPhone(dana.id, phone, number)).toThrow(/Nobody was let in/);
    expect(() => redeemPhone(OTHER)).toThrow(PHONE_NO);
  });
  it("can't be answered before anybody asked, by somebody else, or from another device of the person", () => {
    const { code } = showPhoneCode(dana.id, phone), hers = createSession(mallory.id).token, second = createSession(dana.id).token;
    for (let i = 10; i < 13; i++) expect(() => answerPhone(mallory.id, hers, String(i))).toThrow();
    const { number } = askWithPhone(code, OTHER);
    expect(() => answerPhone(mallory.id, hers, number)).toThrow();
    expect(() => answerPhone(mallory.id, phone, number)).toThrow();
    expect(() => answerPhone(dana.id, second, number)).toThrow();
    expect(redeemPhone(OTHER)).toBeNull();
    expect(phoneNow(mallory.id, phone).state).toBe("none");
    expect(() => showPhoneCode(mallory.id, phone)).toThrow(/signed out/);
  });
  it("lasts two minutes, and two more once a phone has asked", () => {
    const { code } = showPhoneCode(dana.id, phone);
    vi.setSystemTime(T + 2 * MIN - 1);
    const { number } = askWithPhone(code, CLAIM);
    vi.setSystemTime(T + 4 * MIN - 2);
    answerPhone(dana.id, phone, number);
    vi.setSystemTime(T + 4 * MIN);
    expect(() => redeemPhone(CLAIM)).toThrow(PHONE_NO);
    const late = showPhoneCode(dana.id, phone).code;
    vi.setSystemTime(T + 6 * MIN);
    expect(() => lookPhoneCode(late)).toThrow(PHONE_CODE_OFF);
    expect(() => askWithPhone(late, CLAIM)).toThrow(PHONE_CODE_OFF);
  });
  it("is worth nothing once the device that showed it is signed out, even after its yes", () => {
    const { code } = showPhoneCode(dana.id, phone), { number } = askWithPhone(code, OTHER);
    answerPhone(dana.id, phone, number);
    deleteSession(phone);
    expect(() => redeemPhone(OTHER)).toThrow(PHONE_NO);
    expect(count("phone_codes")).toBe(0);
    // Nor when its session has run out without anybody looking.
    const old = createSession(dana.id, 1 / 1440).token, shown = showPhoneCode(dana.id, old).code;
    vi.setSystemTime(T + MIN + 1);
    expect(() => lookPhoneCode(shown)).toThrow(PHONE_CODE_OFF);
  });
  it("ends with a new password and with “Sign out my other devices”, on this device and on others", () => {
    const second = createSession(dana.id).token, a = showPhoneCode(dana.id, phone).code, b = showPhoneCode(dana.id, second).code;
    signOutOthers(dana.id, phone);
    for (const code of [a, b]) expect(() => lookPhoneCode(code)).toThrow(PHONE_CODE_OFF);
    const { number } = askWithPhone(showPhoneCode(dana.id, phone).code, OTHER);
    answerPhone(dana.id, phone, number);
    changePassword(dana.id, phone, "password1", "brand-new-one");
    expect(() => redeemPhone(OTHER)).toThrow(PHONE_NO);
  });
  it("replaces its own older code, and says one thing about every code that does not work", () => {
    const first = showPhoneCode(dana.id, phone).code; showPhoneCode(dana.id, phone);
    for (const code of [first, "K7Q4XM9P", "", "K7Q4", "K7Q4XM9PX", "' OR 1=1 --"]) expect(() => lookPhoneCode(code), code).toThrow(PHONE_CODE_OFF);
    for (const claim of ["", "short", "Z".repeat(48)]) expect(() => redeemPhone(claim)).toThrow();
    expect(count("phone_codes")).toBe(1);
  });
  it("keeps no code, number of the other phone or key in a readable form", () => {
    const { code } = showPhoneCode(dana.id, phone), key = makeSpareKey(dana.id, "password1");
    askWithPhone(code, CLAIM);
    for (const secret of [code, CLAIM, key]) expect(stored()).not.toContain(secret);
  });
  it("leaves a pause a pause, and is not there for an account that is gone", () => {
    getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', 'Hm', 'x')").run(dana.id);
    expect(letIn()).toBe(dana.id);
    expect(pauseOf(dana.id)?.note).toBe("Hm");
    showPhoneCode(dana.id, phone);
    deleteAccount(dana.id, "password1");
    expect(count("phone_codes") + count("account_keys")).toBe(0);
  });
});

describe("the spare key", () => {
  it("sets a new password once, ends every session and their ringing phones, and brings a new key", () => {
    const key = makeSpareKey(dana.id, "password1");
    getDb().prepare("INSERT INTO push_devices (session, user_id, endpoint, p256dh, auth, mark, site) VALUES (?, ?, 'e', 'p', 'a', 'm', 's')").run(phone, dana.id);
    const next = resetWithKey(` ${dana.email.toUpperCase()} `, key.toLowerCase().replace(/(.{4})/g, "$1-"), "brand-new-one", HOME);
    expect(next.userId).toBe(dana.id);
    expect([userFromToken(phone), count("push_devices"), canSignIn("password1"), canSignIn("brand-new-one")]).toEqual([null, 0, false, true]);
    expect(alerts(dana)[0]).toMatch(/^Somebody signed in with your spare key/);
    expect(() => resetWithKey(dana.email, key, "another-one-1", HOME)).toThrow("do not go together");
    expect(resetWithKey(dana.email, next.key, "another-one-1", HOME).userId).toBe(dana.id);
  });
  it("says the same for a wrong key, no key, a key of somebody else, a demo account and an email nobody has", () => {
    const key = makeSpareKey(dana.id, "password1");
    createUser({ email: "fan@showswap.test", name: "Fan", password: "password1" });
    const said = [[dana.email, "K7Q4 XM9P K7Q4 XM9P"], [mallory.email, "K7Q4XM9PK7Q4XM9P"], [mallory.email, key], ["fan@showswap.test", key], ["nobody@example.com", key], [dana.email, ""]]
      .map(([email, k]) => { try { resetWithKey(email, k, "brand-new-one", HOME); return "in"; } catch (e) { return (e as Error).message; } });
    expect(new Set(said)).toEqual(new Set(["That email and spare key do not go together"]));
    expect(canSignIn("password1")).toBe(true);
  });
  it("does the slow work only for whoever has it right, so the time says nothing about an email", () => {
    makeSpareKey(dana.id, "password1");
    const time = (email: string) => { const t = process.hrtime.bigint(); for (let i = 0; i < 6; i++) try { resetWithKey(email, "K7Q4XM9PK7Q4XM9P", "brand-new-one", { address: `192.0.2.${i}` }); } catch {} return Number(process.hrtime.bigint() - t) / 1e6; };
    time("warm@up.com");
    // One scrypt takes some 40 ms. Six wrong keys together stay far below one each.
    for (const email of [dana.email, mallory.email, "nobody@example.com"]) expect(time(email), email).toBeLessThan(120);
  });
  it("is limited like the password, apart from it, and a wrong one stays counted", () => {
    const key = makeSpareKey(dana.id, "password1"), wrong = (from: { address: string; known?: string }, n: number) => { for (let i = 0; i < n; i++) expect(() => resetWithKey(dana.email, "K7Q4XM9PK7Q4XM9P", "brand-new-one", from)).toThrow("go together"); };
    // Out of passwords is not out of keys.
    for (let i = 0; i < MAX_WRONG_HERE; i++) expect(() => signInFrom(dana.email, "nope", HALL)).toThrow("Wrong");
    wrong(HALL, MAX_WRONG_HERE);
    expect(() => resetWithKey(dana.email, key, "brand-new-one", HALL)).toThrow("Too many wrong spare keys for this email just now. Try again in 10 minutes");
    getDb().prepare("UPDATE sign_in_tries SET wrong = ? WHERE bucket LIKE 'from:%'").run(MAX_WRONG_ADDRESS);
    expect(() => resetWithKey("nobody@example.com", "x", "brand-new-one", HALL)).toThrow("go together");
    for (let i = 1; i < MAX_WRONG_BUSY; i++) expect(() => resetWithKey("nobody@example.com", "x", "brand-new-one", HALL)).toThrow("go together");
    expect(() => resetWithKey("nobody@example.com", "x", "brand-new-one", HALL)).toThrow("Too many");
    getDb().prepare("UPDATE sign_in_tries SET wrong = ? WHERE bucket LIKE 'email:%'").run(MAX_WRONG_EMAIL);
    expect(() => resetWithKey(dana.email, key, "brand-new-one", HOME)).toThrow("Too many");
    expect(resetWithKey(dana.email, key, "brand-new-one", { ...HOME, known: knownBrowser(dana.id) }).userId).toBe(dana.id);
  });
  it("is not used up by a password that is too short", () => {
    const key = makeSpareKey(dana.id, "password1");
    expect(() => resetWithKey(dana.email, key, "short", HOME)).toThrow(/at least 8/);
    expect(resetWithKey(dana.email, key, "brand-new-one", HOME).userId).toBe(dana.id);
  });
  it("takes the password to make, a few tries at most, and a second one ends the first", () => {
    expect(() => makeSpareKey(dana.id, "nope")).toThrow("not your password");
    const first = makeSpareKey(dana.id, "password1"), second = makeSpareKey(dana.id, "password1");
    expect(alerts(dana)[0]).toMatch(/The one before does not work/);
    expect(() => resetWithKey(dana.email, first, "brand-new-one", HOME)).toThrow();
    expect(resetWithKey(dana.email, second, "brand-new-one", HOME).userId).toBe(dana.id);
    for (let i = 0; i < MAX_WRONG_OWN; i++) try { makeSpareKey(mallory.id, "nope"); } catch {}
    expect(() => makeSpareKey(mallory.id, "password1")).toThrow("Too many wrong passwords");
  });
  it("is offered once in a life, days before a show, and to nobody who has one", () => {
    const show = (starts_on: string) => ({ starts_on, timezone: "UTC" });
    for (const day of ["2027-03-04", "2027-03-05", "2027-03-06"]) expect(offerSpareKey(dana.id, show(day)), day).toBe(false);
    expect([offerSpareKey(dana.id, show("2027-03-07")), offerSpareKey(dana.id, show("2027-04-07"))]).toEqual([true, false]);
    expect(alerts(dana)).toHaveLength(1);
    makeSpareKey(mallory.id, "password1");
    expect(offerSpareKey(mallory.id, show("2027-04-07"))).toBe(false);
  });
  it("stands on the start page until they have one or said Not now, and then never again", () => {
    const show = { starts_on: "2027-04-07", timezone: "UTC" };
    expect([wantsSpareLine(dana.id), wantsSpareLine(mallory.id)]).toEqual([true, true]);
    offerSpareKey(dana.id, show);
    expect(wantsSpareLine(dana.id)).toBe(true);
    passSpareLine(dana.id); passSpareLine(dana.id);
    makeSpareKey(mallory.id, "password1");
    expect([wantsSpareLine(dana.id), wantsSpareLine(mallory.id)]).toEqual([false, false]);
    makeSpareKey(dana.id, "password1");
    expect(wantsSpareLine(dana.id)).toBe(false);
    expect(alerts(dana).filter((t) => t.startsWith("Lost phone"))).toHaveLength(1);
  });
});

describe("a new password", () => {
  it("takes the old one, ends the others and what waits, and leaves this device in", () => {
    const other = createSession(dana.id).token, hers = createSession(mallory.id).token, key = makeSpareKey(dana.id, "password1");
    expect(() => changePassword(dana.id, phone, "nope", "brand-new-one")).toThrow("not your password");
    expect(() => changePassword(dana.id, phone, "password1", "short")).toThrow(/at least 8/);
    expect(userFromToken(other)?.id).toBe(dana.id);
    const next = changePassword(dana.id, phone, "password1", "brand-new-one");
    expect([userFromToken(phone)?.id, userFromToken(other), userFromToken(hers)?.id]).toEqual([dana.id, null, mallory.id]);
    expect(() => resetWithKey(dana.email, key, "another-one-1", HOME)).toThrow();
    expect(resetWithKey(dana.email, next, "another-one-1", HOME).userId).toBe(dana.id);
    // Nobody gets a key they never asked for.
    expect(changePassword(mallory.id, hers, "password1", "brand-new-one")).toBe("");
    expect(hasSpareKey(mallory.id)).toBe("");
  });
  it("signs out the others without a new password too", () => {
    createSession(dana.id); createSession(dana.id); createSession(dana.id, -1);
    expect(otherDevices(dana.id, phone)).toBe(2);
    expect(signOutOthers(dana.id, phone)).toBe(2);
    expect([otherDevices(dana.id, phone), userFromToken(phone)?.id]).toEqual([0, dana.id]);
  });
});

describe("a link from the owner of the site", () => {
  let boss: User;
  beforeEach(() => {
    boss = createUser({ email: "boss@example.com", name: "Boss", password: "password1" });
    vi.stubEnv("SHOWSWAP_OWNERS", `boss@example.com=${KEY},co@example.com=${KEY}`);
    claimDesk(boss.id, KEY);
  });
  it("sets a new password once, is written in the log, and the person hears of both", () => {
    expect(findLockedOut(boss.id, ` ${dana.email.toUpperCase()}`)).toMatchObject({ name: "Dana", paused: false, tables: [] });
    const link = makeWayBack(boss.id, dana.email, "password1");
    expect(alerts(dana)[0]).toMatch(/made a link to get back into your account/);
    for (let i = 0; i < 5; i++) expect(lookWayBack(link)).toBe("Dana");
    expect(readFragment(`#${link}`)).toEqual({ link });
    const { userId, key } = resetWithLink(link, "brand-new-one");
    expect([userId, userFromToken(phone), canSignIn("brand-new-one")]).toEqual([dana.id, null, true]);
    expect(resetWithKey(dana.email, key, "another-one-1", HOME).userId).toBe(dana.id);
    expect(alerts(dana)[1]).toMatch(/with the link that the people who run ShowSwap made/);
    expect(() => resetWithLink(link, "evil-password")).toThrow("does not work any more");
    expect(getDesk(boss.id).log.map((l) => l.action)).toEqual(["back-in", "link", "claimed"]);
    expect(stored()).not.toContain(link);
  });
  it("is only for the owner, with their own password, and never for a demo account, an owner or nobody", () => {
    expect(() => makeWayBack(mallory.id, dana.email, "password1")).toThrow("Not found");
    expect(() => findLockedOut(mallory.id, dana.email)).toThrow("Not found");
    expect(() => makeWayBack(boss.id, dana.email, "nope")).toThrow("not your password");
    const co = createUser({ email: "co@example.com", name: "Co", password: "password1" });
    claimDesk(co.id, KEY); createUser({ email: "fan@showswap.test", name: "Fan", password: "password1" });
    for (const email of ["co@example.com", "boss@example.com", "fan@showswap.test", "nobody@example.com"]) expect(() => makeWayBack(boss.id, email, "password1"), email).toThrow();
    expect(count("account_keys")).toBe(0);
  });
  it("ends after an hour, with the next one, when its owner is none any more, and when the person says so", () => {
    const first = makeWayBack(boss.id, dana.email, "password1"), second = makeWayBack(boss.id, dana.email, "password1");
    expect(() => lookWayBack(first)).toThrow();
    vi.stubEnv("SHOWSWAP_OWNERS", ""); expect(() => lookWayBack(second)).toThrow(); vi.stubEnv("SHOWSWAP_OWNERS", `boss@example.com=${KEY}`);
    expect(lookWayBack(second)).toBe("Dana");
    signOutOthers(dana.id, phone);
    expect(() => resetWithLink(second, "brand-new-one")).toThrow("does not work any more");
    const third = makeWayBack(boss.id, dana.email, "password1");
    vi.setSystemTime(T + 60 * MIN);
    expect(() => lookWayBack(third)).toThrow();
  });
  it("and the spare key at the same moment: whichever comes first ends the other", () => {
    const link = makeWayBack(boss.id, dana.email, "password1"), key = makeSpareKey(dana.id, "password1");
    resetWithKey(dana.email, key, "first-one-1", HOME);
    expect(() => resetWithLink(link, "second-one-1")).toThrow("does not work any more");
    const key2 = makeSpareKey(dana.id, "first-one-1"), link2 = makeWayBack(boss.id, dana.email, "password1");
    resetWithLink(link2, "third-one-1");
    expect(() => resetWithKey(dana.email, key2, "fourth-one-1", HOME)).toThrow();
    expect(canSignIn("third-one-1")).toBe(true);
  });
  it("leaves a pause a pause", () => {
    getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', 'x')").run(dana.id);
    expect(findLockedOut(boss.id, dana.email).paused).toBe(true);
    resetWithLink(makeWayBack(boss.id, dana.email, "password1"), "brand-new-one");
    expect(pauseOf(dana.id)).not.toBeNull();
  });
});

describe("a demo account", () => {
  it("can't be changed, passed on, locked or given a key by anybody who shares it", () => {
    const fan = createUser({ email: "fan@showswap.test", name: "Fan", password: "password1" }), a = createSession(fan.id).token, b = createSession(fan.id).token;
    for (const go of [() => showPhoneCode(fan.id, a), () => answerPhone(fan.id, a, "12"), () => makeSpareKey(fan.id, "password1"), () => changePassword(fan.id, a, "password1", "brand-new-one"), () => signOutOthers(fan.id, a)]) expect(go).toThrow(/demo account that visitors share/);
    expect(offerSpareKey(fan.id, { starts_on: "2028-01-01", timezone: "UTC" })).toBe(false);
    expect([userFromToken(b)?.id, canSignIn("password1", fan), count("account_keys"), alerts(fan).length]).toEqual([fan.id, true, 0, 0]);
  });
});

it("says whom to ask only when the owner has said it", () => {
  expect([siteContact(undefined), siteContact("  "), siteContact(" Ren,\n 555 0100 ")]).toEqual(["", "", "Ren, 555 0100"]);
});
it("is found behind the # and nowhere else", () => {
  expect([readFragment("#k7q4xm9p"), readFragment("#K7Q4%20"), readFragment(""), readFragment("#devices")]).toEqual([{ phone: "K7Q4XM9P" }, null, null, null]);
});
it("the desk is only reached through atDesk(), which asks how this browser got in", () => {
  const src = join(process.cwd(), "src/app"), files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes(".test.") ? [join(d, e.name)] : []));
  const using = files(src).filter((f) => /\b(isOwner|getDesk|getDeskPhoto|undoDecision|pausePerson|unpausePerson|countWaiting|makeWayBack|findLockedOut)\b/.test(readFileSync(f, "utf8")));
  expect(using.length).toBeGreaterThan(4);
  for (const f of using) expect(readFileSync(f, "utf8"), f).toContain("atDesk");
});
