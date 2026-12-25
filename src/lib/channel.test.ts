import { describe, expect, it } from "vitest";
import * as D from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { readChannel } from "./channel";

describe("the one link on a case", () => {
  it.each([
    ["https://www.whatnot.com/user/breepulls", "Whatnot", "https://www.whatnot.com/user/breepulls"],
    ["whatnot.com/en-US/user/breepulls/shop?ref=1", "Whatnot", "https://www.whatnot.com/user/breepulls"],
    ["https://youtube.com/@BreePulls?si=abc", "YouTube", "https://www.youtube.com/@BreePulls"],
    ["http://www.twitch.tv/breepulls", "Twitch", "https://www.twitch.tv/breepulls"],
    ["https://www.tiktok.com/@bree.pulls/live", "TikTok", "https://www.tiktok.com/@bree.pulls"],
    ["instagram.com/bree.pulls/", "Instagram", "https://www.instagram.com/bree.pulls"],
    ["https://twitter.com/breepulls", "X", "https://x.com/breepulls"],
  ])("%s", (typed, site, href) => expect(readChannel(typed)).toEqual({ site, href }));
  it.each([
    "", "breepulls", "https://breepulls.com", "https://paypal.me/bree", "https://bit.ly/abc", "https://linktr.ee/bree", "https://ebay.com/usr/bree", "https://whatnot.com.evil.test/user/bree", "https://evil.test/whatnot.com/user/bree",
    "https://www.whatnot.com@evil.test/user/bree", "javascript:alert(1)", "https://www.facebook.com/l.php?u=https://evil.test", "https://x.com/intent/tweet", "https://www.youtube.com/redirect?q=https://evil.test", "https://www.instagram.com/p/abc", "https://twitch.tv:8080/bree",
  ])("not %s", (typed) => expect(readChannel(typed)).toBeNull());
});

describe("whose it is, and who sees it", () => {
  it("is asked of nobody without a table, goes on the case, and goes with a report and with the account", () => {
    freshDb();
    const boss = makeUser("Boss"), bree = makeUser("Bree Pulls"), show = D.createShow(boss.id, { name: "Hall", starts_on: "2027-01-09", timezone: "UTC" });
    expect(D.channelOf(bree.id)).toBeNull();
    D.registerForShow(bree.id, show.id, "E12");
    expect(D.channelOf(bree.id)).toBe("");
    const table = D.getRegistration(bree.id, show.id)!.id;
    expect(D.getVendor(table)!.channel).toBe("");
    D.setChannel(bree.id, "whatnot.com/user/breepulls?ref=9");
    expect(D.getVendor(table)!.channel).toBe("https://www.whatnot.com/user/breepulls");
    expect(() => D.setChannel(bree.id, "https://breepulls.com")).toThrow(/Only a link to your own channel/);
    expect(D.channelOf(bree.id)).toBe("https://www.whatnot.com/user/breepulls");
    D.updateProfile(bree.id, { bio: "Slabs" });
    expect(D.channelOf(bree.id)).toBe("https://www.whatnot.com/user/breepulls");
    D.setChannel(bree.id, " ");
    expect(D.getVendor(table)!.channel).toBe("");
  });
});
