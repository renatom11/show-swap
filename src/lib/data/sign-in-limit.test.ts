import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import {
  AuthError, MAX_SIGN_UPS, MAX_WRONG_ADDRESS, MAX_WRONG_BUSY, MAX_WRONG_DEMO, MAX_WRONG_EMAIL, MAX_WRONG_HERE, createUser, knownBrowser, signInFrom, signUpFrom, type From,
} from "@/lib/data";
import { freshDb } from "./testkit";

const HALL = "203.0.113.7", HOME = "198.51.100.4";
const T = Date.parse("2027-03-05T15:00:00Z");
const MIN = 60_000;
let owner: User;
beforeEach(() => {
  freshDb();
  owner = createUser({ email: "owner@example.com", name: "Owner", password: "password1" });
});
afterEach(() => vi.unstubAllEnvs());

const at = (address: string | null, known?: string): From => ({ address, known });
const wrong = (n: number, from: From, now = T, email = owner.email) => {
  for (let i = 0; i < n; i++) expect(() => signInFrom(email, "nope-nope", from, now)).toThrow("Wrong email or password");
};
const right = (from: From, now = T, email = owner.email) => signInFrom(email, "password1", from, now).id;
const setCount = (kind: string, n: number) => getDb().prepare("UPDATE sign_in_tries SET wrong = ? WHERE bucket LIKE ?").run(n, `${kind}:%`);

describe("guessing at one account", () => {
  it("stops the guesser for ten minutes at most, and nobody else", () => {
    wrong(MAX_WRONG_HERE, at(HALL));
    expect(() => right(at(HALL), T + 1)).toThrow("Try again in 10 minutes");
    expect(() => right(at(HALL), T + 9.5 * MIN)).toThrow("Try again in a minute");
    expect(right(at(HOME))).toBe(owner.id);
    // Trying while waiting does not make the wait longer.
    expect(right(at(HALL), T + 10 * MIN)).toBe(owner.id);
  });
  it("answers the same for an email without an account", () => {
    wrong(MAX_WRONG_HERE, at(HALL), T, "nobody@example.com");
    expect(() => signInFrom("Nobody@Example.com ", "x", at(HALL), T)).toThrow("Too many wrong passwords for this email");
  });
  it("from many addresses at once: everybody waits but a browser that knows the account", () => {
    const known = knownBrowser(owner.id);
    wrong(1, at(HOME));
    setCount("email", MAX_WRONG_EMAIL);
    expect(() => right(at("192.0.2.9"))).toThrow("Too many");
    expect(right(at("192.0.2.9", known))).toBe(owner.id);
    // That browser has a limit of its own: a phone somebody picked up is no way round this.
    wrong(MAX_WRONG_HERE, at(HALL, known));
    expect(() => right(at(HALL, known))).toThrow("Too many");
  });
  it("still has a limit where the address cannot be told", () => {
    wrong(1, at(null));
    setCount("email", MAX_WRONG_EMAIL - 1);
    expect(right(at(null))).toBe(owner.id);
    wrong(1, at(null));
    expect(() => right(at(null))).toThrow("Too many");
  });
  it("counts afresh after the right password", () => {
    wrong(MAX_WRONG_HERE - 1, at(HOME));
    right(at(HOME));
    wrong(MAX_WRONG_HERE - 1, at(HOME));
    expect(right(at(HOME))).toBe(owner.id);
  });
});

describe("a hall on one address", () => {
  it("is never shut out: over the limit each email still has a few tries", () => {
    wrong(1, at(HALL), T, "guess@example.com");
    setCount("from", MAX_WRONG_ADDRESS);
    wrong(MAX_WRONG_BUSY - 1, at(HALL));
    expect(right(at(HALL))).toBe(owner.id);
    wrong(MAX_WRONG_BUSY, at(HALL));
    expect(() => right(at(HALL))).toThrow("Too many");
    expect(right(at(HOME))).toBe(owner.id);
  });
  it("counts an IPv6 network as one address", () => {
    wrong(MAX_WRONG_HERE, at("2001:db8:1:2:aaaa::1"));
    expect(() => right(at("2001:DB8:1:2:bbbb:1:2:3"))).toThrow("Too many");
    expect(right(at("2001:db8:1:3::1"))).toBe(owner.id);
    expect(right(at("::1"))).toBe(owner.id);
  });
  it("can sign up in a crowd, and a script slows down", () => {
    const input = (n: number) => ({ email: `new${n}@example.com`, name: "New", password: "password1" });
    signUpFrom(input(0), at(HALL), T);
    setCount("new", MAX_SIGN_UPS - 1);
    signUpFrom(input(1), at(HALL), T);
    signUpFrom(input(2), at(HALL), T);
    expect(() => signUpFrom(input(3), at(HALL), T + 1000)).toThrow("Wait a few seconds");
    expect(signUpFrom(input(3), at(HALL), T + 3000).email).toBe("new3@example.com");
    expect(signUpFrom(input(4), at(HOME), T + 3000).email).toBe("new4@example.com");
    expect(signUpFrom(input(5), at(HALL), T + 11 * MIN).email).toBe("new5@example.com");
  });
});

it("the demo's shared accounts take hundreds of mistypes before anybody waits", () => {
  vi.stubEnv("SHOWSWAP_DEMO", "1");
  const fan = createUser({ email: "fan@showswap.test", name: "Casey", password: "password1" });
  wrong(MAX_WRONG_HERE + 2, at(HALL), T, fan.email);
  setCount("both", MAX_WRONG_DEMO - 1);
  setCount("email", MAX_WRONG_DEMO - 1);
  setCount("from", MAX_WRONG_ADDRESS * 3);
  for (let i = 0; i < 5; i++) expect(right(at(HALL), T, fan.email)).toBe(fan.id);
});

describe("what is kept", () => {
  it("no email or address, and nothing older than ten minutes", () => {
    wrong(2, at(HALL));
    const rows = () => getDb().prepare("SELECT * FROM sign_in_tries").all();
    expect(rows()).toHaveLength(3);
    expect(JSON.stringify(rows())).not.toMatch(/owner|example|203\.0/);
    wrong(1, at(HOME), T + 11 * MIN, "other@example.com");
    expect(rows()).toHaveLength(3);
  });
  it("a browser's note works for its own account only, and cannot be made up", () => {
    const other = createUser({ email: "other@example.com", name: "Other", password: "password1" });
    const both = knownBrowser(owner.id, knownBrowser(other.id));
    expect(both.split(".")).toHaveLength(2);
    expect(knownBrowser(other.id, both).split(".")).toHaveLength(2);
    wrong(1, at(null));
    setCount("email", MAX_WRONG_EMAIL);
    expect(right(at(null, both))).toBe(owner.id);
    for (const bad of [knownBrowser(other.id), both.replace(/^\d+/, String(other.id)), `${owner.id}-0123456789abcdef-${"0".repeat(32)}`, "x.y.z"]) {
      expect(() => right(at(null, bad))).toThrow(AuthError);
    }
  });
});
