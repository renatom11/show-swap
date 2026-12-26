// Who may write what others see. The first part goes through every function of the data layer that writes: one that is new has to
// either begin with assertActive or stand in MAY below, with the reason why a paused person may still do it.
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { showToday } from "@/lib/format";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import {
  acceptTrade, addCardsToCase, blockPerson, cancelReservation, cardsCsv, confirmReservation, createCard, createShow, declineReservation, declineTrade, getCaseEntry,
  getOrCreateThread, getReservation, getThread, hasBlocked, listBlocked, listNotifications, pauseOf, proposeTrade, recordAsk, registerForShow, requestReservation,
  sendMessage, showTable, tablesAt, unblockPerson, updateProfile, canProposeIn, requestBring, setLocation, createWant,
} from "./index";
import { anyApart, apartCheck, closedTo } from "./standing";
import { freshDb, makeUser } from "./testkit";
import { exportedWriters } from "./write-walk";

const DIR = join(process.cwd(), "src/lib/data");
/** "file:name" -> why it may go on while the account is paused, or why it is nobody's own doing. */
const MAY: Record<string, string> = {};
const may = (why: string, ...names: string[]) => { for (const n of names) MAY[n] = why; };
may("part of a new booth number, inside a function that checks for itself", "moved:tableMoved", "hold-news:boothInAlerts");
may("called by the server actions around a function that checks for itself", "once:once", "no-cards:cardsAfterAll", "vendors:tellGrading");
may("part of a sale, an undo or a card that is taken, inside a function that checks for itself", "handover:copyFor", "hold-want:takeOffWant", "hold-want:backOnWant", "playset:sellSeveral", "playset:undoSale");
may("nobody else ever sees it",
  "asks:tellMe", "got-away:tellOfAnother", "cards:deleteCard", "cards:bulkDeleteCards", "case-out:noteTakenOut", "case-out:linksBack", "case-out:noteDeleted", "last-call:recordLook", "last-call:passBooth", "handover:finishWants",
  "lists:createList", "lists:renameList", "lists:deleteList", "lists:addCardsToList", "lists:removeCardsFromList", "notifications:markNotificationsRead", "messages:needsNoAnswer",
  "sets:addMissingList", "sets:startSet", "sets:waveAwaySet", "sets:stopSet", "sets:updateSet", "sets:tickSlot", "shopping:walkToBuy",
  "taste:saveRound", "taste:carryTaste", "taste:forgetAnswer", "taste:forgetTaste", "trail:declineStory", "trail:walkTrail",
  "walk:addToWalk", "walk:addManyToWalk", "walk:removeFromWalk", "walk:goNext", "walk:goFirst", "walk:finishStop", "walk:lateTick", "walk:reopenStop", "walk:skipStop", "walk:seenOnWalk", "walk:setWalkHere", "walk:lookedOnWalk", "best:saveLooks", "selling:addToSell", "selling:sayWhatItIs", "selling:addSellLine", "selling:takeOffSell", "selling:sellOps",
  "walk:restartWalk", "walk:rememberWalk", "walk:dismissGone", "wants:createWant", "wants:createWants", "bought:buyIt", "bought:unbuyIt", "bought:wantAnother", "sets:tickOwned", "walk:boughtOnWalk", "walk:unboughtOnWalk", "wants:updateWant", "wants:setWantPaused", "wants:deleteWant",
  "worth:planShow", "what-now:passWhatNow", "what-now:unpassWhatNow", "stamps:stampWithCode", "stamps:claimWithCode", "stamps:redeemClaims");
may("takes something back, or says no, in words of ours",
  "selling:takeBackAsk",
  "case-photo:dropCasePhoto", "asks:takeBackTableAsk", "sent:takeBackSent",
  "bring:withdrawBring", "day-share:stopSharingDay", "sightings:withdrawSightingAsks", "case:removeFromCase", "case:removeManyFromCase", "eyes:cancelEyes", "eyes:passEyes", "handshake:endTable", "loops:passOnLoop", "loops:leaveLoop", "lots:takeFromLot", "lots:breakUpLot",
  "lots:stopSeeking", "lots:leaveSplit", "lots:takeBackSwap", "lots:letGroupGo", "reservations:declineReservation", "reservations:declineAll", "reservations:cancelReservation", "reservations:cancelThese", "reservations:takeBackWaiting", "reservations:endBoughtHold", "reservations:notMyHold",
  "trades:declineTrade", "trades:withdrawTrade", "trades:cancelTrade", "vendors:leaveShow");
may("goes with \"Take out\", and with \"Undo\", which looks itself", "hold-back:noteHolds", "hold-back:holdsWaiting", "hold-back:takeHolds", "hold-back:holdsOver", "hold-back:holdsAgain", "hold-news:newsAsItWas", "hold-news:backToAsk");
may("puts back what they took back a moment ago, and looks whether their account is paused", "reservations:holdAsBefore");
may("finishes what two people had agreed before", "reservations:completeReservation", "trades:completeTrade", "trades:sayTrade", "trades:setTradeStatus", "loops:finishLoop");
may("puts a card somebody bought where it belongs",
  "handover:readHandover", "handover:takeByCode", "handover:holdByCode", "handover:redeemHolds", "handover:claimDeal", "handover:leaveDeal", "handover:offerCards", "handover:takeBack", "handover:returnCard", "trade-happened:giveBack", "lots:claimShare");
may("a page that is read, and tidies up on the way",
  "eyes:eyesOnCard", "sets:listMySets", "worth:lookAtShows", "eyes:getEyes", "eyes:myEyes", "eyes:vendorEyes", "eyes:eyesWaiting", "eyes:tidyEyes", "handshake:tablesAt", "loops:loopBoard", "loops:getLoop", "lots:getLotPage", "messages:getThread", "scan:scanDesk", "unsettled:unsettled");
may("signing in and out, leaving, and keeping somebody away",
  "accounts:createUser", "accounts:createSession", "accounts:userFromToken", "accounts:deleteSession", "accounts:vouchForSession", "sign-in-limit:signInFrom", "sign-in-limit:signUpFrom", "sign-in-limit:spareKeyFrom",
  "leave-account:deleteAccount", "blocking:blockPerson", "standing:unblockPerson", "strangers:setFirstFrom", "standing:writeBlock");
may("nobody else reads it, or it only ends something: their own missing notice", "missing:foundMissing", "missing:saveMissingPolice", "missing:saveMissingPhoto", "missing:sawMissing");
may("only an owner can, and an owner cannot be paused", "desk:claimDesk", "desk:decide", "desk:undoDecision", "desk:pausePerson", "desk:unpausePerson", "desk:makeWayBack");
may("the ways into their own account: a paused person may sign in, and stays paused (ways-in.test.ts)",
  "ways-in:showPhoneCode", "ways-in:answerPhone", "ways-in:askWithPhone", "ways-in:redeemPhone", "ways-in:makeSpareKey", "ways-in:resetWithKey", "ways-in:changePassword", "ways-in:signOutOthers", "ways-in:offerSpareKey", "ways-in:passSpareLine", "desk:resetWithLink");
may("called by ./ways-in, ./desk and ./leave-account after their own check", "name-gone:forgetName", "ways-in:newPassword", "own-password:assertPassword");
may("records nothing for a paused person (tested below)", "asks:recordAsk");
may("only that somebody who was expected stood at the table", "away:noteCame");
may("called by other functions of the data layer, after their own check",
  "same-day:onTheWay", "same-day:askFirst", "same-day:holdsAcross", "same-day:daysChanged", "part:partGrows",
  "case-photo:hideCasePhoto", "case-photo:endSpotsOf", "case-photo:partSpots", "case-photo:leavingPhotos", "away-end:tellWaiting", "away-end:endRow", "away-end:backAtTable", "line:lineAtNobody", "line:lastAnswered", "bring:tellLatest", "bring:answerBring", "bring:settleBring", "bring:endBring", "ending:endOpen",
  "hold-news:tellHold", "hold-news:holdAgain", "hold-news:tellNotComing", "hold-news:comingAgain", "told-gone:toldGone", "told-gone:knowsItIsThere", "hold-news:tellTogether", "hold-news:tellGone", "hold-news:forgetHold", "hold-news:forgetKey", "hold-news:tellHome", "hold-news:holdsBack", "eyes-settle:endEyes", "eyes-settle:settleEyes", "handed:saleUndone", "handed:stillTheirs", "leaving:tellHolders", "leaving:leavingCase", "leaving:leavingCollection", "leaving:leavingTables", "selling:offSellLists", "selling:dropSoldOf",
  "missing-settle:endMissing", "missing-settle:settleMissing", "missing-settle:missingLeaves", "missing-settle:rememberLetGo", "missing-settle:resumeMissing", "loop-settle:endLoop", "loop-settle:settleLoop", "loop-settle:settleLoops", "loop-settle:settleLoopsOf", "loop-settle:settleLoopsAt", "loops:alertNewLoops",
  "lot-settle:setSeeker", "lot-settle:dropSeeker", "lot-settle:endSplit", "lot-settle:closeLot", "lot-settle:takeOutOf", "lot-settle:settleLot", "lot-settle:settleLots", "lot-settle:settleLotsAt",
  "lot-settle:leavingLots", "message-post:postMessage", "notifications:notify", "passport:sendPassport", "passport:returnPassport", "show-size:freezeShowSizes", "reports:takeDown", "reports:hideTable", "end-show:dropShow", "reports:putBack",
  "taken-photos:dropPhotos", "tries:countTry", "which-table:settleTables", "which-table:moveTables", "paper-list:paperFollows", "paper-list:lineJoined", "stops:openBooth", "util:indexCard", "util:cardIndexer", "util:closeOpenReservations", "util:applyShowCardStatus", "util:goneFromOwnCases", "want-match:alertWants");
may("housekeeping by the site itself",
  "same-day:sweepHeldOver",
  "case-photo:sweepCasePhotos", "guess:sweepGuesses",
  "selling:sweepSelling", "got-away:sweepAway", "after-show:sweepPastShows",
  "asks:pruneAsks", "away:sweepBreaks", "last-call:sweepLastCall", "last-call:pruneLooks", "lots:sweepLots", "notifications:pruneNotifications", "sets:storeSetList", "sets:refreshSetLists", "worth:sweepWorth", "worth:correctMyWorth", "worth:noteWorth", "missing:sweepMissing", "preview:linkPicture");
may("leaves a trade night quietly, or keeps somebody from there away", "trade-night:leaveNight", "trade-night:blockTablemate");
may("a page that is read, and seats the round that is due on the way",
  "trade-night:listNightPeople", "trade-night:getNightRoom", "trade-night:getNightBinder", "trade-night:getNight", "trade-night:nightPulse", "trade-night:getNightSetup");
may("called by ./trade-night and ./ending after their own check, or seats a round that is due",
  "trade-night-seat:saveClock", "trade-night-seat:touch", "trade-night-seat:bump", "trade-night-seat:nightNow", "trade-night-seat:sweepNights", "trade-night-seat:putCards", "trade-night-seat:seatRound",
  "trade-night-seat:placeNow", "trade-night-seat:fillChairs", "trade-night-seat:takeOut", "trade-night-seat:partNights");

may("takes them out of a group of friends", "hunt:leaveHunt");
may("a page that is read, and says whose turn a table is now", "hunt:getHunt", "hunt:huntOnWalk", "hunt-share:arrange", "hunt-share:shareWalk",
  "best:bestRound", "eyes:eyesForWalk", "handshake:getOverlap", "last-call:getLastCall", "pocket:pocketMine", "walk:getWalk", "walk:walkOverview", "walk:boothsAhead", "walk:reasonsAt", "walk:ownStops", "walk:tablesAhead", "what-now:whatNow");
may("a plan nobody else ever sees; the one tap that sends a trade is guarded", "trade-up:startTradeUp", "trade-up:keepTradeUp", "trade-up:refusedTradeUp", "trade-up:stopTradeUp", "trade-up:sweepTradeUps");
may("their own list, which nobody else reads: a line without a code for its invitation gets one", "paper-list:paperOf");
may("a number for a vendor: no account is asked for, or known", "kids:kidsHunt");
may("a number without a name, which a paused person does not add to (guess.test.ts); their own list, which nobody else reads; and an end", "guess:giveGuess", "guess:keepGuesses", "guess:uncoverSlab");
may("called by ./guess and ./leaving after their own check", "covers:writeCovers", "covers:leavingCovers");
may("the ticks on a vendor's own round, which only their own table sees", "before:beenBefore");
may("an organizer's own page is read, and the hall is counted on the way", "hall-gaps:hallGaps", "hall-gaps:gapsAt", "invites:whoToInvite");
may("says no to an invitation, or to all of them; and what ./ending and time do with them", "invites:declineInvite", "invites:setInvites", "invites-end:endInvites", "invites:sweepInvites", "hall-gaps:sweepHallGaps");
may("called by ./walk, ./hunt and ./ending after their own check, or tidies up after a show", "hunt-share:huntWalked", "hunt-share:unshareWant", "hunt-share:takeOutOfHunt", "hunt-share:partHunts", "hunt-share:sweepHunts");

may("closes what two people had open; and tidies up", "binders:closeBinders", "binders:sweepBinders");
may("a page and its question: writes down what turned up in one that is open, and a pause ends that one (partBinders)", "binders:getBinders", "binders:binderNews");
may("called by ./ending; and by ./binders after its own check, when both have said yes", "binders:partBinders", "handover:handAcross");

may("takes back a list of their own, or stops looking for somebody else", "along:takeBackAlong", "along:quitAlong");
may("called by ./wants and ./ending after their own check, or tidies up after a show", "along:unsendWant", "along:partAlong", "along:sweepAlong");

may("a page that is read, and writes down what has ended by the clock", "helping:helpingNow", "helping:helpingNews", "line:myLine", "line:lineAt", "line:lineAtStop", "line:turnAhead", "line:tableLine", "line:myTableLine", "line:waitsAt", "line:myLineNow", "news:newsOf", "news:newsSince");
may("called by ./ending, ./vendors and ./reports after their own check, or tidies up after a show", "line:leavingLine", "line:leavingLines", "line:partLine", "line:sweepLines", "line:demoLineAt");
may("ends it for either of the two; called by ./ending, or tidies up after a show", "helping:stopHelp", "helping:partHelp", "helping:sweepHelp");

may("only their own phone, or it only ends something: the words are ours, and nobody else is rung", "ring-send:tryRing", "word-ring:ringWords", "word-ring:wordsSeen", "ring-send:dropDevice", "ring-send:newSession");
may("called by other functions of the data layer, after their own check: whether a phone should ring for what they did", "ring:ring", "ring:hush", "ring:ringAsked", "ring:ringHold", "ring:ringLost", "ring:ringClosing", "ring:hushHold", "word-ring:ringWord");
may("housekeeping by the site itself: its key, what is due by the clock, and tidying up", "ring-send:ringKey", "ring-send:sendRings", "ring-send:sweepRings", "line:lineByClock");

may("a page that is read, and tidies up on the way", "lent:lentPage");
may("about a card that is in somebody else's case already, after both said yes: it only goes back", "lent:askLent", "lent:denyLent", "lent:returnLent", "lent:dropLent");
may("called by other functions of the data layer after their own check, about a card in somebody else's case", "lent-settle:lentIntent", "lent-settle:lentMoved", "lent-settle:endLent", "lent-settle:lentAgain", "lent-settle:lentMissing", "ring:ringCollect");
may("called by ./ending and ./leave-account, or tidies up after a show", "lent-settle:partLent", "lent-settle:leavingLent", "lent-settle:sweepLent", "lent-settle:closeSaid");
may("throws away a list only they ever saw, or tidies up after a show", "paper-list:deletePaper", "paper-list:sweepPaper", "stops:sweepStops");
may("the site itself tells an owner and an organizer about a name, once; nobody can call it", "old-names:sweepOldNames");
may("called by ./organizer after its own check: a name and a number are closed at a show, or free again", "stops:closeName", "stops:openName");

may("called by other functions of the data layer after their own check: one of several copies goes, or comes back",
  "copies:filed", "copies:sellCopy", "copies:takeCopy", "copies:sameAnswers", "card-goes:comesBack", "copies:putAside", "copies:putOneAside", "kept-sales:keepSales", "kept-sales:backInCase", "copies:copyBack", "copies:holdsFor", "copies:wentAs", "copies:tookOne", "copies:standAlone");
may("called by a finished trade after its own check: what somebody gave is marked traded, or is theirs again", "gave-away:gaveAway", "gave-away:saidYes", "gave-away:tookFromTrade", "handover:copyDenied", "handover:copyStands", "trade-happened:freeze", "trade-happened:unfreeze", "passport:disputeMove", "trade-happened:notTraded");
may("only takes away a word that nobody but the table read: called by ./aside and ./helping after their own check, or when the doors have closed", "aside:endWord", "aside:sweepAside");
may("their own want list, called by ./bought and ./hold-want: what somebody bought goes off it, or comes back", "want-also:lessOf", "want-also:moreOf");

may("called by a finished check in ./trades, ./trade-happened and ./loops: a card that is with somebody else is not for sale, or is again", "still-out:offSale", "still-out:onSaleAgain");
may("it only ends something: they have their own card back, and it is for sale as before", "trade-happened:gotBack");
may("it only ends something: they say that the card they got is settled", "trade-happened:wrongSettled");
may("it only ends something: they take back that they gave the card back", "trade-happened:backOff");
may("marks alerts about one trade as read once it is settled, inside a function that checks for itself", "news:notApart");
may("writes no row: only who is asked again, in memory, after the function that did something has checked", "news:stirTable", "news:lineMoved", "helping:helpersAt");
may("asks assertActive() for everything but that", "loops:cardOut", "loops:wrongCard", "loops:legAgain");

// secrets: the site's own random keys.
const writers = exportedWriters(DIR, ["secrets"]);

let vendor: User, fan: User, other: User;
let show: number, reg: number;
const card = (owner: User, name: string, intent: "for_sale" | "sale_or_trade" | "pc" = "sale_or_trade") => createCard(owner.id, { name, category: "Pokemon", intent }).id;
function inCase(name: string): number {
  addCardsToCase(vendor.id, show, [card(vendor, name)]);
  return (getDb().prepare("SELECT sc.id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE c.name = ?").get(name) as { id: number }).id;
}
const pause = (u: User) => getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', '2026-01-01T00:00:00.000Z')").run(u.id);
const alerts = (u: User) => listNotifications(u.id).map((n) => n.text);

beforeEach(() => {
  freshDb();
  vendor = makeUser("Vault"); fan = makeUser("Casey"); other = makeUser("Other");
  show = createShow(vendor.id, { name: "Hall", starts_on: showToday(null) }).id;
  reg = registerForShow(vendor.id, show, "A1").id;
});

describe("a paused account", () => {
  it("is stopped by every function that writes what others see", () => {
    expect(writers.length).toBeGreaterThan(150); // the walk still finds them
    const forgotten = writers.filter((w) => !w.guarded && !(`${w.file}:${w.name}` in MAY)).map((w) => `${w.file}:${w.name}`);
    expect(forgotten, "Begin it with assertActive(userId), or say in MAY why a paused person may do it").toEqual([]);
  });
  it("has no reasons left for functions that are gone or guarded", () => {
    const open = new Set(writers.filter((w) => !w.guarded).map((w) => `${w.file}:${w.name}`));
    expect(Object.keys(MAY).filter((k) => !open.has(k))).toEqual([]);
  });
  it("gets the explanation from each of them, whatever else they are given", async () => {
    pause(fan);
    const guarded = writers.filter((w) => w.guarded);
    expect(guarded.length).toBeGreaterThan(50);
    for (const w of guarded) {
      const fn = ((await import(`../data/${w.file}.ts`)) as Record<string, (...args: unknown[]) => unknown>)[w.name];
      const args = w.params.map((p, i) => (i === 0 ? fan.id : p === w.only ? true : 1));
      expect(() => fn(...args), `${w.file}:${w.name}`).toThrow(/Your account is paused/);
    }
  });
  it("finds a function that forgets, in whatever file it is", async () => {
    const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "walk-"));
    writeFileSync(join(dir, "low.ts"), 'export function put(id: number) { db.prepare("INSERT INTO x VALUES (?)").run(id); }');
    writeFileSync(join(dir, "high.ts"), 'import { put } from "./low";\nexport function shout(userId: number) { put(userId); }\nexport function calm(userId: number) { assertActive(userId); put(userId); }\nexport const quiet = (id: number) => id;');
    try {
      expect(exportedWriters(dir).map((w) => [w.name, w.guarded])).toEqual([["shout", false], ["calm", true], ["put", false]].sort((a, b) => ["shout", "calm", "put"].indexOf(a[0] as string) - ["shout", "calm", "put"].indexOf(b[0] as string)));
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
  it("can still say no, take things back, keep private lists and download its cards", () => {
    const a = inCase("Lugia"), b = inCase("Mew");
    const mine = requestReservation(fan.id, a);
    const asked = confirmReservation(vendor.id, requestReservation(other.id, b).id);
    pause(fan); pause(vendor);
    cancelReservation(fan.id, mine.id);
    declineReservation(vendor.id, asked.id);
    expect(getReservation(asked.id)?.status).toBe("declined");
    createWant(fan.id, { query: "Lugia" });
    expect(cardsCsv(vendor.id)).toContain("Lugia");
  });
  it("leaves no words among what people look for at a show", () => {
    expect(recordAsk({ showId: show, visit: "v1", q: "charizard", userId: fan.id })).toBe(true);
    pause(fan);
    expect(recordAsk({ showId: show, visit: "v2", q: "blastoise", userId: fan.id })).toBe(false);
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM show_asks").get() as { n: number }).n).toBe(1);
  });
  it("is told apart from a deleted one, and works again afterwards", () => {
    pause(fan);
    expect(pauseOf(fan.id)).toMatchObject({ note: "" });
    getDb().prepare("DELETE FROM accounts_off WHERE user_id = ?").run(fan.id);
    expect(pauseOf(fan.id)).toBeNull();
    updateProfile(fan.id, { name: "Casey again" });
  });
  it("cannot be written to or asked, in words that do not say why", () => {
    const a = inCase("Lugia");
    const t = getOrCreateThread(fan.id, vendor.id, { showCardId: a });
    pause(vendor);
    expect(() => sendMessage(fan.id, t.id, "Still there?")).toThrow("Vault can’t take messages or requests here at the moment");
    expect(() => requestReservation(fan.id, a)).toThrow(/at the moment/);
    expect(canProposeIn(fan.id, t)).toBe(false);
    expect(getThread(fan.id, t.id).messages).toEqual([]);
  });
});

describe("blocking somebody", () => {
  it("stops messages, holds, proposals, tables and requests, both ways, and tells the other nothing", () => {
    const a = inCase("Lugia"), home = inCase("Mew");
    setLocation(vendor.id, home, "off_site");
    const t = getOrCreateThread(fan.id, vendor.id, { showCardId: a });
    sendMessage(fan.id, t.id, "Hello");
    const before = alerts(vendor);
    blockPerson(fan.id, vendor.id);
    expect(alerts(vendor)).toEqual(before);
    const offer = card(fan, "Eevee");
    const tries: [User, () => unknown][] = [
      [vendor, () => sendMessage(vendor.id, t.id, "Buy it")], [fan, () => sendMessage(fan.id, t.id, "No")],
      [fan, () => requestReservation(fan.id, a)], [fan, () => proposeTrade(fan.id, { attendeeCards: [offer], vendorCards: [a] })],
      [fan, () => showTable(fan.id, reg, { booth: [], bag: [offer] })], [fan, () => requestBring(fan.id, home)],
    ];
    for (const [who, go] of tries) expect(go).toThrow(who === fan ? /You have blocked Vault/ : "Casey can’t take messages or requests here at the moment");
    expect(() => getOrCreateThread(vendor.id, fan.id)).toThrow(/at the moment/);
    // The old conversation stays readable.
    expect(getThread(vendor.id, t.id).messages).toHaveLength(1);
    expect(getCaseEntry(a)).not.toBeNull();
    // Nobody else is touched.
    expect(requestReservation(other.id, a).status).toBe("pending");
  });
  it("ends what was open between the two, and only that, in the ordinary words", () => {
    const [a, b, c] = ["Lugia", "Mew", "Abra"].map(inCase);
    const held = confirmReservation(vendor.id, requestReservation(fan.id, a).id);
    const others = confirmReservation(vendor.id, requestReservation(other.id, b).id);
    const trade = proposeTrade(fan.id, { attendeeCards: [card(fan, "Eevee")], vendorCards: [c] });
    createWant(fan.id, { query: "Abra" });
    showTable(fan.id, reg, { booth: [c], bag: [] });
    expect(tablesAt(vendor.id, show)).toHaveLength(1);
    blockPerson(vendor.id, fan.id);
    expect(getReservation(held.id)?.status).toBe("declined");
    expect(getReservation(others.id)?.status).toBe("confirmed");
    expect((getDb().prepare("SELECT status FROM trades WHERE id = ?").get(trade.id) as { status: string }).status).toBe("declined");
    expect(tablesAt(vendor.id, show)).toEqual([]);
    expect(getCaseEntry(a)?.status).toBe("available");
    expect(alerts(fan).join(" ")).not.toMatch(/block/i);
  });
  it("lets an agreed trade be called off, though no message can be sent", () => {
    const trade = proposeTrade(fan.id, { attendeeCards: [card(fan, "Eevee")], vendorCards: [inCase("Lugia")] });
    acceptTrade(vendor.id, trade.id);
    blockPerson(fan.id, vendor.id);
    expect((getDb().prepare("SELECT status FROM trades WHERE id = ?").get(trade.id) as { status: string }).status).toBe("cancelled");
    expect(() => declineTrade(vendor.id, trade.id)).toThrow();
  });
  it("can be taken back by the one who did it, and seen by nobody else", () => {
    blockPerson(fan.id, vendor.id);
    blockPerson(fan.id, vendor.id);
    expect(listBlocked(fan.id).map((p) => p.name)).toEqual(["Vault"]);
    expect(listBlocked(vendor.id)).toEqual([]);
    unblockPerson(vendor.id, fan.id);
    expect(hasBlocked(fan.id, vendor.id)).toBe(true);
    unblockPerson(fan.id, vendor.id);
    getOrCreateThread(fan.id, vendor.id);
  });
  it("is not possible for yourself or for nobody", () => {
    expect(() => blockPerson(fan.id, fan.id)).toThrow(/yourself/);
    expect(() => blockPerson(fan.id, 99_999)).toThrow(/not here/);
  });
  it("keeps the two out of the same group, whoever else is in it", () => {
    blockPerson(fan.id, vendor.id);
    pause(other);
    const stranger = makeUser("Stranger");
    expect(anyApart([vendor.id, stranger.id, fan.id])).toBe(true);
    expect(anyApart([vendor.id, stranger.id])).toBe(false);
    expect(anyApart([stranger.id, other.id])).toBe(true);
    const apart = apartCheck();
    expect([apart([fan.id, vendor.id]), apart([fan.id, stranger.id]), apart([other.id])]).toEqual([true, false, true]);
    expect(closedTo(vendor.id)).toEqual(new Set([fan.id, other.id]));
    expect(closedTo(stranger.id)).toEqual(new Set([other.id]));
  });
});
