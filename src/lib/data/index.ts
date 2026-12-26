// Barrel for the data layer: import { searchShow, NotAllowedError, ... } from "@/lib/data".
export * from "./errors";
export * from "./accounts";
export * from "./sign-in-limit";
export * from "./shows";
export * from "./cards";
export { asBefore, matchImport, rowsByKey } from "./import-match";
export { FILE_LISTS, doubtsIn, fileListsOf, lookAgain, looksRight, noteFile, type FileList } from "./file-lists";
export { aboutGone, casesOf, markGone, putBack, type GoneAsk } from "./gone";
export { cardsByNote, fileNotesOf, noteSeen, notesFromFiles, ownNotes, settleNotes } from "./file-notes";
export { SALES_SAID, counted, countsIn, oneFewer, oneMore, noneLeft, noteSalesSaid, salesSaid, type Count, type SalesSaid, type Uncounted } from "./import-counts";
export { fillSame, notInFile, sameCards, settled } from "./import-same";
export { asMeant, boughtToo, boughtWords, settleBought } from "./bought-too";
export * from "./lists";
export * from "./vendors";
export * from "./maps";
export * from "./case";
export * from "./market";
export * from "./narrow";
export * from "./ask-shows";
export * from "./own-values";
export * from "./shop-window";
export * from "./reservations";
export * from "./messages";
export { canBeWrittenTo, firstFrom, isNewTo, mayRestToday, NewPersonError, otherWay, setFirstFrom, whyNoWords, type FirstFrom } from "./strangers";
export * from "./trades";
export { backMarks, type BackMark } from "./given-back";
export { backOff, haveAgain, haveOwn, answerHave, answerWrong, bothBack, giveBack, givenBack, gotBack, returnAsk, notTheCard, theyHave, wrongSettled, answerSwapped, saidEnough, saySwapped, assertSaid, stillMine, tradeHappened, tradeStands } from "./trade-happened";
export * from "./notifications";
export * from "./news";
export { anyWord, notesOff, wordAt, wordFor, wordsToday, type Written } from "./word";
export { ringWords, unreadWords, wordAlerts, wordsOn, wordsSeen } from "./word-ring";
export { copiesLeft } from "./hold-news";
export { lostHold, type LostHold } from "./hold-back";
export { asideCards, asidesIn, backTimes, letAsideGo, sayAside, sellAside, sweepAside, type AsideCard } from "./aside";
export { groupSize } from "./playset";
export * from "./note";
export * from "./wants";
export { ownFree } from "./own-free";
export * from "./want-lines";
export { listSlips, wantAnswers, type WantAnswer } from "./want-answer";
export { rookieUnsaid, setUnsaid, setWords } from "./want-match";
export * from "./walk";
export { addBought, addedBy, boughtAt, boughtCards, boughtEach, boughtTaps, gotAt, tickedBy, buyIt, unbuyIt, wantAnother, wantsLeft, wantsLeftAt, wantsMet, type BoughtRow, type BoughtWhere, type WantMet } from "./bought";
export * from "./crowd";
export * from "./asks";
export { askLabel, parseAsk } from "./ask-text";
export * from "./loops";
export { unsettled } from "./unsettled";
export { WRONG_DAYS } from "./still-out";
export * from "./bring";
export * from "./pack";
export { lastCase, type LastCase } from "./last-case";
export { SameDayError, alsoListed, askFirst, decideWhere, saying, sweepHeldOver, undecided, undecidedAsk, type AlsoAt, type Undecided } from "./same-day";
export { outOfCaseNow } from "./case-out";
export { asideOf, stillOwned, wentOf, type Went } from "./copies";
export { copiesSay, copiesShown, setShowCopies, type CopiesShown } from "./copies-shown";
export { notSold, outOfCase } from "./kept-sales";
export { openEntry, sellMine, unsell } from "./sold-home";
export { answerReadAgain, readAgainFor, type ReadAgain } from "./read-again";
export { salesKept, soldCount, soldCsv, soldLines, soldToday, type SoldLine, wentAtTwo, wentByMonth, wentCount, wentCsv, type WentAt, type WentMonth } from "./sold-list";
export { answersForNote, putInNote } from "./answer-note";
export { addFromLine, cameFor, cameToAdd, takeIn, tradedFor, tradeBack, type Came } from "./took-in";
export * from "./trail";
export * from "./stamps";
export * from "./sets";
export * from "./set-room";
export * from "./pocket";
export * from "./handshake";
export * from "./passport";
export * from "./demand";
export * from "./shopping";
export * from "./recap";
export * from "./hours";
export * from "./called";
export * from "./last-call";
export * from "./handover";
export * from "./lots";
export * from "./taste";
export * from "./eyes";
export { closedTo, PausedError, hasBlocked, isGoneAccount, listBlocked, pauseOf, unblockPerson, whyApart, type BlockedPerson, type Pause } from "./standing";
export { MAX_BLOCKED, blockPerson } from "./blocking";
export { MAX_REPORTS_DAY, MAX_REPORT_WORDS, REPORT_KINDS, REMOVED_MESSAGE, myOpenReports, mySaid, report, tellOrganizerToo, type ReportKind } from "./reports";
export { MAX_PAUSE_NOTE, claimDesk, countWaiting, decide, getDesk, getDeskPhoto, isOwner, pausePerson, undoDecision, unpausePerson, findLockedOut, lookWayBack, makeWayBack, resetWithLink, type Desk, type DeskReport, type LockedOut } from "./desk";
export { answerPhone, askWithPhone, changePassword, hasSpareKey, lookPhoneCode, makeSpareKey, offerSpareKey, passSpareLine, wantsSpareLine, otherDevices, phoneNow, redeemPhone, showPhoneCode, signOutOthers, resetWithKey, type PhoneNow } from "./ways-in";
export { cardsCsv } from "./cards-csv";
export { deleteAccount, isDemoAccount, showsLeftBehind } from "./leave-account";
export { HANDED_MESSAGE, handedOverIds, handedOverKeys, isHandedOver, isSoldCopy, type LeftOut } from "./handed";
export { INTENTS, SOURCES, LOCATIONS, SHOW_CARD_STATUSES, tokenize, todayIso, nowIso, normalizeText } from "./util";
export * from "./away";
export * from "./what-now";
export { putOutPlaces, type PutOutPlace } from "./put-out";
export { cameIn, type CameIn, type Fresh, type Since } from "./fresh";
export * from "./day";
export * from "./day-share";
export * from "./scan";
export { homeHall, homeShowFor, homeShows, onlyVisits } from "./home";
export * from "./worth";
export * from "./sightings";
export { AWAY_DAYS, MAX_AWAY, askToBring, closeCalls, closedForGood, countAway, gotAway, sweepAway, tellOfAnother, type Away, type AwayStep } from "./got-away";
export * from "./sent";
export * from "./missing";
export * from "./last-known";
export * from "./trade-night";
export { MAX_POST_LINKS, keepPost, openPost, postDesk, postNews, type LeftPicture, type PostDesk, type PostNews } from "./post";
export { backOn, hallDesk, linkPicture, pictureAlt, pictureVersion, type PreviewKind } from "./preview";
export { meantAmongMine, meantAnywhere, meantAtShow, nearAmongMine } from "./meant";
export * from "./boxes";
export * from "./dig";
export { keepOne, leaveTwice, twiceFor, twoAgain, type Twice } from "./twice";
export { boxesAsCards, dropBoxesAsCards, knownLines, noteLines, readLines, type KnownLine } from "./list-lines";
export { saySports, sportGuesser, withoutSport } from "./sports";
export {
  CASE_PHOTO_BYTES, CASE_PHOTO_CAPS, CASE_PHOTO_DAYS, CASE_PHOTO_SIDE, SPOT_CAPS, answerSpot, askSpot, casePhotoBytes, casePhotoChecked, casePhotos, dropCasePhoto, inCasePhoto, myCasePhotos, mySpots, saveCasePhoto, setCaseDot, setCaseDots,
  spotsWaiting, sweepCasePhotos, type DotInput, type MyCasePhotos, type SpotAsked,
} from "./case-photo";
export { glassDesk, glassGaps, glassRows, saveGlass, type GlassDesk, type GlassInput } from "./case-plan";
export * from "./best";
export * from "./buying";
export * from "./selling";
export { foundHall } from "./found";
export {
  HUNT_LINK_OFF, MAX_HUNT_NAME, MAX_HUNT_PEOPLE, MAX_HUNT_WANTS, answerHunt, answerMeeting, firstName, getHunt, goMyself, huntMeeting, huntNote, huntOnWalk, huntSets, huntWants, isOwnHunt, joinHunt, leaveHunt, meetingPlaces, peekHunt, replyHunt, setHuntLink, setHuntMeeting,
  setHuntSolo, shareHuntWants, startHunt, sweepHunts, type HuntFound, type HuntOnWalk, type HuntReply, type HuntSet, type HuntView, type MeetSays, type Says, type SharedNumbers,
} from "./hunt";
export {
  MAX_TICKED, getTradeUp, keepTradeUp, refusedTradeUp, startTradeUp, stopTradeUp, sweepTradeUps, tradeUpDream, tradeUpDreams, tradedUp, type TradeUpGive, type TradeUpStep, type TradeUpView,
} from "./trade-up";
export {
  beenBefore, beforeNote, beforePage, caseForArrival, dealersTakingPart, myDealerDoors, setDealerDoors, type BeforePage, type MyDoors,
} from "./before";
export { beforeDoors, type Before, type Welcome } from "./before-state";
export * from "./knock";
export { offeredCard, offeredLines, offersOpen, type OfferAsk } from "./offered";
export { endWaiting, meantForCase, noteWaiting, waitingCards } from "./waiting";
export { assertTableFree, invitedAs, notThem, openInvited } from "./invited";
export { BoothTakenError, MAX_BOUGHT, MAX_QUICK, assertBoothFree, boothHolder, buyingRead, openQuickTable, quickEntry, quickView, saveQuick, saveQuickBuying, setPartial, type QuickLine, type QuickResult, type QuickView } from "./quick";
export { callOffShow, deleteShow, endingOf, putShowOn, usualPicture } from "./end-show";
export { offByOrganizer } from "./util";
export { lastVendors, myShowsToRepeat, repeatShow } from "./again";
export {
  MAX_NOTE, MAX_NOTES, AlarmError, StandsError, TakenError, noWord, takeWordBack, correctWord, wordToAll, answerFix, fixBooth, swapBooths, fromOrganizer, hushOrganizer, letBack, markNotHere, noteToVendors, organizerDesk, freeTable, sayHere, takeBackNotHere, takeOff, tablesOff, type OffTable, type FromOrganizer, type OrganizerDesk, type OrganizerTable,
} from "./organizer";
export { addLine, LineTakenError, MAX_PAPER_LINES, PAPER_KEPT_DAYS, changeLine, deletePaper, hasPaper, paperOf, putLineBack, savePaper, sayWhoLineIs, sameVendor, joinedBy, takeLastPaper, type Paper } from "./paper-list";
export { STOP_KEPT_DAYS } from "./stops";
export { assertNameFree, askAboutName, nameTwins, type NameTwins } from "./own-line";
export { lineAsk, nameAsk, titleAsk, titleWords, leftOut, type NameAsk } from "./old-names";
export { sweepPastShows } from "./after-show";
export { answerLine, callNumber, giveNumber, lineAt, lineAtStop, turnAhead, myLine, myTableLine, numberCame, sayLineCard, sayUnheard, setNumbers, sweepLines, tableLine, takeBackNumber, takeNumber } from "./line";
export { deviceOn, dropDevice, newSession, ringKey, saveDevice, sendRings, sweepRings, tryRing } from "./ring-send";
export { hallGaps, type HallGaps } from "./hall-gaps";
export { MAX_INVITES, NO_AGAIN_DAYS, acceptInvite, declineInvite, inviteFor, inviteVendor, invitesOff, setInvites, whoToInvite, type Invited, type Invitee } from "./invites";
export { kidsHunt, kidsHuntsPast, kidsState, kindTables, pokemonHunts, setKidsLine, type KidsState } from "./kids";
export {
  BINDER_CODE_OFF, CODE_MINUTES, MAX_SHOWN, answerBinders, binderNews, closeBinders, getBinders, joinBinders, hideSaleCards, showSaleCards, openBinders, sweepBinders, swapPick, weSwapped, type BinderCard, type BinderView,
} from "./binders";
export {
  ALONG_LINK_OFF, MAX_ALONG, alongNews, alongNotes, answerAlong, carryAlong, closeAlong, getAlong, knowsAlong, peekAlong, quitAlong, sendAlong, takeBackAlong, tellAlong,
  type AlongEntry, type AlongNote, type AlongView, type CarriedList, type SentCard, type SentList,
} from "./along";
export {
  LENT_CODE_OFF, MAX_LENT, askLent, denyLent, dropLent, gotLent, lendCards, lentHere, lentNews, lentOptions, lentPage, lentThread, lentAsks, lentWaiting, notMine, offerLent, openLent, returnLent, whereLent,
  type LentCard, type LentOffer, type LentOption, type LentPage, type NotMine,
} from "./lent";
export {
  HELP_CODE_MIN, HELP_CODE_OFF, HELP_OVER, MAX_HELPERS, answerHelp, behindTables, helpingNow, helpAct, helpDesk, helpGive, helpNews, helpOffer, helpingAt, helpsAt, helpingNews, isOwnHelpCode, joinHelp, myHelp, openHelp, peekHelp, stopHelp,
  type HelpAsked, type HelpCard, type HelpDesk, type HelpHold, type HelpLine, type HelpOffer, type HelpQuestion, type MyHelp,
} from "./helping";
export {
  GUESS_CAPS, GUESS_DAYS, MAX_COVERED, answerTo, canCover, coverSlab, coveredCards, eyeOf, giveGuess, guessAtStop, guessDesk, guessTables, keepGuesses, slabsToGuess, sweepGuesses, tableToGuess, uncoverSlab,
  type CoveredSlab, type GuessInput, type GuessStop, type GuessTable, type ToGuess,
} from "./guess";
export { besideAt, besideKind, besidePicks, besideSubject, hasSlabs, subjectWords, type Beside, type BesideTable, type Pick, type Subject } from "./beside";
export { FRESH_MINUTES, boardAnswer, boardOf } from "./board";
export { cardsBySku, hasShopMarks, shopMarksOf, waysToPlaces, type ShopMark } from "./shop-marks";
export { byShelf, casePlaces, followPlaces, moveToTable, noPlaceNoTable, noTableYet, sayPlaces, shelfLetter, type CasePlace } from "./which-table";
export { firstHeard, heardTap, once, tapState, type TapState } from "./once";
