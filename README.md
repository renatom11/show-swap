# ShowSwap

A virtual display case for card shows. Shows opt in; vendors import their
collection once (Collectr, Alt, Card Ladder, Rare Candy or any spreadsheet)
and publish, per show, what is on the floor, what is behind the case, what
is not at the show but available, and what is personal collection. Attendees
search "is this card at the show?" and get the vendor and booth, reserve a
card and message the vendor.

There are no asking prices. A vendor cannot set one anywhere, and an asking
or list price in an imported file is ignored: the price is named in person at
the booth, which is the point of a show. Every card instead shows a market
value with the source it comes from (TCGplayer, eBay, Alt, or the value in the
vendor's own collection export), always as a reference and never as the
vendor's price. The card page lists every source's figure under "What it's
going for", with links to check it yourself.

## Run it

```bash
npm install
npm run seed      # demo shows, vendors and cards; prints demo logins
npm run dev       # http://localhost:3000
```

Demo accounts all use the password `showswap`, for example
`fan@showswap.test` (attendee), `vintage@showswap.test` (vendor) and
`organizer@showswap.test` (organizer).

```bash
npm test          # vitest
npm run typecheck
npm run build
```

Tests run at any hour and on any date. One that names a date sets the clock too (`vi.useFakeTimers({ now, toFake: ["Date"] })`); `freshDb()` lets the
times that SQLite fills in follow it.

To put a shareable demo on Cloudflare, see [DEPLOY.md](DEPLOY.md).

### A show day in two minutes

The shared demo (`SHOWSWAP_DEMO=1`) offers three stories on its home page: "I collect", "I have a table", "I run a show". Each signs in to
its demo account and goes through five real pages. A strip above each page says what to look at there. To see it locally, start the built site
with `SHOWSWAP_DEMO=1` and a `DEMO_PASSWORD` other than `showswap`; the accounts of a local seed still have the password `showswap`.

- The stories: `src/lib/demo/story.ts`. The strip: `src/components/story`. `story.test.ts` opens every page at three hours of the day
- **A sentence is only said when it is true.** Each has a pattern that must be on the page, and takes its numbers from there. Otherwise a
  plainer one is used, so the clock of the demo and what other guests did cannot make it wrong. When you change the words on one of these
  pages, that test tells you
- How far somebody is stays on their device (`showswap:story`). The strip costs no database rows
- On a site that is not the demo nothing of it is sent or shown. Only the three accounts see the strip
- Somebody signed in with another account is told on the sign-in page that this signs them out of it, and gives the demo password first
- "Use a sample file" on the import page is on the demo only. The sample can be read, not saved

### Your first real show

Without `SHOWSWAP_DEMO=1` nothing is seeded: the first start makes an empty database, and the pages say that no show is coming up yet.

**Turning the flag off is not enough on a site that ran the demo.** The made-up shows, vendors, cards and accounts stay in its database and look
real: the "Demo data" notice goes, search engines are let in, the dates of the shows stop moving, and whoever knows the last demo password can
still sign in to those accounts. So start a second, empty database. In `wrangler.jsonc`, change both:

```jsonc
"SHOWSWAP_DEMO": "0",
"SHOWSWAP_DATABASE": "live-1"   // any name not used before
```

1. `npm run cf:deploy`. Nothing is deleted by this: the old database keeps the demo and everything visitors added, out of reach until the old name
   is put back. Nothing of it moves over either, so your own account has to be made again. `DEMO_PASSWORD` is no longer read. Do not change the
   name again after this, or the site starts empty once more.
2. Set `SHOWSWAP_OWNERS`, sign up with that email and type the key at `/desk/key` ([DEPLOY.md](DEPLOY.md), "Become the owner").
3. Send the organizer to `/shows/new`. Name and first day are enough. Ask for the number of tables too: with it every page, picture and text says
   "About 30 tables" before it says how many are on ShowSwap.
4. What the organizer hands out that evening is on their show page, under "Invite your vendors": a message to copy, with a link to the short way in,
   and the same as printed slips. Once three people have looked for something that no table has, the message says so with the number.
5. Before the show: the sign for the entrance, and the picture and text to post, which are there from the start: first the day, the hall and the doors, then
   the vendors' names, and the floor plan once the hall fills up.
6. For the next one, "Same show, next date" (`/shows/<slug>/edit/again`, `src/lib/data/again.ts`): one date gives a new show with this one's hall, map, door
   times, entry and text. Nobody is signed up on it; the vendors of last time are listed for the organizer to write to.

### What an organizer can do about a table

At `/shows/<slug>/edit/tables` (`src/lib/data/organizer.ts`), at their own show only: put a wrong booth number right, mark a table "not here today", and send a
note to all vendors (two a day, alerts only, each vendor can mute it). They cannot touch cards, or read holds or messages. The vendor is told who changed what
and when, and puts the number they had just before back with one tap on My case (one that is not on the map they have to type); the organizer then reads that the two disagree. A number is changed at most three times a day at one table, and never to
one another table has: that asks "Swap the two?", and one tap exchanges both booth fields in one transaction (`swapBooths`). Each vendor gets one alert with the booth they have now, and
nobody can put half of a swap back. `moveTables` keeps which card is on which table when both have as many tables, otherwise it is "Not said" again. "Not here" ends when the vendor says they are here, when their table does anything, and at midnight. Visitors only read "Not at the table today". In a search
its cards come last, and it is no booth to walk to.
Nothing of it rings a phone.

**A table that moves** (`src/lib/data/moved.ts`, `booth_moves`), whoever changed the number, on the days of the show and the day before: whoever has an open hold or request there, a number in its line or the table on their walk gets one
alert with both numbers, and the walk, the hold and the number say "was B10" for the rest of that day. Put back within five minutes, it never happened. While the doors are open it rings for a confirmed hold or a number. The organizer reads how many are told, never who.
An alert about a hold or a wanted card that names the booth always names the one the table has now.

**Two words at most** stand together, newest first: while one stands, the organizer is asked "Keep both" or "Take its place", and before a third which one goes (`StandsError`, `organizer_notes.gone`). One that was kept stands alone again when the newer one is taken back or over.

**A word to everybody at the show** (`src/lib/data/word.ts`, `src/components/word`): one line at the top of the show's pages until the time the organizer picked, four a day, on the days of
the show, never for a possible copy. It is not an alarm, and no page may say that everybody has read it. It adds no request: it comes with the page (`withWord` around every page visitors open, because layouts stay as they are after a tap),
with the news a phone asks for anyway, and with the copy of the show. Today's words are kept in memory, so a page reads no row for it.
Off the show's own pages it follows whoever is going, has a number or an open hold, has a table (unless they turned this organizer's notes off) or helps at one: `withWordAlong` around My case and all behind the table. The big board
has it above every scene. A wrong one is corrected (`correctWord`), three a day besides the four: only the newest, while it stands or ten minutes after it was taken back. That is a new word for every phone, marked "corrected".

**On a phone whose owner asks for it** (`src/lib/data/word-ring.ts`, `WordTick.tsx`), off for everybody until they tick "Also when the organizer writes to everybody" in Alerts or on the help page: one ring for each new word, none for a
correction or for an older one that stands alone again, none for a vendor who turned the notes off, and "ShowSwap is not an alarm" always beside the tick. The locked screen has the show's name and none of the organizer's words. There the words stay under
the header, below "Your turn", until "OK": two lines each; on a much enlarged screen only the newest (`WordStays.tsx`). All that stays under the header shares a third of the screen (`src/lib/strips.ts`): "Your turn" first, short where it has to be. The tick is on the phone's row (`push_devices.words`) and in its own note, so it asks nothing more. The organizer reads only "A few phones ring."
Everybody whom the word follows has it as a line in Alerts for the day, made when Alerts is read: it says what became of it, and has a dot only with the tick.

They can also take a table off the show (`takeOff`, `letBack`): `show_vendors.removed_at` hides it from visitors and nothing is deleted. The vendor reads who did it,
keeps cards, holds, messages and notes, and cannot join again until let back. If the number went to somebody else meanwhile, the organizer reads who has it and that this table needs a new one (`lost`). When the two do not agree about a number, the line about it goes once both have the same one, once the organizer's number is somebody else's, or with "D21 is right" (`disagree`); the vendor keeps the last word that day. The name and the booth number stay closed at that show for
every other account until the organizer frees them (`table_stops`, `stops.ts`; gone 60 days after the show). A show where nobody else has a table can be deleted; one with tables can be called off
(`shows.called_off`, `end-show.ts`): its pages say so, vendors and visitors are told, nobody can join or ask for a hold, and it can be put back on.
The picture, its text, the door sign, the big board and every link's picture then say "Called off", and the invitation link says it before any field. Put back on, the picture to post and its text say "It takes place after all" until the
organizer takes the normal one or the show begins (`shows.back_on`).

On the same page an organizer can paste their own list, a booth and a name on each line (`src/lib/data/paper-list.ts`, reading and comparing in `src/lib/paper-list`), and
reads who has joined with cards, joined without, or not joined. A line can name several booths ("A4, A5", "O5–O7"), and one vendor fills one line at most: booth and name together first, then a name
that only one line and one vendor have. A vendor at somebody else's number is "Not on your list" and not counted until the organizer says it is the same one (kept as the third part of the line). Beside each such name: "Add to my list" (`addLine`), "Ask them", and last "Take off this show…" with its own question. After "No, not them" the same three are asked there. The vendor is never told of a list: without a number they read to ask the organizer if they have booked (`NoNumber`).
One field finds lines ("not paid"), and a line opens to be changed or taken out alone (`changeLine`). When the organizer moves a table, its line follows (`paperFollows`), so "They typed" is only said of a number a vendor typed.
A line moved to a number that another line has is refused with "Swap the two?" and "Keep both" (`LineTakenError`): that swap changes the list only. When a third line has the number, `paperFollows` leaves the line as it was and says so. A line with that number and no name is nobody: the vendor gets it, and it takes the number that is free now. "Same booth twice" at the top opens the lines that share a number (`twiceOn`).
**The hall on paper** (`/shows/<slug>/slips?what=hall`, `HallPaper.tsx`, `src/lib/paper-list/print.ts`): the plan with booth numbers, on as many sheets as it takes to read them, and the tables by booth and by name. Only booth and shop; a person or "Paid" is printed only when the organizer picks "My own notes too". Booths with several names are listed before printing and marked on the paper (`doubles`); "Not on your list" is printed with the notes only.
A line taken out can be put back with one tap, until the page is left or the next change (`putLineBack`).
Each line that has not joined has its own invitation (`src/lib/data/invited.ts`), a link to the short way in with a random code, `?i=`. The page reads the booth and the shop (`shopOn`) from the list, never the person, who has paid or a note, and no word from the address. The code stays with its line when the list changes and works for one account; once its table is off the show the line gets a new one.
A link whose code is not in the list any more says so above the form, in the same words for every such code and without the shop's name.
Whoever comes with it gets the booth, however the table that has it came there: that one keeps its cards, has no number, and is told, and so is the organizer. Only the organizer's own table, one they said is that vendor, and another line of the list with that number stay: then the second one joins without a number, and the organizer is told.
Under another name than the list has (`asksWho`), the vendor reads who the invitation is for, and the organizer is asked above the list "Same vendor?". "No, not them" (`notThem`) takes the booth back and gives the line a new invitation. An older link (`?booth=&name=`) fills in the booth while it is free, and nothing else.
The people on the list were never asked, so only the organizer can read it and no other page, count or picture uses it.
Phone numbers and emails pasted along are left out. It can be deleted at any time, and goes 60 days after the show. For a show made with "Same show, next date" the page offers the lines of
the last one: one tap saves them here, "No thanks" is kept, and nothing is saved by itself. Deleting one of the two lists leaves the other. Tables on it without a name are counted apart from who has not joined.

How large the hall is comes from the organizer (`shows.table_count`), else from the floor map (`hallOf`). While fewer than nine in ten tables have listed a card, every page
says "12 of about 200 tables" and "Not listed so far", never "Not here" (`isPartial` in `src/lib/tables/hall.ts`). `shows.parking` is one optional line.
How large a show is comes from `counted` there for the pages, the map, the big board, the picture and text to post, link previews and the saved copy: the organizer's number first ("About 35 tables · 2 on
ShowSwap so far · 3 cards"), and a table without cards is on ShowSwap too. Fewer than ten vendors are never the large number of a picture.

"Lost something, or a problem?" (`/shows/<slug>/help`) says where to go: the organizer's own line ("Where is your help desk?", `shows.help_desk`), else the "Help desk" on the floor map, else the entrance. It also has the way without a voice: show the page, or text 911, which the FCC says works only "in certain locations". "If everybody has to leave the hall" (`LEAVE` in `src/lib/search/place.ts`) is common advice of US fire departments in five sentences, and the search for "fire alarm" or "evacuation" gives the same words, also without signal. No door or way is named there, only the EXIT signs, and ShowSwap never promises to warn anybody. **Somebody who knows fire safety has not read them yet.** Every way to the entrance says that it is not the way when the hall is being emptied.
Unhappy with a purchase: first the vendor, then the show's staff. It keeps no list of lost things. With `?table=1`, `?mine=1`, `?code=` or `?give=` the same address is "Two behind the table".

Whoever reports a table can choose to tell its organizer too, and reads first what the organizer will see: never who wrote it.
A complaint about the organizer never goes to them. When the days of a show change, everybody with a table finds that in their alerts.

`src/app/first-show.test.ts` walks this from the empty site to the day after.

## Layout

- `src/lib/db` SQLite schema and connection (`SHOWSWAP_DB` overrides the file path)
  - Local runs use better-sqlite3. On Cloudflare the server runs in a Durable Object and uses its storage (`durable.ts`,
    `cf-worker.ts`), so SQL must work in both: at most 100 KB of SQL in one go (the schema is longer: `pieces` in `src/lib/db/durable.ts` cuts it), 100 bound values per statement, no custom SQL functions, no long `LIKE` patterns
- `src/lib/demo` demo data, used by `npm run seed` and by the first start on Cloudflare
  - One piece per feature (`PIECES` in `seed.ts`). A demo that is already running gets the pieces it lacks at its next start
  - The demo's cards: `floor-data.ts` holds what 33 tables bring, made by `scripts/demo-floor/make.ts` (`npx tsx scripts/demo-floor/make.ts <folder for downloads>`).
    - Trading cards, their numbers and pictures are from [TCGdex](https://tcgdex.dev) and TCGplayer's lists by way of [tcgcsv.com](https://tcgcsv.com), with TCGplayer's market
      prices of `PRICED_ON`. They do not renew by themselves in that file.
    - Estimates, not sales: worn copies (a share of the near mint price), every slab, and every sports card. The app shows them as it shows any value that came with a collection file.
    - Cert numbers are made up, from high ranges that we take to be unused. None was looked up.
    - `PICTURES_ON` in `floor.ts` turns the pictures of cards that are still to be added off.
    - On Cloudflare the tables arrive a few hundred cards with each request (`continueDemo`), because of the limits there. A card costs nine written rows.
- `src/lib/data` data layer: accounts, shows, cards, lists, cases, search, reservations, messages, want lists, alerts
  - Any feature can alert a person with `notify()` (`notifications.ts`); it shows on `/alerts` and on the bell in the header. A new kind needs a line in `src/lib/ring/bell.ts`: does it ring a locked phone, and why
- `src/lib/importers` CSV importers per platform plus a generic fallback
- `src/lib/pricing` market values: sources, stored quotes, refresh (`getQuotes`, `refreshPrices`)
- `src/lib/floormap` show floor maps: validation, laying out rows, matching the booth text vendors type
- Three rules with one place each: a route reads a body with `readJson` or `readBytes` (`src/lib/body.ts`), which stop in time; a tap that waits on the phone counts as sent only when `ourAnswer` (`src/components/answer.ts`) finds an answer of ours, not a page of the hall's Wi-Fi; typed words lose characters nobody can see in `src/lib/plain-text.ts`. A test fails for each that goes another way
- `src/lib/qr` QR code encoder for the printable signs
- `src/app/_home`, `src/lib/home` the home page. Its hall is an open show with a map, or `example.ts`; the lookup runs on the phone.
  What every visitor sees is read once and kept (`src/lib/data/home.ts`). `public/og.png` is a picture of the example hall, made by hand
- `src/components` design system
- `src/app` pages and server actions
- `video/` sources and output of the explainer video

## Words on the screen

- A `reservation` in the code is a **hold** everywhere a person reads it. `off_site` is "Not at the show" for visitors and "Home" on a vendor's buttons. `on_floor` is "At the table" for visitors and "On the floor" on those buttons; the search takes both. The number on a card says "Not the price. Ask at booth B18." right under it, a list says it once above the first card
- One word for one thing: **My table** (`/my-shows`, everything about having a table), **My case** (`/my-shows/<slug>`), **My walk**, **Sell or trade my cards** (`sell`, one line in the list for both, and for a box from an attic), **Pictures of my case** (one line on My case for `photo`, `glass` and `post`, which lead to each other: `CasePictures`), **Found a box of cards?** (`sell/box`; the vendor is "the table", and no word a newcomer would not know), **Trade up**, **My money and prices** (`told`; a number is what somebody "told you", never an "offer", a "quote" or "overpriced"), **Want to buy it?** (`?offer=` on My case; a card somebody holds out to the table. "People look for it", never "demand", "hot" or "a good buy"), **Someone helping today?** (`help`; whoever stands behind the table for the vendor "helps", and is never "staff", a "co-vendor" or "assigned a role"), **Take a number** (a "number" is a place in the line and never holds a card; people "wait" and are "called", never "queued", "ticketed" or "skipped"; "I'm free" is the vendor's button), **Ring my phone** (a phone "rings"; never "push", "notifications" or "enable"), **Sent along** (`along`; a friend "looks for" a card, never "carries" or "hunts" it), **Two binders** (`binders`, two people at one table; never a "session" or a "match"), **Across the table** (one screen for two people; the vendor's side is "Ask a customer". The other one is "they" or "the person opposite", and it is never a "translator": it knows a fixed set of phrases), **Photo of the case** (`photo`; a card in it is "marked", never "tagged" or "pinned", and one without a mark is "not listed"), **What do I say?** (`src/lib/say`; its second half is "Try it once first", the vendor in it is "the pretend vendor", and it is never a "script", a "simulator" or "negotiating"), **Dig here** (`dig`; the vendor's side is "Boxes nobody lists", never "bulk" or "unlisted inventory"), **New on the tables** (`new`; a card is "put out", never "fresh" or "just dropped"), **Put it out** (one tap from a finished deal into one's own case), **Before the doors** (`before`, a vendor's round of other tables), **Your table in three minutes** (`quick`, the short way to a case), **Slips for tables** (`slips`), **What this hall is missing** (`edit/missing`; an organizer "invites" a vendor, who says "Sign me up" or "No thanks"), **Cards you may like** (`warm-up`), **Cards just to see** (stamps, `trail`), **Kids’ hunt** (`kids`), **Use another phone** (`account/phone`; the other device is "let in", never "linked", "paired" or "authorised"), **Spare key** (never a "recovery code" or a "backup"), **Can’t get in?** (`/in`; an owner of the site makes "a link", never a "reset token"), **Sign out my other devices** (never "sessions"), **Share a lot**, **Three-way trades** (`loops`), **Hunt together** (`together`; the people in it are "friends", never a "team" or a "party"), **The ones that got away** (`got-away`; a card there is "not marked sold", never "still there"), **missing cards** (never "holes"), **What visitors see**, **What people ask for**, **What I buy**. People at a show are visitors and vendors; nobody is "vending" or an "attendee"
- A card in somebody else's case is **shown for a collector** to the public, **not yours** to the vendor and **in the case at A12** to its owner. Never lent, consigned or deposited: those are words of contracts
- **The glass** is what lies under it, for the vendor alone: a card is "in the glass" or "behind the case". The plan of it is **Lay out my case**, a place in it is "Back row, 3rd from the left", a card in the photo is "marked"
- Everything that is not the next step is in one folded list per page (`src/components/WayList.tsx`), grouped by what people want to do: "Find cards", "Sell or trade mine", "Around the hall", "At my table". Never by feature
- A red mark is for something waiting: hold requests on "My table", unread messages on "Inbox", a plain dot on the bell. Numbers elsewhere are said in words or in grey
- What an action did is said in one sentence, and the focus is never on nothing after it: `src/components/aloud.tsx`, the only place for either. A form uses `useAloud` instead of `useActionState` and its action answers with `said` (or `message`) and, where something else is next, `at` (an id); a page that shows an answer has `<SayAloud>`. In My case every sentence and every place for the focus comes from `my-shows/_lib/caseSays.ts`. Nobody who sees the page notices, except that an answer out of sight comes into view
- Links use `src/components/Link.tsx`, not `next/link`: it does not fetch ahead, which on pages drawn per person costs a request per row and saves nothing
- Filtering a show by "For sale" or "For trade" includes cards that are both (`intentsFor` in `src/lib/types.ts`, also offline)
- A list of a show's cards has what can be seen now first, then what is on hold, then what is not at the show, then what is gone (`inOrder` in `src/lib/data/sheets.ts`, `sortLikeCase` for the phone)
- Whoever brings a file for a show puts all of it in the case with one button. "Pick which ones I bring" is the link below it
- Several of the same card are "5 copies" in one row. Sold and Traded are for one copy unless the hold was for several; the row stays until the last one went (`src/lib/data/copies.ts`)
- **"I need 4"** (`reservations.asks`, `copies`; `src/lib/data/playset.ts`): the hold form asks "How many?" only when the card says "More than one" or a want needs two or more (`severalWanted`), 20 at the most. The vendor reads "Judy asks for 4. Your list says 6." and can keep fewer, or more than the list says, which corrects the list. Whoever asked reads how many are **kept for them** and never how many there are, neither in the form nor as an error. "Sold" asks how many they took; that is so many sold rows, tied by `show_cards.gone_with`, and Undo right after brings all of them back. The limits on waiting holds count cards, not copies. "I bought it" for fewer than are held leaves the rest on hold (`endBoughtHold`). A slab, and an old hold without a number, is one
- **Pieces** (`piecesToo`): the vendor's own counts say "156 cards, 157 pieces" where a card is there twice. Public counts are of cards; a sum of pieces beside them would tell how many copies there are, so no `VendorSummary` or `ShowStats` has one
- After a form is sent, what came of it is seen under its button, not only said aloud (`ActionForm`).
- "On hold" on several copies puts one aside (`show_cards.held`), and so does a yes to somebody who asked. The row reads "8 copies, 1 on hold" to the vendor, and is on hold for others only when no copy is free. Visitors are never told that one of several is held
- How many copies there are is the vendor's business: public pages say "More than one", unless "Show how many" is on in Booth details (`src/lib/data/copies-shown.ts`)
- Hold requests that wait are the first line of "Needs you now", in one line that names who asked last (`caseTop.ts`). Unread messages about the table are one line below them
- "Sold 2" and "Traded 1" above the cards list exactly those by name. "Pack up" names them too, My cards says Sold or Traded, or "1 sold, 3 left" (`wentOf` in `src/lib/data/copies.ts`), and "Add cards" leaves out what is gone. The number by a vendor's name is what is still there, on every page (`casesSay` in `src/lib/data/vendors.ts`); after the show it is what was in the case. All of it is read from the entries, so Undo needs nothing more
- A sale outlives its row: when the vendor leaves, takes the card out or deletes the show, `sales_kept` says that it was sold (`src/lib/data/kept-sales.ts`). Whoever asks "was this sold?" uses `MARKED_GONE` in `src/lib/data/handed.ts`, not `show_cards` alone. Joining again brings the sold rows back
- "Sold it" inside "Change" in My cards is for a sale between two shows (`src/lib/data/sold-home.ts`): the same mark, with no show. A card that is in a case is asked about first, and is sold there. No buyer and no amount is kept
- **"245 cards here", "6 sold or traded"** in My cards (`countHere` in `src/lib/data/cards.ts`): the list opens with what is still here, the link (`?gone=1`) has the rest with Undo. "Still here" is one rule, `STILL_HERE` in `src/lib/data/handed.ts`. Of four copies with one sold the card is here, with three. The file of "Download my cards" has everything, with "Sold or traded" beside it
- **"What went, all shows"** (`/my-shows/what-went`, `wentByMonth` in `src/lib/data/sold-list.ts`) is linked from My table after sales at two shows: by month, each card under the show where it went, what was sold between shows under "Without a show", and a file. No amounts, no total of values, and no empty column for them
- "Download today's list" (`/my-shows/<slug>/sold.csv`, `src/lib/data/sold-list.ts`): the vendor's own sales, copies and who marked them, and no price. `tableOf` and `skuOf` are the one place for a card's table and SKU. `/my-shows/<slug>/sold` is the same list as a page, with Undo: "Sold" on My case, the packing list and the helpers' page lead there
- After "Traded" one optional line asks "What did you get?" (`src/lib/data/took-in.ts`). The answer is an ordinary card in the case and in My cards; `took_in` keeps only which card it came for, for "Clemente out, Koufax in". A trade through the site says the same by itself (`tradedFor`), at packing up, on the page of sales and in its file; what came in stands at the top of My case until it is added or "Do not add it" (`leaveDeal`). Undo asks if it goes too. Money is never asked
- **Bring over my last case** is offered while nothing in a case is available or on hold and an earlier one has cards that can come, each where it was (`src/lib/data/last-case.ts`). Sold rows that came back with the vendor do not count: `countCase` says what is there and what is gone, and `caseCount` puts it in the same words everywhere. A show that shares a date is no last case: there the offer is to pick from it
- **One card, two shows on the same day** (`src/lib/data/same-day.ts`): `addCardsToCase` throws `SameDayError` with one question for all of them before anything is saved, and `saying(answer, …)` hands on the answer. A new way into a case goes through that function. "Decide later" is no state: undecided is what the cases show more of than there is, and `/my-shows/<slug>/both` asks again. Of several copies `show_cards.part` says how many a case has, and `away` that the last free one is held at the other show
- "Add cards" stays open after adding. "Graded" and "Highest value first" are there from 31 cards in a collection on
- After "Sold" from a search on My case one line says so and has "Undo". Undo of a sale brings back the holds that it ended, and says so to whoever had them (`reservations.was`, `holdsBack`)
- "That wasn’t me" under a hold the vendor closed (`notMyHold`): the hold is cancelled, `reservations.not_me` keeps what the vendor had said, and it counts in nobody's record until they say it was them after all. Not for a trade, nor for a card they have added.
- "Your channel" under Account (`users.channel`, `src/lib/channel.ts`), only asked of somebody with a table: one link on the case, to a channel on a site of that list, written anew from its name. Every other address is refused.
- "When are you coming?" has the hours of the show's days to tap (`src/lib/route/tap-hours.ts`), from the door times and never made up. Free words stay, and a time after closing is said before sending.
- "Sold" never says by itself that whoever had the card on hold is the one who took it. For a held card one question comes, on My case, the pack list, the camera and a helper's phone: "Who took it?", their name or "Somebody else"
- Text is drawn with stand-in fonts of the same width until Archivo has loaded (`@font-face` in `globals.css`), so nothing jumps. A new font or width needs new numbers there

## Get back in

The site sends no e-mail, so these are all the ways into an account besides email and password. The rules and the attacks they answer are at
the top of `src/lib/data/ways-in.ts`; the page is `/in` ("Can't get in?"), the rest is under "Password and devices" on the account page.

- **Use another phone**: a signed-in device shows a code for two minutes. The other one scans or types it, sees whose account it is, taps yes and shows a
  two-digit number, which has to be typed on the first. One wrong number ends it. A device that is signed in already is refused
- **Spare key**: sixteen characters, made with the password, shown once, kept as a keyed hash. With the email it sets a new password, once. Offered on
  the start page, and by one alert to whoever signs up on the way to another page
- **A link from the owner of the site**: `/desk`, "Let somebody back in" (see `DEPLOY.md`). Works once, for an hour

A code or a link stands behind the `#` of the address, which no server is sent; nothing happens by opening it. Every new password signs out all other
devices, stops their ringing, and ends codes, links and the spare key from before. Each of these leaves an alert. Demo accounts are shared, so
none of it works for them. `sessions.via` remembers how a session began: after any of these ways `/desk` asks for the owner's key again (`atDesk()`).

## Trade proposals

An attendee offers cards from their own collection for cards a vendor marked for trade (`src/lib/data/trades.ts`,
pages under `src/app/trades`). Proposals, counter-offers and answers live in the message thread. The collection stays
private: the vendor sees only the cards put into a proposal. Accepting makes ordinary confirmed reservations, and "Trade
done" marks the vendor's cards traded. There is no money field: any difference is settled at the table.

- **"Trade done" is the vendor's word** (`trades.says`). The other person reads "Vintage Vault says you swapped the cards", with "Yes, we swapped" and "No, we did not swap" (`src/lib/data/trade-happened.ts`), and gets one alert, first in the line on every page. Until they answer, nothing says "Completed", what they gave stays theirs in My cards (marked promised), the vendor cannot add it (`deals` in `handover.ts`), no passport says it moved, and "What now?", My table and Trades ask. Taking the vendor's card is a yes as well (`saidYes`). Without any answer it stays like that: the trade counts as the vendor says, and the question stays on the trade. After a no the trade counts for nobody, their own cards are theirs again, and both read what each one said. ShowSwap does not decide who is right. The vendor gets one alert, can answer "We did swap" once (`tradeStands`), and can add nothing. If they had added the card after an earlier yes, that entry goes, with its passport; one they have worked on since (a note, a case, sold on) stays and says "Disputed", on its page and in the passport, also at its next owner (`copyDenied`, `passport_pages.disputed`). "We did swap after all" clears that.
- **"We swapped the cards"** lets the other person say it first (`saySwapped`). It is a question to the vendor and moves nothing: the trade stays agreed, the cards stay on hold, and only that person's own walk leaves the table out. They can take it back; the vendor answers "Yes, we swapped" or "No, we did not swap", and without an answer it never becomes a yes.
- **Whoever says it first is told to ask for the other tap** while the two stand together (`askThem` in `trades/_lib/state.ts`). Until it comes, "What now?" says so in one line, on that day only (`tradesTheySaid`, `loopsTheySaid`).
- **When two answers disagree** (the vendor says yes and the visitor no, or the other way round) both read the same panel (`src/components/Disagree.tsx`): what each one said and when, both cert numbers, "ShowSwap counts no trade as long as you do not agree", and what to do now, with the way to the help desk. "I still have it" stands right there (`stillMine`): it takes back one's own answer, the vendor's card is for sale again, and the other side reads that it was taken back. "Report or block" and "Lost something, or a problem?" each have one line that leads there. No verdict, no mark on a profile, and no message to the organizer.
- **"They have my card"** (`src/lib/data/still-out.ts`): after an agreed trade was stopped by somebody else, one quiet line asks "Do they have your card already?". Said once per trade, until two days after the show, it opens the same panel with the same steps for everybody in it; the other one is told and can answer. Until "I have it back" the card reads "Not with you" in My cards, is on hold in a case, and cannot be promised to anybody else. Whoever stopped the trade is asked nothing, and a plain stop stays quiet.
- **"This is not the slab we agreed on"** (`notTheCard` and `answersOf`, for three `wrongCard`): beside every yes stands which number the label must have. After a yes, also with the card in My cards and until 14 days after the show (`WRONG_DAYS`), whoever got a card can say that it is another one. It opens the same panel with both numbers, the other side can answer, and "It is settled" ends it. It changes nothing: the trade counts, no card moves, no table has a mark, and only the people in the trade read it. Once the giver says yes to it, both read one sentence on what to do.
- **Giving a card back** (`src/lib/data/given-back.ts`, and `givenBack`, `bothBack`, `haveAgain` in `trade-happened.ts`): one side says it, the other is asked, and only their yes makes it so. "I gave it back" asks the owner "Do you have your Lugia again?". Until the yes nobody can sell that card: it is marked in My cards and in the case on both sides ("Victor says it was given back"). With the yes it is its owner's again, and for sale if it was. It never brings back what was given for it: that card has its own question, and "No, we did not swap" is closed from the first word on. "We both have our own again" asks the other side in the same way, and the trade counts until they say yes. After a no both read the page for a disagreement, with what each one said and when. While it is open the advice, the copy, "What now?" and the account page all count it. A claim can be taken back until the yes. No answer never becomes a yes. When the other one has deleted their account, whoever stays can say what they have themselves ("I have my Lugia again"), and nothing is said about the one who left. "I have it again" on a card's page is the seller's word after a sale, and does not reach a card that went in a trade as long as the other one has it in My cards. Between three it is the same, card by card (`legAgain`). Trades from before this, where the card had moved with the first word, read as they did.
- **Deleting an account with an open trade** (`src/lib/data/unsettled.ts`): the account page names it and leads to `/trades/copy`, made to be printed or saved. Nothing stands in the way of deleting. Whoever stays is not asked to wait for somebody who left, but reads what they can do alone.
- **Easy words in trades:** you "swapped the cards", and a trade is "stopped". Not "changed hands", "called off" or "settle a difference". A passport says "New owner", for sales and swaps. A number from the owner's own file is always followed by "Nobody has checked it."
- **Two buttons ask once, in place** ("Take this back" on a trade of your own, "Stop this trade" on an agreed one; `ask` in `TradeActions.tsx`). The other side hears nothing before the yes. Without JavaScript they act at once.
- **No card to give yet?** One line in the trade itself adds it to My cards and picks it (`addTradeCard`), read like the vendor's quick line.
- **Many holds at once:** with some still waiting, the pick list says how many more you may ask for at the show (15 is the most). Under Holds one button takes back all unanswered ones at a table, and leaves what they already hold for you (`takeBackWaiting`).
- **The state of the newest trade** stands at the top of its conversation, for both. A hold is named there only when it is still open beside it, or was asked for later.
- **A promised card** (`promisedBy`) is marked in My cards from the agreement on, and is off the round, the questions sent ahead and the counts of the selling list. It stays written there and is back when the trade is stopped or did not happen. In a vendor's own case it stays in sight.
- **Cert numbers** of the slabs are on the page once both have agreed, as they were at that moment (`trade_cards.cert_number`), never before. They stay when the trade is stopped, together with who agreed, who stopped it and when, for two and for three people.
- **"Who gives more"** (`givesMore`) names a sum only when every card in the trade has a value.

It marks what the attendee gave as well (`src/lib/data/gave-away.ts`), once they have said yes: from then on no card counts as theirs for a
selling list, an offer, a hold or a question they sent ahead. Nothing is deleted. "I still have it" on the card's page undoes the mark, and the
other side cannot add the card any more unless they have already. In a three-way trade each speaks for their own card only (`finishLoop`, `loop_legs.says`): it is marked traded and can be
added by whoever got it, the others are asked, and it is done once all have said so. "No, we did not swap" ends it for those who have not.
Once all three are in, each reads all cert numbers, and after a no all three read the same page with every answer (`LoopView.record`), also later; nobody else can open it.

## The ask log

Searches at a show are counted by person (`src/lib/data/asks.ts`): the browser reports a search once its results have been
on screen (`AskBeacon`, `POST /api/asks`), so searching never waits for it. Vendors see at `/my-shows/<slug>/asks` what
nobody has, next to what they own; the organizer sees the totals at `/shows/<slug>/edit/asks`. No account is stored with a
search, nobody sees one until `MIN_ASKERS` (3) different people made it, and all of it goes 60 days after the show. What stays
is which kinds of card were missing, in steps and without words (see "What this hall is missing").

## What becomes of a hold

- **Every ending is told once** (`src/lib/data/hold-news.ts`): yes, no, let go, sold or traded to somebody else, out of the case, left at home, the vendor left the show. Also to somebody who had asked and got no answer. One alert per hold; when things change, the old one goes and the new one is unread. Never who got the card. "2 other copies here" when there are any. The vendor gets one line when somebody they keep a card for taps "I can't come" (`tellNotComing`): no ring. "I'll be late" is a message.
- **How long:** a vendor names no end, so nobody is told one. `KeptForYou` says "No end time promised." with "I'll be late" (a message that is written already) and "I can't come", the same on the card, under Holds and on the walk. The vendor reads "You decide how long you keep it."
- **"Undo"** beside a hold that was closed as sold or traded opens it again as it was, for an hour (`undoHoldSale`). A table without a number at a show that is open is asked for it right below the first hold (`SayBooth`).
- **For somebody at the table** (`src/lib/data/aside.ts`): after "On hold" one optional line asks "For whom?" and "Back at"; a helper has "Put it aside" with the same line. Only the vendor and the helpers of that day read it, and nothing else in the site reads `aside_words`. A row goes when its card is sold or let go (the trigger `aside_over`) and when the doors close (`until`, `sweepAside`). That the time is over ends nothing: "Needs you now" asks "Let it go?". Holds lists what is aside, and the packing list has it under "Still promised" with the same line.
- **Asking again:** after the second no, or after taking it back three times, the card says "They said no twice. Go over to booth G14 and talk." and `requestReservation` refuses (`askedEnough`). Sales, deals and a card that left the case do not count. "We swapped the cards" can be said once more after a no (`saidEnough`).
- **Where:** one line under the header of every page, below a number that still runs and above one that has ended (`LineStrip.tsx`), and "New" in Alerts, until they press OK or open the card (`holdWaits` in `news.ts`): having had Alerts open is not enough. "Casey says you did not swap …" and "… you have their card" (`notKey`) stand above everything else there and come first in "What now?", until their page was opened or it is settled, and until two days after the show. An open page has it as soon as that phone hears of it, read out loud once. The page of the card says "Vintage Vault can't hold this one".
- **How an open page hears it** (`src/lib/data/news.ts`, `src/components/line/news.ts`): it rides on the questions that phones ask anyway (`?of=line`, `?of=table`, `?of=meet`), with `&n=` what the phone knows. Each person has a counter in memory; while it is the same, nothing is read. A phone without a number asks every 45 seconds, and only while its owner waits for something: an open hold, a conversation of the last seven days, or a table at a show today. New messages and the count at Inbox come the same way.
- **Behind a table, on any page** (`stirTable`, `sayAsks`): the vendor, and who helps there today, hear "Nina asks you to hold Al Kaline" and read it in the same place until OK. Holds are said together, at most once a minute, and a helper hears only of those they may answer. "Number 5 is waiting at your table" is said for the first of a line; My case and the helper's page say every number. No row is written for it.
- **Yes, no and wrong** each have a sign of their own shape (`YesNo` in `icons.tsx`; "!" on every error, `globals.css`), so nothing hangs on color. The line on top of every page names up to three answers at once (`signsOf` in `src/lib/hold-words.ts`), and what became of a trade: "Trade agreed" with the tick and the booth (also when everyone is in for a three-way trade), refused, stopped. An agreed trade takes away an earlier no to a hold on its cards.
- **A question about a card** stays under "Needs you now" and in the inbox until the vendor writes back or taps "No answer needed" (`threads.asks`). Having read it is not enough. Under the empty box "Use an earlier answer" opens the vendor's last three answers at this show, without thanks and greetings (`earlierAnswers`). A tap fills the box and never sends.

## Bring it, and the packing list

On a card that is not at the show, "Bring it, I'll come see it" is a light promise, not a hold (`src/lib/data/bring.ts`).
The vendor sees who is coming and when, everyone else a count. `/my-shows/<slug>/pack` (`pack.ts`) ranks the vendor's cards
by agreed trades and holds, people on their way, hold requests and want lists; a tick sets the card's location and answers
whoever asked. Any other change of location or status answers them too (`settleBring`). Ticks wait in the browser until
there is signal. `?way=home` is the same list for packing up.

## Finish my set

`/sets` works out from card numbers which sets a person is building and which numbers they still need, and `/sets/<id>` shows
one as binder pages whose empty pockets glow when that card is at the chosen show. `src/lib/sets/identify.ts` reads a set and
a pocket from the set name and number; the answer is stored with every card in `card_slots` (raise `SLOT_VERSION` when a rule
changes and every card is read again on the next start). `src/lib/data/set-room.ts` matches missing cards to booths. Names of missing
cards come from cards in cases and from TCGdex, which is asked after the response and cached in `set_lists`; nothing waits for
it. Vendors see which of their cards at least 3 different builders coming to the show are missing, never who or how many.
A set and a want can have one note, "For whom, or a note" (`src/lib/data/note.ts`): it is in the list and said at the stop of the walk, to its owner alone. `builtSetsOf` leaves it out.

## Dig here

Some boxes will never be listed card by card. A vendor says what is on the dividers and how the box is sorted ("Boxes nobody lists"
on `/my-shows/<slug>/boxes` and on the three-minute table), and people missing cards from those sets are sent to it. Every answer
says that nobody has listed what is in the box.

- `src/lib/dig/boxes.ts` is pure: it reads the dividers, decides whether a box fits a set and puts missing numbers in the order of the box. A set by name makes a stop. A sport with its years only makes the table worth asking, on the set's page.
- `dig_boxes` has one row for each vendor and stays from show to show. A box from "Find it in the box" is offered to be said with one tap; nothing of it is public before that.
- "Dollar box" is a price and is refused, in one plain sentence, with one tap that saves the rest in whole phrases (`withoutPrice()`). The table's line and the kids' line take it: whether it may be said as a name is one switch, `src/lib/dig/dollar-box.ts`; a search for it lists the tables with boxes. Every name people have for such a box ("monster box", "5 row", "bulk", "commons") does the same: one list, `src/lib/dig/names.ts`, which a pasted list reads too. How a box is sorted may be left open.
- What was typed and not saved stays on the phone, for that account only, and "Not saved yet" stands beside it (`src/components/typed.tsx`). A box taken off the page stays there too, for "Put it back" (`TakenOff.tsx`).
- No price anywhere. "Dollar box" is one, so it is refused as a name, and left out when a private box is said with one tap.
- Missing numbers come from a set on `/sets`, or are typed ("4, 17, 23-30") or pasted. A typed list is the whole set as far as ShowSwap knows: it claims no checklist.
- On the walk a box is a line at a stop that is there anyway, or a stop of its own: at most three (`MAX_DIGS`), after the stops with cards. `walks.dug` has the ones that are done.
- `/shows/<slug>/dig/<showVendorId>` is the list to dig with. Taps are ticks of the set (`set_ticks`), kept on the phone until there is signal, and the page opens without it (`src/components/dig/kept.ts`, `src/lib/pocket`). "Add to my cards" turns this show's ticks into cards.
- A search names the boxes with that set (`boxesFor`): a line under the cards, or the first answer when there are none. Years cover each other, so "1958 Topps" finds "1950s Topps". The search over all shows and the copy without signal do the same.

## What now?

The top of a show page answers one question: what should this person do next? One sentence with the reason in it, one button and
"Not now"; what comes after that is folded. Everything else at the show is in one list behind "Everything at this show"
(`src/app/shows/[slug]/_components/WaysIn.tsx`). The page itself shows six vendors and six cards; `?all=1` is the whole list with its filters. A new page of a show gets a line in that list and,
if it can be the best next thing, a fact here. It never gets a tile.

- `src/lib/data/what-now.ts` gathers facts with the summary functions that exist: the walk, holds, trades, three-way trades, lots, last call, sets, looks at cards, taste, stamps, packing; for a vendor and an organizer their own.
- `src/lib/what-now` is pure. `words.ts` says and weighs each fact, `index.ts` ranks them: what is lost by waiting × how soon × how sure × how near × how much they showed they care. Every suggestion carries those numbers. One subject is said once, and the same moment gives the same answer.
- "Not now" is kept in `what_now_passed` for an hour. It comes back earlier only when it has become more pressing.
- The page asks `/api/what-now/<slug>` again every two minutes while it is looked at, and when somebody comes back to it. Without signal it names the next booth of the saved walk.
- A vendor who has somebody's cards in hand and waits for their yes (`lentAsks`) comes before everything, at the very top of the show's page.

### What a page offers, and when

Fewer lines, each said once. A line is in sight when it has something for this person now; what is good to have is folded under a name that says what is
in it; nothing is taken away. Before adding a line, find its row here.

| Page | In sight | Folded, one tap away | Not offered |
| --- | --- | --- | --- |
| The show | search, one "What now?", six vendors, six cards | "Everything at this show" | the way to a table a second time at the foot |
| "Everything at this show" | My walk, My money and prices (until the show is past), Last call, Sell or trade my cards, Across the table, New on the tables, Floor map, "Here together? Split the hall, and agree where to meet" (`together`; the search of the show leads there from "meet" and "find my group"), For a child (the kids' hunt while there is one, else the tables glad to see kids; at every show to come, also while no table says so), "Lost something, or a problem?" (always), My case or Set up my case, Give my cards to a vendor for the day (signed in, without a table); and any line that holds something of theirs (`mine`) | "More" at the end of each group (`rest`): What do I say? (only for somebody without a hold, a table or cards here), Three-way trades (for somebody with cards to trade), Trade night, Guess the grade (while a label is covered), Cards just to see (while there are any) | Cards you may like, while "What now?" right above has it as its button; Trade up, Two binders, Next to one in a slab, The best copy, a lot to share: each is reached from the card or the table it is about, and its address works |
| The organizer's part of it | "Your tables", details, floor map, what people ask for, what is missing; "Same show, next date" once it is over | entrance sign, the big board for a TV, slips, picture to post | the folded ones once the show is over |
| A card | where it is, one button, My walk, What did they tell you, Show it, the vendor, the booth, a message; What do I say?, next to "Ask the vendor for their price" or in the panel of their hold, for somebody who may be new | What it's going for (its line has the range), and in it What do I say? for everybody else; trading up and a second pair of eyes ("Other ways to get to it") | more than two other cards of the table on a phone |
| A vendor's case | "How to walk there" when the booth is on the map, "Busy? Take a number" or the number somebody has, photo, what to talk about, the cards at the show | what they buy, boxes, the way there, cards not at the show, sold or traded | a number while nobody is at the table, close to closing, or after "No numbers today" |
| My walk | the next stop, with one line "Too busy here? Take a number" (with What do I say? for a new account), the map, three stops after it | the other stops; what to pack, once the show is on | |
| My case | who waits with a number and "I'm free", while somebody does; "Do you have…?" and "Want to buy it?", which is there from the day before the first day on (one field, two questions), Needs you now, four tools of the day, the cards on the floor; two rows each of the others on a show day | "Everything for this show", and in it "More": boxes, cards of others (at the top when their owner wants them back or the show is about to close), laying out, photo, covered labels, placards, sign, picture; "No numbers today", with the booth details | before the first card all that needs cards: there are the ways in, the booth and "Leave this show" (`bare`). Not for a table that only buys, has boxes or somebody waiting |
| Account, "Password and devices" | "Use another phone", "Sign out my other devices" | "Make a spare key", "Change my password" | all of it on a demo account, which says why |
| The start page of somebody signed in | "Write down a spare key", until they have one or say "Not now" (`wantsSpareLine()`) | | on a demo account |
| Sign in | one line, "Can't get in?" | the three ways, on `/in` | that line when it is a demo account |
| My cards, one card | where it is, when it is in somebody else's case; for sale or not, the note, Save; a slab to hold it next to, when one is in the hall they are at | its details (open while set or number is missing), what it's going for | |

"Ring my phone" is one line with a button and "No thanks", in sight only while somebody waits: with a number, after asking for a hold, on My case while a hold request or a number waits, in the inbox while a message about a show that is on is unread. The alerts page always has it.

`WayList` (`src/components/WayList.tsx`) never folds a line that is `mine`, one that is named on the closed list (`outside`), or one line alone.

## My walk

`/shows/<slug>/walk` gives a signed-in person one route past every booth that matters to them: want list matches, open
reservations, agreed trades and cards added with "Add to my walk". Stops are worked out on every request
(`src/lib/data/walk.ts`); only what the person did is stored. `src/lib/route` holds the pathfinding, the turn-by-turn
wording and the reading of free-text arrival times ("Saturday around 2"). A time that is not plain is shown, not used.

- A card they have now leaves the walk however it came onto it, and nobody they hunt with looks for it (`have-now.ts`): a copy in My cards that came after they asked, in the same printing, or a number that is ticked or off their missing list (`walk_cards.hole`: it was a missing number then). Only a card with a set and a number can be told; holds and trades stay.

- A hold for another day of the show stands under the walk as "Also asked, for another day", with "Put on this walk". One whose time cannot be read as a day is on the walk.
- While a number of theirs is next or called, that table leads the page and the answer to "I'm here" (`turnAhead`), and the order of the walk stays.
- The way to the next stop is the numbered `Steps` (`src/components/route/Steps.tsx`), the same after "I'm here" and on Last call.
- "Done here" with a hold still open at that table: one line at the next stop says so, with one tap to take it back (`StillHeld`).
- "Change the order" above "After that" opens `walk/order`: every stop with "Go here first", and each card's figure with its source, which the walk itself never shows. The visitor chooses, the site does not rank and adds nothing up. The choice is `walks.chosen` (`goFirst`), the latest first, also from the evening before; it ends when they have been there, put it off or tap "Back to the shortest way". A stop with a time that comes later for it says so, and nothing moves by itself.
- With large text (from about 115% on a 390 px phone) nothing sticks: "Done here" comes after the numbered steps, and the focus goes to the next booth, or to "That is everything on your list".

## Hunt together

Two to five friends at one show share the tables (`/shows/<slug>/together`). Whoever starts gets a link and a QR code; joining needs an account and a yes to one sentence: the others see a first name, the wants and the missing numbers left ticked and the next stop, nothing else.

- **The split** is `src/lib/hunt/split.ts`, pure. Every table goes to one person so that all are done at about the same time, with the walking distances of the route planner. A table with a hold, a trade, a card added by hand, a box to go through, a private want or "I'll go myself" stays with that person, and nobody else is told why. A shared missing number is anybody's to look for, also after "Finish my set" has put it on the walk. The tables are split evenly first, and only then for a short way: of four two each, of fourteen nobody has fewer than five. People remember what is theirs, so an arrangement only changes when somebody joins, a table has nobody, somebody has none while another has one to spare, or the last one is done ten minutes sooner. The table somebody is on their way to is never taken from them: when a friend has to go there as well, both go. Opening a page changes nothing, and the group page counts the stops of the walk (`tablesAhead`). `src/lib/data/hunt-day.test.ts` plays whole hunts.
- **The walk** asks `src/lib/data/hunt-share.ts` at the end of `collect()`. Without a group that is one row. A table a friend goes to stops pulling, and a friend's card becomes a reason of its own (`friend`), which vendors, table lists and "What now?" never see.
- **Missing numbers** of the sets they build are shared set by set or number by number (`hunt_people.sets`), and are looked for like wants. Friends read one line for each set, "151: 4, 17, 23-30". One they have by now, or in a set they stopped building, is gone from it; a new one is private until it is ticked.
- **Answers**: one row for a card (`hunt_looks`), the latest counts. "Ask them to hold it" is an ordinary hold in the name of whoever wants the card. If a friend is done at a table without an answer (`hunt_people.quiet`), the table does not come back by itself: the page says so, with "I'll go myself". A card put out there later does bring it back.
- **One alert, no photos, no location.** Where and when they meet, set or changed by a friend, is an alert (`meet`, a newer one takes its place) and a line on every page of the show until that time (`huntMeeting()`, in the layout of a show; an open page asks `live?of=meet` once a minute). The place is one on the map or a booth, typed, also one that is on no map; its number stays as it was said when that table moves. "Now" is chosen already and stands for half an hour (`MEET_NOW_MIN`).
- **"On my way" or "Later"** (`answerMeeting`, `hunt_people.meet_says`): one tap of each of the others. Whoever asked reads "Kai: on my way, 2:14 PM" or "Kai: no answer yet" on the page of the group, the walk and that line; the others only what was answered. It rings nobody and writes no alert. Never "seen": that would tell on somebody, and does not mean that they come. Another place or time asks again, and answers go with whoever leaves.
- **No photos.** A photo would have to be stored for other people to load, which is neither cheap nor private enough here.
- A friend's link asks its question also in another group. An empty one is left without a word, one with people after a yes that names them; ticks and name come along.
- A link that does not work says the same whether the group is full, over, closed, or has somebody in it the reader is apart from. Leaving, a block and a pause take out the person's row and answers. `sweepHunts` deletes groups two days after a show.
- Without signal the saved walk (`src/lib/pocket`) has the friends' cards, the meeting point and what was answered by then, with its age. Answers need signal.

## Send your list along

Somebody who stays home ticks up to five wants on the want list ("Can't go? Send this along"), picks the show and sends one friend a link. When the friend says yes, those cards join the friend's own walk as tables list them ("For Casey: Lugia"), and one tap at the table says what happened: "Found it, ask Casey", "Not what Casey wants" or "Got it for Casey". A question reaches Casey with the card as it is listed, its market value and the source, and the answer (yes, no, "call me") shows on the friend's phone within seconds. Both sides meet on `/shows/<slug>/along`. Data: `src/lib/data/along.ts`, words: `src/lib/along/words.ts`.

**Try it on the demo:** `fan@showswap.test` looks for a card of `priya@showswap.test` on My walk. Open Sent along as Priya in another browser and ask.

- **Who sees what.** The friend: a first name (a table goes by its name) and the wants that were sent, as they read now. Paused is not looked for, deleted is off the list, changed is looked for with the new words. The one at home: what the friend taps about these cards, never a booth, a walk or a place. The card itself is in the show's public list, so somebody who searches for it can still tell which table a question came from.
- **One link, one friend.** It is used up with the yes, can be taken back, and ends with the show. One that does not work says so in the same words, whatever the reason. A want is with one friend at a time for each show, so nobody comes home with two.
- **The walk** (`carriedOn`, called by `collect()`): the friend's own wants come first. A card at a table they go to anyway always joins; at most five tables are on the walk for friends alone, the others come in as those are done. When going to them is more of a way round than a packed aisle is worth (`detour`), the ones off the own route come after the own stops. A line above the walk says how many there are. Somebody who carries nothing costs one lookup in an index.
- **Alerts:** one for a question, once for each card. "Got it" and "not this one" wait on the want list and on the page.
- **"Got it"** takes the want off the list only when its owner says so, up to two days after the show. No money is asked or kept. A friend who put the card in their own collection hands it on with a handover.
- **Without signal** the saved walk has these cards and their buttons. A tap waits on the phone (`src/components/along/tells.ts`, only numbers), is sent to `/shows/<slug>/live` and goes by itself; a question that waited ten minutes is dropped and says so, because the friend has walked on.
- A block, a pause and a deleted account end it on both sides (`partAlong`), and look like a change of mind. `sweepAlong` deletes lists two days after a show.

## Give my cards to a vendor for the day

Somebody without a table asks a vendor to show a few of their cards for the day (`/shows/<slug>/lent`, "Give my cards to a vendor for the day"). The owner picks cards
and shows a code, the vendor uses it once, ticks what is really in their hand, and the owner says the last yes to exactly those. Then both have the same
record: which cards, whose, at which booth, what both said and when. The rules are at the top of `src/lib/data/lent.ts`. A card that is not in My cards yet is
added in one line on the page where they pick, and is ticked there. There is no field for what they agreed on: the page says to write it down together.

- The card stays the owner's one row in `cards`. The vendor's case has an entry that points at it, and `show_cards.lent` names the record in `lent_cards`. Anything about "my cards" asks `owner_id`; anything about "what is in this case" asks `show_cards`; a query that shows a card to others goes through `asShown` (`src/lib/data/lent-settle.ts`), which takes out whose it is, the cert number, the note and the count.
- **New code that lets a vendor do something with a card in their case** has to ask whether it needs the owner. If it does (a trade, a lot, a promise, taking it out), leave out `lent > 0` as the others do. Sold, where it lies, holds and messages are the vendor's.
- Meanwhile the owner's row is as it was when both said yes: no renaming, deleting, counting anew or promising it elsewhere, also not by an import. For sale or trade can change, but not under a hold.
- Going back: the owner's word is enough, because it is their card (`returnLent`). It leaves the case at once, can be traded, and the vendor hears it. Only somebody's hold keeps it there, until the hold ends, the vendor says so too, or the show is over (`closeSaid` in `lent-settle.ts`, asked when somebody looks); the page says what they wait for and what to do without an answer (`waitWords`), also for one marked sold. The vendor's word alone never closes it.
- Sold: `handovers.desk_id` is the vendor who hands it over, `from_id` the owner whose collection it leaves. The passport says the table, not whose it was.
- No amount anywhere: a sentence says to agree on that in person first.
- It needs signal, and says so when there is none: two people stand next to each other and both have to know that it counts.
- Last call for the owner: `ringCollect` rings before the doors close for good. The vendor reads "2 cards here are not yours" on My case in the last hour and a half, and when packing up.

## Two behind the table

A vendor taps "Someone helping today?" in My case and shows a code. A partner, a brother or a friend scans it with their own phone and account and says yes. Until the show ends, or one of the two taps stop, that phone is a second pair of hands for this one table: find a card and where it lies, answer holds, mark sold or traded (and undo it), show the handover code, move a card behind the case or to the floor, say the table is empty or back, call the next number (see "Take a number"), and look up a card somebody wants to sell (who looks for it, who has it; buying it is the vendor's). The vendor reads who did what in one list, without an alert for each. What only the vendor knows is one tap: "Ask Vintage Vault", "Is this one for trade?", and the answer (yes, no, "I'm coming") is on the helper's phone within seconds. Both sides: `/shows/<slug>/help`. Data: `src/lib/data/helping.ts`, the rule and the words: `src/lib/helping/words.ts`.

**Try it on the demo:** `sam@showswap.test` helps at the table of `vintage@showswap.test`. Open `/shows/motor-city-card-show/help` as Sam in another browser, find a card and ask.

- **What a helper may do** is the list `HELPER_MAY`; whatever is not in it is refused by `helperMay()`. Every tap goes through one function, `helpAct(helperId, tap)`, which looks up the table by the number in the tap and checks both accounts, the show and the case each time. No session and no `getCurrentUser` ever stands for somebody else: for every other server action and route a helper is an ordinary visitor.
- **`src/app/helping.test.ts` goes through all of them.** A new server action or route fails it until it is written down there as denied or allowed. It also calls each denied one as the helper with the vendor's own ids and compares the vendor's rows, and then as the vendor, to see that the trying works.
- **Never there:** what was paid, any price or market value, notes, cards outside of this case, messages, wants, trades, other shows. A box sorted by price is named without its section. A question about money is "Please call me": neither the questions nor the answers have a field to write in.
- A question about a card in the case is one line for the helper, "A customer has a question about Bulbasaur (E02). Tell Vintage Vault.": never what it says or who asks (`openQuestions`).
- **Left to the vendor:** cards not for sale, at home, in a lot, put aside by the vendor without a word for whom, or promised in a trade; holds from the helper or from somebody they are apart from; taking back a card that was handed over. The page says so.
- Records are the vendor's as ever; `table_helped` notes who did it. An undo works on one's own sale while nobody has touched the card since. A sale by a helper does not end the vendor's break, which the vendor's own does.
- Two helpers at most, one table per person and show. The code works once and for 15 minutes, and a wrong, used or old one says the same. A block, a pause, a deleted account, a case taken down, a show moved or removed: the next tap is refused. `sweepHelp` deletes helpers and list two days after the show.
- Without signal taps wait on the phone (`src/components/help/taps.ts`) with the number of the table and the account, and arrive in order with their age. If the card was changed on another phone in between, the late tap is refused and says so. A question older than ten minutes is not sent.

## New on the tables

A table is not the same at 2 PM as at 10 AM. `/shows/<slug>/new` lists what vendors put out since the doors opened, and first what came in at
the tables the visitor had been at already. The same news is on My walk (why a stop is back, or one line under a stop that is done), in "What
now?" when it is on their list, and in one line of the show's list. No alert, no badge, no setting. Data: `src/lib/data/fresh.ts`.

**Try it on the demo:** sign in as `fan@showswap.test` and open My walk or New on the tables. Then as `modern@showswap.test` tap "Trade done"
on Trades: the card can go out on the table from there.

- **What counts as new** is one rule (`src/lib/fresh/rule.ts`), from `show_cards.added_at` alone. The card was put in the case after the doors
  opened that day (the organizer's hours, 9 AM without any, on the show's clock), and not while the table was being set up. Cards put in less
  than 10 minutes apart are one load. A load is setting up when it is more than 12 cards and makes the case at least half as big again, when
  it began less than 2 hours after the first card or after such a load, or when it began before the doors. A vendor who fills a case at 10:30
  has nothing new; forty cards bought in one go for a table of three hundred are new
- **Not new**: a card moved from the box to the floor, edited, or imported again. One that was taken out and put back keeps its time
  (`case_out`, one row per case) and its number, and so does one that was deleted and typed again. A vendor who sets up slowly may have a real find missed: the rule prefers that to crying wolf
- **A number is never used twice** for cards, entries of a case, tables, wants and sets somebody builds (`NUMBERED` in `src/lib/db/schema.ts`, `nextNumber` in
  `src/lib/db/numbers.ts`): SQLite would give a new card the number of a deleted one, and with it that one's place on a sell list. An INSERT into one of them names the number
- **Only what can be had**: sold, held, not for sale ("pc") and "Home" cards are left out, and so are tables that were taken down and people
  who blocked each other
- **When somebody was at a table** comes from what My day reads (`lastVisits` in `src/lib/data/day.ts`): done on the walk, a stamp, a card
  picked up or handed over. Only that person ever sees it; no function there takes a vendor. A vendor is not told who walked past
- **Never where a card came from**, not even that it came from somebody: it is "put out at 1:20 PM". No amounts
- **Put it out**: a vendor who got a card at the show (scanned code, trade, loop, hold, Two binders) has "On the floor" and "Behind the case"
  right there (`src/components/passport/PutOut.tsx`, `src/lib/data/put-out.ts`). Nothing goes out by itself. The people who want it hear
  through their want list, as with any card that goes in a case
- What it costs: the late cards of a case are part of its kept list (`src/lib/data/sheets.ts`). Visits are only looked up when something is new
- Without signal the saved walk says why a stop is back. The list itself needs signal
- The demo's doors move with the clock, and so does its news: one row in `db_state` (`src/lib/demo/fresh.ts`)

## Two binders

`/shows/<slug>/binders`, while a show is on: two people sit down together, and instead of flipping through every page their phones look through
both collections. One shows a code (QR, or six characters to type), the other uses it, and both see only the cards that matter to the two of
them, with one fair swap to start from. Data: `src/lib/data/binders.ts`. The suggestion and its words: `src/lib/binders/suggest.ts` (pure).

**Try it on the demo:** sign in as `fan@showswap.test` in one browser and `dee@showswap.test` (or, as a vendor, `vintage@showswap.test`) in
another, and open Two binders at the Motor City show in both (`/binders`; its link is at the foot of "Your list at the table" and at trade night). What demo accounts swap goes back by itself after 15 minutes.

- **Two yeses.** Using the code is the guest's. The host then reads the guest's name and compares a number on both phones. Nothing is looked up
  before that, and the guest is not told whose code it was. A code works once, for 5 minutes; every refusal reads the same
- **What is shown**: a card its owner marked for trade AND that is on the other's want list or missing from a set of theirs. The page never says
  that there is more, how many cards somebody has, or that something they look for is there but kept. The other's want is not quoted
- **Marked for sale only**, as a pasted list is by itself: its owner alone reads "2 cards that Jin looks for are marked for sale only. Show them
  too?". One tap marks them "Sale or trade", with Undo. The other one reads the same words as if there were none ("None of the cards they show
  for trade is one you look for"), and their phone does not even hear that something was found. A card in the personal collection is never brought up
- **An open one follows** what the two change: a card marked for trade or taken out, a new card, a want (`lookAgain`), with the next question of the phones
- **Against fishing**: at most 12 cards a side and 4 for one want or set, counted over all the time it is open, no vague wants, 3 times in 3 hours for the same two people, 30 for one person
- **The suggestion** takes up to 4 cards a side, as much value as possible, and counts a difference three times. More than 25% apart is no
  suggestion. A card without a market value is shown and said not to be counted. There is no field for money
- Any card tapped in or out takes back both "We swapped". The second "We swapped" checks every card again (sold, held, in a lot, at home, not for
  trade any more) and moves all of them or none, as ordinary handovers with their passports (`handAcross` in `handover.ts`, deal `b:<id>:<card>`)
- Phones ask for a version every 4 seconds while it is open. It is made from what is on that person's own page. The row is emptied when somebody closes it, blocks, is paused or leaves, and is
  deleted 3 hours after its last step

## Across the table

A hall is loud, people are deaf, shy or twelve, and many tables sell Japanese cards. One phone does the talking for two people who stand
opposite each other: the upper half is turned round for the person across the table, in their language, the lower half is for whoever
holds the phone. A visitor opens it from a card's page or from "Everything at this show", without an account; a vendor from "Everything
for this show" on My case, or from a card of their own. In the demo: any card of Tokyo Drawer, booth B14, which sells Japanese cards only.

- **Languages.** "I read" stands beside "They read" on a phone that is not in English; on one that is, it is under "More questions".
- **The conversation** is a fixed tree in `src/lib/across/talk.ts`: each question has two to four answers, and each answer the questions that follow from it. What the listing says already is not asked. `across.test.ts` walks the paths: nothing that was asked is suggested again, though the list still has it, and a goodbye can be reached from everywhere.
- **"I cannot hear you"** is among the first four. Once tapped it is on for the rest of the day, on this phone, for every card and table, until "Switch it off": the sentence stands over the first screen and over every question and written word on their half, smaller than the question; no answer means "I will tell you" (`answersTo`), and writing comes first. The other languages keep "I do not hear well" until somebody who speaks them has read the new words.
- **"Show this to the staff"** (`#show-staff`, on the help page under "You do not hear or speak?", and in the saved copy with what a search for a lost child or for help says) opens the same screen with four things to tap (`src/lib/across/staff.ts`, in English only) and that sentence on top. After "I am looking for my child." the field asks for name, age and clothes. Staff can write back. It remembers nothing, not even a language or that sentence, and all is gone when it is closed.
- **The phrases** are in `src/lib/across/phrases.ts`, in English, Spanish, Japanese, simplified and traditional Chinese, Korean and French. **Nobody whose first language it is has checked them.** To have that done, `npx tsx scripts/phrases.ts ja` prints one language beside the English, in the order of the conversation. Words somebody types are shown as they are and not translated.
- **No price of ours.** The answers to "How much is it?" are "Let me tell you", "Write it down", "What would you pay?" and "Not for sale". "Write it down" opens a field on their side, the right way round for the phone in their hand, with room for 200 characters, and it says when that is full: what they write stands large on the other side until the next question, and is not sent or kept. The market value is not on this screen.
- **"Would you take less?"** opens a field with number keys. The person opposite reads "Would you take this for it?" and the number, and answers yes, no, one moment, or with a number of their own, as often as both like; the last number of each stands on the screen. None is filled in or suggested, none is sent or kept, and "Yes" marks nothing as sold. Not for a card that is only for trade or not for sale, and never in messages or holds.
- **Nothing is sent, and nothing stored** but the two languages and, for the day, "I cannot hear you", on the phone. While it is open the page behind it asks the server nothing (`isQuiet` in `src/lib/poll.ts`).
- **A card on hold for them** (`MyHold`) opens the screen on "You are holding this for me. Name: …", or on "I asked you to hold this." while nobody has confirmed it, with answers that fit. The page of the card at that one table hands it over; the saved copy cannot know whether the hold still stands, so it says only that they asked.
- **What it weighs.** A page carries only `Across.tsx`; the screen comes in at the tap, and the names of Pokemon (the tables that search has) with a Pokemon card. The Worker has a stub in their place (`next.config.ts`, `none.ts`). The page that opens without signal brings all of it along, so when the tap finds no signal the saved copy opens instead. Before the first visit with signal there is nothing on the phone, and it says so.
- It opens with a link to `#across`, `#ask-a-customer` or `#show-staff`, so the phone's back button closes it.

## What do I say?

For somebody who has never talked to a vendor. On a card's page it lists what one could say at this table, in order: hello and asking to see
it, whether it is a real one, the price, a yes, a price that is too high, a present, two cards, a trade, leaving. "Try it once first" is one minute with a made-up vendor.

- **The sentences** are in `src/lib/say/coach.ts`, all written by hand, and depend on what the page knows: raw or slab, behind the case, not at the show, trade only, personal collection, a lot, on hold for them or for somebody else, nobody at the table until 10:30, a show that is not open yet. A name nobody could say out loud (another script, symbols, a price) becomes "a card I saw on ShowSwap", what stands in brackets is left out, sealed boxes have no edges to look at, and "Packs" are "them".
- **The practice round** is `practice.ts`: eight situations, three replies to choose from each time, an ending after three to five of them, and every ending is a good one. The cards are made up and the money is buttons. `say.test.ts` walks every way through.
- **No price, no percentage, no tip on getting one down**, and nothing about what this vendor might say. There is a number in the practice round, the $40 of somebody who looks for a present, and the "about $5" of somebody who saw another number elsewhere and asks if this one is different.
- **Who sees the link.** Somebody signed out, or an account of up to two weeks with no other conversation; for everybody else it is in the fold "What it's going for". The page says nowhere that it takes them for new. There is none on one's own card or once the show is over.
- Nothing is stored or sent. The page carries only `Say.tsx`; the list and the round come in on the phone, and the Worker has stubs (`next.config.ts`). The page that opens without signal brings both along, and shows the link to everybody. It opens with a link to `#say`, so the back button closes it; what it shares with "Across the table" is `src/components/over.tsx`.

## Trade up

`/shows/<slug>/trade-up`: somebody picks the card they dream of and ticks up to 12 cards they would part with. ShowSwap finds one to three
trades that lead there, each with one table and each worth making on its own. A three-way trade is several people at one moment; this is one
person, one table at a time. Search: `src/lib/trade-up/find.ts` (pure). Data: `src/lib/data/trade-up.ts`.

- **A table is only in a path when something says it wants the card**: its want list (unless the vendor keeps it to themselves) or what it says
  it buys, matched as in "Sell or trade my cards". What a case looks like is no evidence. The card it gives is open to trade, there, and not held for others.
- Ranked by the weakest evidence on the way (asked for by name before "buys that kind"), then fewer trades, then about even values, then the
  walk. A trade is only shown when what is given is worth 60% to 125% of what is got, and all shortfalls together stay under 40% of the dream.
  A card without a value is only ever given straight for the dream, when nothing that can be compared leads there.
- **Bounded**: 8 cards a table in sets of up to 4 (162 sets), 500 cards in reach, 60 per grade that the last table looks for, 30,000 joins.
- **One trade at a time.** "We traded" sends the ordinary trade offer, which the table accepts and finishes on its phone. How far somebody has
  come is read from their finished trades, so reading the page writes nothing. When a card sells or is held the plan changes and says why.
- **Private.** `trade_ups` is read by its owner only and goes two days after the show. Vendors learn of an offer and nothing else.

## Your table in three minutes

For the first shows, where a few tables of many are on ShowSwap (`src/lib/tables`, `src/lib/data/knock.ts`, `src/lib/data/quick.ts`).

- **Search that finds nothing** says how many tables are here out of how many, when the organizer gave a number (`shows.table_count`) or drew a
  map. The words are in one place, `hallLine`. Nothing on a page says that nobody *has* a card, only that nobody has *listed* it.
- **One reading of a typed line** (`src/lib/tables/line.ts`, and `card.ts` with the Pokémon sets) for the quick table, a pasted list, the form's
  "Fill in the fields from this line" and the selling page. Vintage conditions (`src/lib/shape.ts`) stay apart from card game ones, and the words on a
  slab are its grade. A surname alone gets a question ("Roberto Clemente?", `surname.ts`), from the cards of the show and `towns.ts`; no name changes by itself. Mars Attacks and the like are Non-sport by themselves (`nonsport.ts`).
  A sport in the line is the category and leaves the name (`sportIn`: "Bradshaw football"), unless the words around it make a name of it ("Hockey Hall of Fame", "Dave's Football Cards"). Where one word in common is all that says what kind of card it is, the quick table asks "What kind?" once.
- **The knock** (`/shows/<slug>/knock`): one quiet line under a search with at most two results. The visitor shows the page to a table. One
  sentence about a kind of card, from three people up, and a QR code. It takes nothing from the visitor's search. **Slips for tables**
  (`/shows/<slug>/slips`) are the same for the organizer, six to a sheet. With their own list (`paper-list`) each slip can have its booth and
  shop, and the code fills them in. Nobody else sees which tables have not joined.
- **The short way in** (`/my-shows/<slug>/quick`), where every invitation leads: booth, name, email, password, then cards by typing, the keyboard's microphone, a slab's code
  or a tap on what people here looked for in vain. A line waits on the phone (`src/components/quick`) until the server has it, and is sent as it
  is now, never as a step, so sending twice makes one card. `quick_tables` remembers which line became which card.
  "Take out" takes the card out of this case only. "Put it back" (in My case: "Undo", for two minutes) returns it as it was: the row in `show_cards` has its old id again, whichever way the card comes back to that show, so its page, posted links, walks, messages and pending trades find it (`case-out.ts`; what pointed at it waits in `out_links`). Meanwhile its page says that it is out, without naming it. "Undo" also brings back the holds that ended through it, and what was put aside (`hold-back.ts`); by any other way back they stay ended. Whatever inserts into `show_cards` takes its ids from `nextEntry()`, so that no other card gets the number of one that is out. "Typed by mistake? Delete it" leads to the card's own delete. A ticked group taken out in My case leaves its sold and traded cards in the show's list.
  Lines are read better now than when they began. `src/lib/db/read-again.ts` goes over the old ones once: a kind the site had guessed moves to Non-sport (one that was
  tapped never does), a condition that stood only in the name is one for customers too, and My case says which moved. Better names, years and sets are only offered there, side by side; so is, once more and also for the long list, a name with the sport still in it ("Bradshaw football"). The same line typed again offers that too.
  An empty table also links to the import, for whoever has a file. The page takes `MAX_QUICK` cards that are still there (sold ones make room), says so
  from five before the end, and then leads to **the long list**: the import with a field to type in (`?list=1`), which takes along what did not fit. A line
  that became no card (`out`) stands under "Not added" and never among the others, and the line on top says so instead of "Saved".
- **Several tables, one booth field** (`src/lib/booths.ts`, `src/lib/data/which-table.ts`). Only when it names two or more ("E01, E02, E03"),
  `show_cards.at_table` says which one a card is on; empty is "not said" and reads "E01, E02 or E03, ask there". Read a card's booth with
  `CARD_BOOTH`, never `sv.booth`; whoever writes `show_vendors.booth` calls `settleTables`. A walk has a stop for each table: its number is `stop.id`
  (`stopAt`), and `shopOf` leads back to the vendor. `case_places` remembers "Case A is at E01" for the next file. Codes that begin with a letter ("A6-3") are asked by letter first (`byShelf`).
  The place itself (`shop_marks.place`, "Bin 12") needs no second table: its vendor and whoever helps read it on every card, and "bin 12" or "bins 10 to 13"
  (`askedPlace`, `src/lib/search/sku.ts`) brings what lies there and nothing else, in My cards, at the table and on the page that fills the case.
  "griffey bin 12" (`placeIn`) is the cards of that name in that bin. Nobody else finds anything by a bin, and the organizer is never told of such a search.
  Cards without a table are counted at the top of My case and after an import (`noTableYet`); both lead to `/tables`, which also asks about cards that no file gives a place.
- **A booth that a table has is taken** for the short way, and on every form for accounts younger than three days. There is no proof who stands
  at a booth: the site owner takes a false table down from its report.
- **`show_vendors.partial`**: the case lists only some of the cards. Set by the first quick card in an empty case, changed under "Booth
  details". Search, the vendor page, the map, alerts and the pocket show say so.
  2 is "We have no cards here" (`src/lib/tables/none.ts`): one tick when joining or under "Booth details", for a table that grades or sells
  sleeves. It is no other kind of account. No page calls such a table empty, and the first card put in takes the tick away and says so.
  The organizer is asked once, "… says it takes cards in for grading. Do you know them?" Visitors never read "official" or "checked".

- **A case of 40 cards or more has "Search this case"** on the vendor's page (`?q=`), also in the pocket show. It looks through the cards the page has read anyway.
- **"Home" is not hidden.** The first time a card is sent home from a show's case, My case says that visitors still find it, with "Hide it instead", which takes it out of the case (`HomeNote.tsx`; remembered on the phone, per show).
- **A thin show offers less** (`src/lib/tables/needs.ts`): a page is in "Everything at this show" only when the cards and tables that are there give it
  something to work with. My walk needs a table, Three-way trades two and a card to trade, Trade up also somebody who says what they look for, Hunt
  together four tables. What somebody has something in already stays. `standingLine` says how much of the hall is here, and no page counts to zero.
- **The invitation** (`InviteVendors`, `wantedHere`) stands on the organizer's show page until ten tables or half the hall are here, and is their first
  "What now?". Its sentence is the one of the knock. Only here it may name the card itself, from three people up: the organizer reads those words under
  "What people ask for" too, and sees the message before sending it. Visitors never see it. A phone sends it through its own share sheet (`SendInvite`),
  a laptop copies it. On the evening before, the entrance sign and the slips come first instead; on the day after, what people looked for (from three people up).
- **Booth numbers to check**, next to the floor map editor: tables without a number, with one the map does not have, or with the same one, and a link to
  write to each. The organizer cannot change a number: that stays with the vendor.

## What this hall is missing

For the organizer (`/shows/<slug>/edit/missing`, `src/lib/data/hall-gaps.ts`, `src/lib/data/invites.ts`, words in `src/lib/hall-gaps`): up to three
kinds of card that people want and no table has listed, and vendors who could be asked, when there are some: no link to it promises names. After the show, what people did not find.

- **What counts**: want lists and sets of people who said they are coming, searches at this show, and searches at the organizer's show before it. The
  crowds may be the same people, so they are never added up. Always a kind (`src/lib/sell/kinds.ts`), graded or not when most people say so. Never a
  card, a search or a want.
- **Nobody can be read out of it**: at least 3 people with some history (`small-groups.ts`), not the organizer, in steps of 3, 5, 10, 15, 20 and so on. The count is
  stored in `hall_gaps` and made again after 20 hours at the earliest, so an account made in between shows nothing. After the show it is made once more
  (`sweepPastShows` does it when nobody looks) and kept, because the searches themselves are deleted.
- **What it cannot stop**: an organizer with two accounts made days ahead who say they are coming learns that one more person wants a *kind* of card. And
  searches made signed out can push a number up, as in the ask log.
- **Vendors** are found by kind alone: three or more such cards in a case at a show that has begun, in the last year, not "Home" and not a personal collection.
- **Invitations**: one tap for each, never by themselves. One for a show and vendor, 10 for a show, 20 a month for an organizer, and a vendor gets at most 5 a month. "No thanks" ends
  it, and that organizer cannot ask again for 90 days. None from a paused or a new account, or across a block. "Stop all invitations" is under Account. The
  organizer is not told of a block or that switch: it goes on saying "Invited".

## Before the doors

`/my-shows/<slug>/before`: a vendor's round of at most eight other tables while everybody is still setting up, each with one reason and the
cards. On from 5 PM the evening before, and from 5 AM on every other day, until the doors open in the show's time zone (`before-state.ts`).
Without hours from the organizer it takes 9 AM and says that this is a guess. There is no vendor setup time in ShowSwap.

- **Reasons**, best first: both have what the other looks for, somebody asked this vendor for one, their customers want it, the table buys
  what they have, they look for it themselves, and, only when the round is nearly empty, a card of their own kind at a table that deals in
  something else. A card is not a reason when it is held, asked for, on its way to somebody, in a lot, at home or in a collection. A match
  by name or kind needs a card worth at least $10. Data: `src/lib/data/before.ts`.
- **Customers are a crowd or nothing**: three or more (then 5, 10, 20), of at least six who have to do with this vendor and never nearly all
  of them, counted as it was when the round opened, so that no single change shows. A name appears only for what that person asked this
  vendor directly.
- **"Not before the doors, please"** takes a table off every round and closes the list that one dealer shows another there until the doors
  open. Visitors see none of this; organizers see how many tables take part, from three up.
- One line leads to "Lay out my case", and says how many cards left the glass since it was laid.
- 10, 20 or 40 minutes there and back, planned by `src/lib/route/loop.ts`. The last round is on the phone (`components/before/kept.ts`).
- The demo's coming show is drawn as on its first morning (`show_hours.demo = 2`), and the page says so.

## Traffic for the aisles

While a show is on, `src/lib/data/crowd.ts` estimates how full each stretch of aisle is from what walks record anyway: where people
said they are, what they finished and when, and which stops come next. It fades within the hour. No phone is located, no page asks for
a permission, and the estimate is held in memory, not stored.

- Walks put a full aisle off when that costs few extra steps (at most 25 squares) and say so in one line. A route counts from the moment it is handed out, so the next person is not sent to the same quiet aisle. The stop somebody is walking to never moves, and times, breaks and closing time come first.
- The hall map marks aisles as "Some people", "Busy" or "Packed", for whole stretches with at least 5 people in them, once 15 people are walking. Everybody sees the same picture, renewed every ten minutes.
- "Where the crowd goes" on `/shows/<slug>/edit/asks` tells the organizer, from 20 routes on, which rows hardly any route reaches and which aisles jam and when. It names rows, never vendors. While the show is on, small counts read "fewer than 5".
- `src/lib/crowd` holds the pure parts. `simulate.ts` sends a few hundred made-up people through a hall of 200 booths; `SIM=1 npx vitest run src/lib/crowd/simulate.test.ts` prints the figures.
- The people in the aisles of the demo show are rows in `demo_walkers`, nobody's account. They walk their rounds by the clock.

## A time of day

Written the same way everywhere, "8:58 PM", in the time of the show: `clockText` and `clockAt` in `src/lib/clock.ts`. A full hour that is chosen or that the doors open at is "10 AM" (`shortTime`), the page for another language keeps that language's way, and the sold list as a file has one more column to sort by.

## Back in ten

A vendor who works alone taps "Stepping away" at the top of their case page and picks 5, 15, 30 or 45 minutes. Before the tap the page says who is on the way: people with a confirmed time by name, everybody whose walk is heading there as a number. Until they are back the booth reads "Back about 2:15 PM" on the walk, the map, the vendor page, card pages and in search; walks go to other booths first and say so, but the stop somebody is already walking to only changes when they say so. Whoever had a time with the vendor can answer "I'll wait" or "I'll come after 2:45 PM".

A card that is put aside with a time counts too, by the word they wrote ("Green hoodie, 9:25 PM"): before the tap, on the helpers' page, and as a question at "Done for today". Only the table's own people read it.

A break ends when the vendor says so, when its time is up, when the doors close, and when something happens at the table (a sale, a completed hold, a stamp). One break is at most 60 minutes, a day 120 minutes and 8 breaks (`src/lib/away.ts`). The rules are in `src/lib/data/away.ts`, the routing in `src/lib/route`.

"Done for today" under the same button is no break and takes nothing from that budget (`booth_breaks.by_organizer` = 3). Visitors read "Gone for today. Back Saturday, 10 AM", or "Gone home" on the last day; walks leave the table out and it gives no numbers. Table, booth, cards and holds stay, and whoever has a hold there is told once. If somebody has a number, the vendor first says whether they are still called or sent away. While the last ones are called, a new visitor reads that the table takes nobody new today and when it is back, never "Walk up and ask" (`LineHere.last`). How many wait is always asked of the line on the page (`useInLine`), and with people waiting it is never a "Good time" (`withLine`). It ends with "I'm back" or by itself the next day; numbers that were closed that day stay closed then, and the answer to "I'm back" says so, with "Give numbers again" beside it; a sale written down in the evening does not end it. A hold there says the same words in place of "Go to booth A4" (`noneToday`). `isNotToday` in `src/lib/away.ts` asks whether nobody comes any more today, whoever said it.

## Take a number

At a table that is three deep a visitor taps "Take a number" (the vendor's case, a stop of the walk), reads how many are before them and goes on looking around. Whoever is behind the table taps "I'm free" on My case or on the helper's page and says the number out loud; the visitor's phone says so on every page, with the booth, the way there and a screen to hold up. Rules and words: `src/lib/line/words.ts`; everything else: `src/lib/data/line.ts`; the phone: `src/components/line`.

**Try it on the demo, alone:** as `fan@showswap.test` take a number at Vintage Vault, booth A12. Three people are always before you there and the clock calls one every 30 seconds, so it is your turn after about two minutes. With "Ring my phone" the phone can be locked and in a pocket meanwhile. To call by hand, sign in as `vintage@` (My case) or `sam@` (`/shows/motor-city-card-show/help`) and tap "I'm free": from then on the clock leaves it alone. The three come back ten minutes after the line is empty.

- **Nobody can make a table look busy.** Anybody with an account may take a number, busy or not, because nothing can check that. Everybody reads how many wait before they take one, signed out as well ("2 are waiting"), and never who or how long. The bigger button in place of the line "Busy? Take a number" appears only after the table itself has called somebody in the last half hour. Both are on the table's own page and stop, sort nothing and are counted nowhere.
- **Somebody without a phone** gets a number from the vendor or the helper ("Give them a number", next to the line, and under Booth details while there is none): the same line and the same counting. It is a number in the row of the table (`table_lines.feet`) and nothing else, no place, no name, no alert, so nothing that looks for people can find it. The last one can be taken back until it is called. No signal, no number: the server counts.
- **Limits:** two numbers at a time, three a day at one table, ten a day in the hall; one at a time after three calls that passed without a word; 20 people in a line. A demo account, which many visitors share, has ten times the limits of a day. No numbers before the doors open, in the last 15 minutes, while the table is empty, at one's own table or one where one helps.
- **Given up by accident:** "Undo" is there for five minutes and gives the same place back. Whoever was called in the meantime stays called; a number that had been called comes back once, as the next one.
- **One free moment calls one person.** "I'm free" carries the number that stood on the screen. Once that number was called, or anybody was called after the tap, it does nothing. A tap that waited more than three minutes for a signal calls nobody and says so; until then the screen says whose number to say out loud. If somebody says "Go ahead without me" within four minutes, the next one is called for the same tap.
- **A called place is kept** for 5 minutes, up to 10 when the walk knows from the last half hour that they stand further away. "I'm on my way" makes sure of three more, once. Then they are passed over, in words that also fit somebody who was served and tapped nothing, and can get back behind the next one, once, for half an hour.
- **A vendor who does not look:** they get one alert for the first number of the day. The people waiting read after 20 minutes that nobody was called (10 where nobody was called all day). After 45 (30) the line ends, everybody is told, and the table gives no numbers until the vendor says "Give numbers again". "No numbers today" asks once while people wait: "No new numbers, I still call these 2" (`off` = `last`: those are called, missed and let back as on any day) or "Send everybody away", which does the same as the clock. The vendor reads which numbers have no phone and must be told. Taken back within five minutes, everybody has their old place, and whoever was called has at least three minutes more. A tap from another show day changes nothing. A helper can call, but not switch it off.
- **"I can't hear you call"** (`sayUnheard`, `line_places.unheard`): one tap under the own number. Vendor and helper read "Number 7 can't hear you call. Look for a phone that shows 7. Wave, do not call." when that number is called, and nothing before. It changes no place and no time. Whoever said "I cannot hear you" on the shared screen today is asked "Shall the table know that you can't hear them call?" right under each new number (`asksFor`): it is never on by that alone, and a "No" is kept on the phone for that number. While it is on, no sentence of that number speaks of a call (`GO_UNHEARD`), and the locked screen leaves the call out without saying why (`nextUnheard`). Whatever ends the number deletes it; the phone keeps it until the end of the day (`components/line/unheardDay.ts`) and says it again with the next number, in plain sight. Never on a profile, a hold or a message, and nothing for the organizer.
- **What visitors read when it is off:** After `last` the table stays closed to new people when the last one has been served (or was called no more: `lapsed`), until the vendor gives numbers again or the next show day: "They take nobody new today. Back Saturday, 10 AM." My case then asks once "That was the last one. Done for today?" (`away/LastOne.tsx`). Where numbers have ended otherwise or are off for today, visitors read "No numbers here now. Walk up and ask."; a table that never had any says nothing.
- **A break** (Back in ten) stops both clocks. The vendor's own "I'm free" ends it.
- **Who sees what:** the table sees numbers, and a card if the person chose to say one. Never a name. Someone the vendor blocked reads what everybody reads at a table without numbers.
- **It ends by itself** when it is read (`settle`). Nothing runs in the background, except that the server looks at the right time while somebody waits whose phone rings. Doors closing, a new day, a case taken down, leaving the show, a block, a pause and a deleted account end it. `sweepLines` deletes everything two days after the show.
- **What it costs:** a phone with a number asks every 45 seconds, every 20 once it is next, and not at all in a pocket (`LineBar.tsx`). A locked phone rings only for whoever said yes to that: see "Ring my phone". Asking costs about 9 rows. A phone without a number asks nothing, and a table without a line costs a page nothing: which tables have one is kept in memory (`withLine`).
- An open page says "you are next", "your turn" and that the numbers have ended by itself, a screen reader too: nobody has to load it again.
- What arrives while somebody goes from one page to the next is said on the next one. Each tab keeps what it has said (`src/components/line/said.ts`, in sessionStorage), so nothing is said twice; after ten minutes without an answer from the server it is one sentence about everything.
- **By ear, behind the table** (`src/lib/line/hears.ts`): after "I'm free" the page says whom to call out and how, once the server has answered (or after three seconds without an answer), and the focus is on "Number 2 is here".

## Ring my phone

A locked phone in a pocket can ring for the few things that can't wait, with standard Web Push and nothing installed. Nobody is asked when a page opens: the button stands where somebody waits (table above), the browser asks only after a tap on it, and "No thanks" ends it on that device. On and off, and "Try it", are on `/alerts`.

- **What rings:** you are next, it is your turn, the numbers of a table have ended or are back (`line`); for a vendor the first number of the day and requests for a hold; the answer to a hold and its end; an unread message about a show; and doors that close for good in 45 minutes while a card is still kept for you. It also rings when somebody else in your group sets, changes or calls off where you meet (`meet`), when a table that keeps a card for you, or where you have a number, has moved, about a card of yours in somebody else's case, and, only where its owner ticked that, once for each new word of the organizer to everybody (`word`). The list people read is `src/lib/ring/when.ts`; a test compares it with all that can be said. Holds and messages ring by themselves. Every kind that has one is listed in `src/lib/ring/bell.ts` with the reason why it rings or not; a test fails for one that is missing.
- **The locked screen is public.** No name of a person, no card, no value and no message on it: only what happened, a number, a time, the booth, and the name of the show when its organizer wrote to everybody. The words are in `src/lib/ring/words.ts`, and what makes them is given nothing else.
- **Only what is true.** The code that changes something only leaves a row that says "look" (`ring()` in `src/lib/data/ring.ts`), inside its own transaction: rolled back, it is gone. After the answer `ring-send.ts` reads how it is now (`ring-now.ts`). Somebody on their way, a message that was read, a request that was answered or a place that is gone rings nobody. A turn is worth delivering until the place is gone (`TTL`), and a phone that gets one later says that it was a while ago, without a sound. If a page of ShowSwap is in sight, that page says the turn.
- **How often:** a newer ring replaces the one before (same `tag`). Messages from one sender, and requests for holds, at most every three minutes, all in one, and the end or the answer of several holds rings once. A table that switches its numbers off and on rings a person at most three times. 30 a day per phone without counting turns; the last one says so. Not from ten at night to seven by the show's own clock, unless the doors are open: then it waits for the morning and looks again. Only from the day before a show to its last day.
- **Whose phone:** a device belongs to one session (`push_devices`), so signing out ends it on the server at once. The phone also keeps a random word that every message has to carry; it goes when somebody else signs in, and a message still on its way is not shown. At most five devices each. A browser that gives the phone a new address says so by itself (`pushsubscriptionchange` in `src/lib/pocket/worker.ts`). A message of somebody whom the owner blocked, or whose account is paused, does not ring. The demo's accounts are everybody's, so there it ends after an hour.
- **Encryption and keys:** `src/lib/ring/push.ts` does RFC 8291/8188 and RFC 8292 with WebCrypto and is checked against the example in RFC 8291. The site's key pair is made the first time somebody asks for it and kept in `app_secrets`; losing it means everybody has to say yes again. Addresses and keys of phones are on no page, in no export and in no log.
- **Where it sends:** only to the push services of Google, Mozilla, Apple and Microsoft (`pushAddress`), over https, without following redirects, for at most five seconds, with one more try, and at most three at once to each of them: one that does not answer holds up nobody else's phone. 404 and 410 delete the device, eight failures in a row too. If the database takes nothing more (the day's rows are used up), it asks again after 5 seconds, then less and less often, up to 15 minutes. `SHOWSWAP_PUSH_TEST_HOST` allows one address on your own computer in `next dev`, and nothing in a production build.
- **By the clock:** on Cloudflare the Durable Object sets one alarm, for the first thing that is due, and only while somebody waits whose phone rings (`alarm()` in `cf-worker.ts`). A server of your own uses a timer.
- **iPhone and iPad:** only from the Home Screen, from iOS 16.4. The page shows the two steps there and claims nothing in Safari itself.
- **What it can't do:** ring a phone without a signal, on silent or in "Do not disturb", or one whose maker stops the browser in the background. Helpers at a table are not rung.
- Off with the service worker (`SHOWSWAP_OFFLINE=off`). In `next dev` it needs `SHOWSWAP_OFFLINE=on`.

## The next show's shopping list

`/my-shows/<slug>/buy` tells a vendor at one show what to buy there for a later show they are signed up for: cards in this room
that people going to the other show want and no case there has, with the booth and how far it is. "Add to my walk" makes it a
route (`walk_cards.for_show`). Below are the vendor's own cards that crowd wants, one tap from being in that case.
`src/lib/data/demand.ts` is the one place where want lists, unfinished sets, searches and "bring it" requests are added up. A
person counts once per card; searches carry no account, so they are never added to the people, the larger crowd counts; and
under 3 different people nothing is shown, not even that somebody is looking. `/my-shows/<slug>/recap` is the look back once a show
has opened: what went, what people asked about, what sat there, what the vendor had none of (`recap.ts`). No amounts: nobody tells us.

## Worth the drive?

Signed in with wants, sets or a taste, every show on `/shows` that is on or coming up answers in one sentence: how many cards they want are in
cases there, how many are at no other show, and which cards missing from their sets are there, with how many vendors have posted. Under three
cases, or under a quarter of the vendors, it says that it is too early to say. "I'm going" counts towards who is coming (`comingTo`
in `set-room.ts`); "Too far" leaves the show out of everything. The best show is set against the one that adds the most to it. When a
show becomes clearly worth it (`WORTH_IT` in `src/lib/worth/words.ts`), one alert says why, looked at when somebody opens a page of the
show (`sweepWorth`). `show_looks` keeps what each person had at a show to come. When cards go there is ONE line for the show, "5 cards you want are gone from Great Lakes, 1 is left" (`goneAlert`), which leads to
"Gone since you last looked" on the want list (`lookAtShows`): at once when nothing is left there for something they want, when more than half is gone or when it is no longer worth it; less than that waits for the day before, and Alerts says so.
Unread, the line only counts on. Once it was read and more goes, it is New again, on top, with the time of that: on the day before the show and on its days at once for every card not yet heard of that day; further away once more a day (`MORE_A_DAY`).
When it was read and the cards are there again, it is New once more, unless a New "Back again" of the want list says so already; back before anybody read it, it is put right and the bell goes down. A vendor who goes to and fro: the same cards again count
half an hour after the last time, then two hours, then eight (`AGAIN_MS`, `Rang`), which is six times an evening at the most (`gone-again.test.ts`). The alert that a show is worth the drive makes room for the line, which then says "It no longer looks worth the drive", but only to whoever had read that it was.
It costs a sale nothing: people are looked at after a page of the show was opened or a vendor has left, and only those who had one of the missing cards. Whether "will be at" still holds is looked up when Alerts are opened (`still-true.ts`). On a day of the show that goes on until the doors close (four in the afternoon when nobody said), and nothing is told of what became worth the drive. No alert for a card that is
only on hold, for what they bought, or for wants they took off themselves. At night too: it rings nowhere. `show_looks.less` is what an alert counted from: its numbers and the names behind its link are both
made of that. Whoever was told that a card is gone (that alert, that list, or the end of a hold: `told_gone`) and wants it hears when it is back, in one alert for all cards of a vendor and at most every three hours (`alertWants`). Nothing here runs by the clock: it happens when somebody opens a page of the show, or they their alerts. The sums are in `src/lib/data/worth.ts`, all the sentences in `src/lib/worth/words.ts`.

When nobody has a card on the want list, or a search finds nothing, a sighting says where one turned up in the last 400 days and with whom
(`src/lib/data/sightings.ts`). It is worked out from open cases each time and never stored, so what is taken down is gone from it. One
tap asks that vendor to bring one to their next show: they read that someone is looking for a card they showed in that town, never who.
On `/my-shows` vendors read how many people are looking for cards they own, by the same rule of three as the shopping list.

## Not me, but B07 does

While a show is on, the search of a vendor's own case (`/my-shows/<slug>`) also says who else in the room has the card and how to walk
there, in a sentence to say out loud (`src/lib/route/say.ts`). It takes what people say ("do you have the Lugia from Neo Genesis"). First
comes the vendor's own: in the case, behind it, at home, on which list. "Show them" turns the phone into a screen for the other person:
the booth, the way, and a code that opens the card without an account. Nothing about that person is asked or kept.

- The order is in `src/lib/not-me` and said next to the list: what can be had now, then taking turns (where this vendor sent people today,
  where other vendors did, counted per vendor and not per tap), then who sent this vendor somebody who came, then the nearest.
- "They're on their way" tells the other vendor who sent them and for what (`src/lib/data/sent.ts`, table `sent_over`). Only that vendor
  can say that the person came; the sender then reads a thank-you. No totals and no rankings: each side sees its own on "Customers".
- What was asked goes into the ask log when the vendor owns no such card or sends somebody. All tables together count as one person for a
  question, so it still takes two others before anybody is shown it.
- Without signal the saved copy of the show answers, with its age. It knows no turns and no breaks. Taps wait on the phone and are sent later.

## The ones that got away

When a show has closed for good (over, or past the closing time of its last day), a signed-in person finds up to five cards they came close to at
`/shows/<slug>/got-away`, from one line in "Everything at this show" for 30 days: a hold that came to nothing, a trade offer, a question, a copy they
compared, a card on their walk (`src/lib/data/got-away.ts`, words in `src/lib/got-away`). Worked out each time, stored nowhere; card pages they opened are not used.

- Left out: what they got by any way ShowSwap knows of, or added to their own cards since; personal cards; vendors who are blocked, paused or taken down.
- What is said comes from public cases and the public list of who signed up for a show, never from a vendor's collection. "Not marked sold" is all
  that is known. A card that has gone says so, and not to whom.
- One action each: open it where it is listed ("Ask them to bring it" when it stays home there), ask the vendor to bring it to a show they are signed up for
  (the question of a sighting, `askFromSighting`), or a want list entry that tells them when one is listed.
- One alert per person and show, in the four days after it, only to people who had a hold, asked a question or asked for a second pair of eyes, and only when
  something can be done. It is looked at once a day, on a visit to any show.
- The vendor's "How it went" names up to three unsold cards that at least three people came close to, with numbers and never names. Compared copies are left out there.

## How many people it takes before a vendor is told

Collectors are promised that vendors see how many people want a card once at least three do, and never who. `src/lib/data/small-groups.ts`
is the one place that decides it, for want lists, sets, saved cards, the shopping list, the packing list and last call:

- Fewer than 3 different people are never mentioned, not on a card a vendor is adding or packing either. Somebody who asked this very vendor
  is another matter: a hold, "bring it", or the tap on a sighting is a message to them, so they always see it.
- An account counts in a vendor's figures once it is 3 days old (`SETTLED_DAYS`), or once a vendor other than the one reading has held a card
  for it or stamped its passport. Without this, two accounts made at the table would show a vendor whether one regular wants a card. Three
  days is longer than a show.
- What people see for themselves never asks this. Somebody who signs up at the door gets their matches, their walk and their alerts at once,
  and their holds and questions reach vendors as ever. Only the totals wait for them.

What it does not stop: accounts made days ahead, or a second vendor who helps. Searches carry no account, so for the ask log only the minimum
holds. The demo data has accounts that are 30 days old, or its own figures would be empty.

## Big shows

One process answers everybody, so a slow page holds up the whole room. It is measured with 20,000 cards, 200 vendors and 500 people:

- `src/lib/data/shown.ts` keeps the words of every card in a case in memory, so searches and want lists do not read all the cards. A card says
  when it changes (`touchShown`, called where its search text is written and where it goes in a case).
- Matching many people with a show reads the show once and then looks each person up: `caseMatcher` (`want-match.ts`), `hitsAt` (`set-room.ts`).
- The walk plans its route once per request (`src/lib/route/order.ts`) and everything that needs it uses that one.
- What takes many rows to work out is kept until something it was made from is written (`kept`, `keptFor` and `keptWork` in `src/lib/db/kept.ts`). On Cloudflare
  it is also stored in `kept_answers`, because the server is gone soon after a visitor. Triggers in `schema.ts` keep a mark per table and per case
  (`write_marks`) that says whether an answer still holds. A table that such an answer reads must be in `MARKED_TABLES`, else it is kept in memory only.
- A build has `kept.ts` twice, once for pages and once for routes, so what it knows about a connection hangs on `globalThis`, as the connection does.
- Each case has a list of its cards (`src/lib/data/sheets.ts`), and searches, counts and matches go through those. A hold, a sale or a card put in changes one line of a list:
  `kept.ts` can tell from the statement which row was written (`rowOf`) and has the list patched instead of read again (`patch`). For that a write names one
  row (`WHERE id = ?`); any other makes the list new. `by-row.test.ts` compares patched lists with the tables after 400 random writes.
- What My case, packing and "What people ask for" read is kept per case too (`src/lib/data/case-desk.ts`): holds, visits, packing ticks. `src/lib/demo/case-desk.test.ts` holds those answers against plain queries.
- Pages that ask again by themselves use `src/lib/poll.ts`: not in a hidden tab, and less often when nobody touches the page.
- Statements are prepared once and kept (`src/lib/db`). Values at a show are kept until a price or a case changes (`valuesAt` in `market.ts`).
- Lists that must be complete in the browser (packing, scanning, a vendor's own case) are sent as columns (`src/lib/rows.ts`) and drawn a part
  at a time. A vendor's booth has pages of 96 cards.

## Three-way trades

`/shows/<slug>/loops` finds straight swaps and three-way trades between people at one live or upcoming show: your card goes to
one person, theirs to a second, and the one you want comes back. It uses want lists and cards marked for trade in cases, and for whoever looks also what they are missing
from their sets.
Attendees take part only with the cards they tick at `/shows/<slug>/loops/cards`, and stay "another collector" until everyone
has said yes; vendors can opt out per show. At least one of the people needs a table here, because they meet there: the page says so, and also when it would go round among visitors alone (`needsTable`; never who or which cards). `src/lib/data/loop-find.ts` is the search (only through the viewer, at most three
people, a cap on steps) and ranks by how even the market values are. Suggestions are never stored: a row in `loops` starts with
the first yes. The last yes holds every case card through the normal reservations. Anything that changes a card's status, place
or hold calls `settleLoops` (`loop-settle.ts`), which ends loops that can no longer happen and tells the people in them.

## Cards just to see

No menu names this page, and no list meant for a vendor has these cards. `/shows/<slug>/trail` shows the personal collection cards that are in the room as exhibits, each with a short public story by
its owner (`src/lib/data/trail.ts`). They can't be held, only seen and asked about. A stamp means "I was there": the owner opens `/my-shows/<slug>/stamp/<card>` and the
visitor scans the QR code or types the six characters on it (`stamps.ts`). The code is an HMAC of the card and a two-minute
window, with a key made on first use and kept in `app_secrets`; the window before still counts and wrong guesses are limited.
Whoever scans signed out gets a signed claim in a cookie, good for a day, which becomes a stamp once they sign in. Stamps are
private (`/seen`); a card's page says how many people came once it is `MIN_SEEN` (3). Stamp art comes from the card's own
details (`src/lib/stamp-art`), so the same card always has the same stamp.

## Kids' hunt

`/shows/<slug>/kids`: five to eight things for a family to spot at real tables, on the grown-up's phone and without an account.
`src/lib/kids/tasks.ts` is the list of things and, with each, one line to learn. A task may only use what the data says of a card
(names, kinds of Pokemon, sets, years, numbers, slabs), needs two answers on its table right now, and its line has to be true
whatever card was found: look a fact up before adding it. A parent with little English reads them out to a child of 7, so the words are easy ones, and
"slab" is "a hard plastic case", with a picture (`HardCase`, the one from "I found a box"); `tasks.test.ts` watches that. `make.ts` picks tables near each other, keeps out of full aisles, and
ends at a table that welcomes kids. "Mostly Pokemon" makes the same hunt as if only Pokemon cards lay on the tables; when that is not enough, one other thing may come in, and where not even that works for every age the choice is not shown (`pokemonHunts`). Kinds of Pokemon come from `species-data.ts` (`npx tsx scripts/kids-species.ts <PokeAPI csv dir>`).

Nothing about a child is kept or logged. The one request, `POST /api/kids/<slug>`, holds `{d, m, p}`: how hard, 1 to 3, how many
minutes, and whether it is to be mostly Pokemon. After it nothing is sent, so a hunt goes on without signal (`src/components/kids/kept.ts`), and the name on the certificate
never leaves the page that draws it. What a table says to kids is `show_vendors.kids`, chosen in the booth details; `-` leaves the
table out. `/kids?tables=1` is the list of those tables on its own, with how many cards each has for trade. Its vendor reads how many hunts led past it, from three up (`kids_hunts`, one row for a show, one written row a hunt).

## The card passport

A card sold or traded at a show can move into the buyer's collection and keep its history. `handover.ts` has the rules:

- By code: a card marked sold or traded has "Hand it over" (case page, packing up). The vendor's phone shows a QR code and eight characters, good for ten minutes and renewed while the screen is open. The first person to take it has the card. Somebody signed out gets it kept for a day: the key is in a cookie (`src/app/handover/holds.ts`), and it moves once they sign in.
- Directly: after a finished reservation, trade or three-way trade the receiver sees "Add Gengar to my cards", for 60 days.
- The receiver gets a new `cards` row with what is on the card (name, set, number, year, variant, condition, grade, cert, photo) and its passport. Notes, value, story, lists and import keys stay behind. The giver's row stays as the record of the sale (`quantity` 0, `HANDED` in `handed.ts`) and leaves their collection, or has one copy fewer.
- The `handovers` row is also what keeps the card from coming back with the giver's next import (`stillTheirs`). The import says what it left out, with "I have it again".
- Undoing: before the handover, marking the card available ends the code. After it, the vendor can take the card back for 15 minutes if it is untouched, the receiver can give it back for 30 days, and "I have it again" always works but leaves the other person's entry to them.

`passport.ts` works out the passport: shows where the card was in a case, how many people collected its stamp (from three on), and when it changed hands. Earlier pages are copied to `passport_pages` when the card arrives, so they outlive the old entry, vendor and show. Vendors are named by their public booth. Everybody else is "a collector" unless they put their name in, which is read live and can be undone. An entry for several copies has no passport.

Anybody can list a show, so a show where fewer than three vendors had a case (`SMALL_SHOW`) is called a small show on the passport, and the people who came to it are not in the total. Cards added after a show was over do not count. Nobody has to check anything, but several made-up accounts together can still invent a show.

## Your list at the table

Scan a vendor's booth sign (their case page, `/shows/<slug>/vendors/<id>`) signed in, and the first thing on it is what the two of
you should talk about: cards there that match your wants, fill holes in your sets, are held for you or on your walk, and your own
cards that this vendor is looking for. `getOverlap` in `src/lib/data/handshake.ts` works it out for the visitor on every request
from the walk, `want-match.ts` and `set-room.ts`; nothing is stored and the vendor hears nothing.

"Show them" opens `.../table`: every card with the words the vendor will read, each with a tick. After the tap both phones show
that list (the vendor's at `/my-shows/<slug>/table`) and ask for its version every four seconds. Only the ticked cards are stored,
later matches are never added, and the rows are deleted when either person ends it, after `TABLE_MINUTES` (30), or when the visitor
shows another vendor a list. What stays is a number per card of the case: how many lists it has been on. From the list either side can start a trade (the vendor only with cards they are being shown),
hold a card, and the vendor can mark a card sold to that visitor. Cards that are only there to be seen are never on it. Vendors can show each other lists from the day
before the show. A vendor who does not want visitors told which of their cards they are looking for can turn that off there.

**Several cards, one request.** On the same page "Ask them to hold these 5" asks for the ticked cards of the case at once, at most `MAX_TOGETHER` (10), also
before the doors open. Only cards the list itself found can go along. Each card is a row in `reservations` as ever; `asked_with` (the first row's id)
binds them, so the vendor gets one alert and one box on Holds ("Hold 3, say no to 2"), the visitor one answer that names yes and no, and the limit
at one table counts it as one request, the limit at the show each card (`requestTogether`, `answerTogether`; `roomToAsk` says it before anything is sent). A hold for one card has `asked_with` 0 and works as before.
All matching cards (up to 100 of a side) are there to pick from: ten open and ticked, the others under "Show 9 more", any ten to ask for, and "Cheapest first" by market value. Whoever asked sees
them under Holds as one block that says what became of each (`AskedTogether`), until the last of them is over.

## Last call

Shows can have door times, per day (`show_hours`, by day number, so they move along with the dates). Without them nothing claims to know
when the doors close; the walk then plans from 9:00. On a show day a vendor picks cards at `/my-shows/<slug>/last-call` that they would
rather talk about than carry home. The list is ready picked from what is heavy, what came home from earlier shows and what nobody has
asked about; cards with a hold, an agreed trade or personal collection are never on it. The public reads one phrase everywhere,
`LAST_CALL_PHRASE` in `src/lib/last-call.ts`, and there is no amount anywhere. `/shows/<slug>/last-call` puts a visitor's own matches
first (want list, sets, saved, looked at) and plans a loop that fits the time left.

Nothing runs on a timer. Which cards are on last call is worked out from the clock, so it ends when the doors close, and what is left
heads the "Back home" list. Alerts (one per person and show day, only for a real match) are looked at when a vendor saves and when
somebody opens a page of the show, in the last two hours. The demo show (`show_hours.demo`) is always 35 to 95 minutes from closing.

## Photo of the case

A vendor takes the photo they would post anyway and says which card is which (`/my-shows/<slug>/photo`). On the page of the case visitors
tap a card in it and get its name, market value and page. A card without a mark is not listed: they tap it and ask what it is.

- **Who sees it when.** Everybody, while the doors are open, and nobody else but the vendor before and after (`casePhotosOpen`). A photo of a full case the evening before is a list of what to steal, and "here in the case" is only true while the case stands there. The case and card pages say where a card lies, never what is the dearest. The picture is deleted `CASE_PHOTO_DAYS` (7) after the show.
- `case_photos` has the marks (dots) as JSON in one row, so a page reads one row for each photo; `case_photo_bytes` has the picture, up to 320 KB as base64, and no page reads it. `/shows/<slug>/photo/<id>-<version>` serves it. A browser keeps it for good (`private`, a new photo has a new address); before and after the doors nobody but the vendor, or an owner with a report, gets it, and then it is not stored at all.
- A mark is one copy of a card in the case, so held, sold and removed cards follow the list by themselves, and a card that is "Not at the show" has none. `src/lib/casephoto/spot.ts` decides which mark a finger means, for the phone and the server alike: the nearest one, 44 pixels wide at least, and never further than a little over half way to the next card.
- **A new photo in the place of an old one** keeps the marks where they are and asks the vendor to check them. Until they say "They fit now" nobody is led to a card by it, and open questions about the old picture end.
- **Two phones.** A mark or a question made on the old picture is refused with a sentence (`v`, the version of the picture). "All marks at once" sends the cards it took off, so marks another phone made meanwhile stay. Nothing is taken after the show has ended.
- **Asking.** One tap, no words. Everybody who taps the same spot is one question (`case_spots`), the vendor hears it once while questions wait and is not told who asks, and the answer goes to all of them: one of their cards, a new one by quick add, "Not for sale" or "Come and look". Limits are in `SPOT_CAPS`.
- Marks wait on the phone without signal (`src/components/casephoto/taps.ts`). A photo or a question does not: it says so, and the photo stays on the open page to be sent again.
- The photo goes through the same check as a second look's (`src/lib/eyes/photo.ts`): nothing but the picture is kept. Faces and price stickers are the vendor's to keep out: they are asked, nothing is detected. "Report the photo" is at the foot of the page of the case.
- The demo's photo is drawn from its own cards when the demo is made (`src/lib/demo/glass-case.ts`, `src/lib/post-art/jpeg.ts`).
- **All marks at once** (`WholeCase.tsx`, `src/lib/glass/photo.ts`): the vendor drags the rings onto the four outer cards. A homography lays the rows between them, also rows of different lengths, and a middle row that lies otherwise has ends of its own. With a plan the names are known; without one the cards are named from left to right, with the ten likeliest to tap. It is one write for the whole photo, and Undo takes it back. Marking card by card stays.

## Guess the grade

A vendor covers the label of a slab with a note and stands it on the table (`/my-shows/<slug>/guess`, or "Cover the label" in a row of My case).
A visitor scans the code beside it, looks at the real card, taps a grade, and hears at once: "PSA 8. You said 9."

- **The answer leaves the server only with a guess** (`src/lib/data/guess.ts`). Before it a page has a key, the name without a grade, and the company. No picture (it may show the label), no number of the card or its label, no link to the case. `src/app/guess.test.ts` compares what is sent for an 8 with what is sent for a 3. The slab is in the public case with its grade: somebody can look it up, and it is a game for oneself.
- **Which slabs**: on the table, not on hold or personal, and with a plain number on a scale we know (`src/lib/guess/scale.ts`): no Authentic, no autograph grade, no qualifier. Asked at each read, so a slab that is sold, held or put away is out by itself. `MAX_COVERED` (3) for a table. The code names the table, so the sign stays when the slab changes. A helper can't cover one.
- **Rows.** `show_vendors.covers` says which (no page reads a row more for it), `guess_tables` has how many people said what, one row for a table, no names, gone a week after the show. `grade_eyes` is one person's list. A guess writes two rows at most. Signed out, and in the demo's shared accounts, the list is a cookie (`src/app/_lib/eye.ts`) that moves into the account at sign-up. `GUESS_CAPS` ends counting for a script; it still gets its answer.
- **Your eye** (`src/lib/guess/eye.ts`): from five slabs, and a lean only when chance would rarely give it. A 10 can't be guessed too high, so it does not count towards "too low". How others guessed shows from three others on. No ranking of people or tables.
- **A thumb slips.** For 2.5 seconds after the tap (`HOLD_MS` in `src/components/guess/box.ts`) another grade can be tapped instead; nothing is sent before that, so nothing can be known. Then the guess goes out and stands.
- **The grade in the card's own words**: vendors write "Charizard PSA 8" or "4/102 (8)" into a name or a number. `cardOnTable` takes out companies, grade words, cert numbers, and whatever is this slab's own grade.
- Without signal the guess waits on the phone and says that the answer is not there. It carries whose it is (`w`): on a phone that is somebody else's by now it is not sent, and the server refuses it.

## Next to one in a slab

The hall as a reference library: `/shows/<slug>/beside` names up to three tables that have the card in somebody's hand, or one of its set, in a
grading company's slab, what to ask there, and three to five things to look at with both side by side. From a raw card in My cards
(`?card=`, its owner only), or by typing it there. Only while the doors are open. The page has no script of its own and writes nothing.

- **Which slab** (`src/lib/beside/match.ts`): the same printing, then the same set and finish, then the same set, each with what it is good for. Never another print run, language, reprint or later release (`AGAIN`), nor another code before the number (LOB-001, LOB-EN001, SDK-001); when a run or a year is not written, on one card or on both, it says to check that first. The same card in another finish is "the same card in another version", never the same. The print run is also read from the name and the number, where many vendors write it.
- **Which table** (`src/lib/data/beside.ts`): lying open, plain grade, not on hold, personal, or covered for "Guess the grade"; not a table that is away. Equally good tables are shared out by a number, or by the way from where the walk knows somebody stands. **A vendor opts out where they already do**: "No looks at my cards" (`/my-shows/<slug>/eyes`) covers this too.
- **It gives no verdict** and says so. Not offered on a vendor's card, in a case, a trade or a message, where it would read as a doubt about somebody (`src/app/beside.test.ts` keeps it so). No grade, number or value is shown. The tap after the look is only the `#` of the address.
- Not in the saved copy: that does not know who is away or said no, so without signal nobody is sent anywhere. A page that is open stays.
- **For somebody who knows cards to check** (`src/lib/beside/checks.ts`, `ONE_RUN`, `AGAIN`): the shadow beside the picture frame tells print runs of Base Set apart; which early sets had a 1st Edition; cards of one early set share their bottom line of small print; the green dot on the back of Magic cards is worth a loupe; Yu-Gi-Oh! cards have a small foil mark at the bottom right; colours differ between genuine print runs.

## Lay out my case

`/my-shows/<slug>/glass`: which of a vendor's cards go under the glass and where, drawn as the case. Reached from "Photo of your case", from
"Before the doors" and by "Pictures of my case" in "Everything for this show". Only the vendor sees it: not visitors, not other vendors, not a helper.

- **The choice** is a pure function (`src/lib/glass/plan.ts`, changes by hand in `edit.ts`): the same cards give the same case. It weighs cards as the picture for social media does (`src/lib/post/choose.ts`), so demand counts from three people on and never says who. Slabs lie with slabs, sets, characters and sports side by side, what people look for where eyes land first, and no card twice. Without any demand it is a varied, tidy case, and the reasons claim nothing.
- **Never proposed**: cards that are held, sold, at home, in a lot, missing or asked for, and those behind the case or in a personal collection. The last three kinds the vendor may put in by hand.
- Tap two places to swap them, take one out (the next best comes in), pin one, undo. "Lay it out, row by row" is a list with each card's box; its ticks are on the phone only. "They are in the glass now" sets the place of all of them in one go.
- **The morning after**: places whose card was sold, held or taken away are filled, and nothing else moves. "Before the doors" says how many in one line. A vendor who marked their photo and never made a plan gets the same from the marks.
- `case_plans` has one row for each table at a show, as JSON. Changes wait on the phone without signal (`src/components/glass/taps.ts`). The pages of cases, cards and walks read none of it.
- A plan that another phone changed since is not written over: the page says so and has "Load it again". Which phone it was is a random word in its own storage, saved with the plan.

## The owner's desk

`/desk` is where the people who run the site see what was reported, oldest first; for everybody else it is a 404. Who they are is one
setting, `SHOWSWAP_OWNERS`: `email=key`, several separated by commas. On Cloudflare it is a secret (see DEPLOY.md); locally put it in
the environment:

```bash
SHOWSWAP_OWNERS="you@example.com=a-long-key-of-your-own" npm run dev
```

Sign in with that address, open `/desk/key` and type the key (at least 20 characters) once. ShowSwap then remembers that account.
**Why a key and not just the address:** nobody checks at sign-up that an address is yours, so somebody could register the owner's
first. They would have the address but not the key. The key alone is no use with another address either. If somebody did take your
address, list another one of yours. The account counts as an owner only while its address and the same key are in the setting, so
changing or removing the entry ends it at once, for everybody who used the old key. Five wrong keys in ten minutes stop further tries.
Only a keyed hash of the key is stored, and the key is never logged or sent back. Demo accounts (`@showswap.test`) are refused
whatever the setting says.

- **Reports** (`src/lib/data/reports.ts`): messages, the words with a hold, a case with its profile, the photo of a case, a card's photo or story, a show, and second looks. One
  table and one function, `report()`; five a day and ten open per person. A second report on the same thing replaces the open one. By itself a report on a table changes nothing visitors see. Wants and sets are private and cannot be reported. Whoever a
  report is about is told what happened to their thing, never who reported it.
- **Decisions** (`desk.ts`): leave it, take it down, or pause the account. Each can be undone, and each is written down in `desk_log`.
- **A paused account** can sign in, read, say no, and download its cards. `assertActive(userId)` in `standing.ts` is the one check.
  **Call it first in every new function that writes something others can see.** `standing.test.ts` walks every exported function of the
  data layer that writes, and fails for one that neither calls it nor is on its list with a reason.
- **Blocking** (`blocking.ts`) works both ways and says nothing to the other person. Use `assertReach(me, them)` where one person
  reaches another, and `apartCheck()` where ShowSwap puts a group together. Public pages stay public.
- **Leaving** (`leave-account.ts`): "Delete my account" removes what is only theirs. Finished trades and holds stay in the other
  person's records without a name. A show with other vendors in it stays up, because it is their show too; an owner can take it
  down. `USER_COLUMNS` says what happens to every column that names a person, and a test fails when a new one is missing. "Download my
  cards" (`/account/cards.csv`) is a file that the importer reads again.
  The name goes out of sentences others read, too (`name-gone.ts`: alerts, ended trades, walks, shared days). A new place that stores a name belongs there.
- **Who sees what** (`/who-sees-what`, at the foot of every page) says it to visitors: email, searches, want list, cards, walk, holds, messages, children,
  leaving. On top stand two short lists, what a table shows and what nobody sees: what a table's page shows anew goes in there too. A link to one part (`/who-sees-what#children`) opens it (`OpensAtHash`). Every line is a promise, so whoever changes who can see something changes the line too. What a test can try is in its `page.test.ts`.

## A second pair of eyes

While a show is on, anybody, there or not, can ask for a look at one card (`/shows/<slug>/cards/<id>/eyes`): up to three things to
check and a short question. Nobody gets a message about it. People who tapped "Count me in" at the foot of their walk see one request
at a time, on the stop they are about to make, and only if the card is at that booth, on the way there or right next to it
(`eyesForWalk` in `src/lib/data/eyes.ts`, `src/lib/route/near.ts`). The vendor is told once per card and day, may answer as well, and
can say no for a card or the whole case at `/my-shows/<slug>/eyes`. `/eyes/<id>` is one request, for whoever takes part in it, and
`/eyes` is the list with "You've been someone's eyes 4 times". A request ends when the doors close or the card leaves (`eyes-settle.ts`).

About a raw card the question for corners, creases, centering and back stands ready above the empty message field (`src/lib/condition-ask.ts`); where a vendor takes no messages from new people, the card's page links to that one question. The
vendor can put their answer into the note buyers see with one tap, and take it out again (`src/lib/data/answer-note.ts`). Graded cards have neither.

Photos are redrawn on the phone at 1200px at most (`shrink.ts`). The server takes only JPEG and WebP up to 200 KB, reads the file
structure and throws away everything that is not picture (`src/lib/eyes/photo.ts`), and keeps it as base64 in `eyes_photos`. Only the
asker, the looker and the vendor can load one, uncached. They are refused after 14 days and deleted the next time anybody opens a walk
or a request; `PHOTO_CAPS` limits them per person, per show and altogether.

## Split the lot

A vendor ticks cards in their case and says "They go together: make a lot": a name, one line, no price. While the lot stands
(`lots`, `lot_cards`) none of its cards can be held, traded, put in a three-way trade, asked for or sold alone; every place that would do so asks
`src/lib/data/lot-guard.ts` first. A lot stands with its vendor and on its cards, and its page is
`/shows/<slug>/lots/<id>`; one's own group, open or agreed, stands under Holds (`mySplits`). `/shows/<slug>/lots` leads to the show.

For each lot ShowSwap looks for two to four people coming to the show who want most of it between them, from want lists, set holes
and saved cards. The search is pure and bounded (`src/lib/lots/split.ts`): most of the lot covered, then the fewest people, then the
fairest shares. Each is told counts only. Names and shares appear when everybody has said yes, and only then does the vendor hear of
it. The vendor's "Hold it for them" makes ordinary reservations for the whole lot, one tap sells it, and each person adds exactly
their own share through `handover.ts`. Somebody on their own can tick cards and wait: "find me someone for the rest".

Anything that changes the lot or the group ends the group for everybody in one transaction (`src/lib/data/lot-settle.ts`): holds are
released, people are told why, and those who had said yes are looked for again. Nothing runs on a timer; `sweepLots` runs after the
show, walk and lot pages have gone out.

## Find cards you like

`/shows/[slug]/warm-up`: one card at a time from the cases of a show, "Would you cross the hall for this?", 12 to 15 times. Then who they are in plain words, a walk of the booths that have cards they like, and up to three wants to accept. No account needed.

- `src/lib/taste` is pure and runs on the phone and the server. A card has traits (kind, era, set, name, town of the player, finish, graded or raw, value band). `Learner` weighs every "into one or two of these" against the answers (Bayes, allowing for slips) and `next()` picks the card whose answer teaches the most. Same answers, same card. `taste.test.ts` plays it with simulated people against random order.
- The words (`words.ts`) come from the answers alone, never from what is in the room.
- Answers live in `taste_answers`, or for somebody signed out in an httpOnly cookie that moves into the account at sign-up or sign-in (`src/app/_lib/taste.ts`). The end of the page shows all of it and erases it (`WhatYouSaid.tsx`); `/taste` leads there, and is that part alone while no show has enough cards.
- Private: nothing made for vendors or organizers may read `taste_answers`. It changes the order somebody sees ("Cards you may like first"), never what is there.

## What search understands

Every search, want and question in the Ask Log reads its words in one place (`src/lib/search`), on the server and on the phone.

- **As it is said:** an article in front of a name counts for nothing (`bare` in `match.ts`: "a pikachu"), but "A.J. Brown", "A Rod" and "The Rock" keep theirs. "Pikachus" is Pikachu (`meaning.ts`), "dragons" is dragon (`words.ts`, `types.ts`). A page reads up to 200 letters of a search, and of more the beginning and the end, with "…" between them (`searchText` in `types.ts`).
- "Legend of Blue Eyes White Dragon" is written short on both sides (`shortSet` in `src/lib/db/text.ts`), or every card of that set answers to "bewd".
- **Wishes** (`wishes.ts`): "under 40 dollars", "forty dollars" (number words only right before "dollars" or "bucks"), "1950s", "vintage", "graded", two kinds at once. Read only where the words as typed find nothing (or have a "$"),
  and then they are the same filters as under "Filter and sort" (`src/lib/data/narrow.ts`, on the lists that are kept). Whoever says what they want to spend sees what is for sale here; with "Can buy here" what is on hold comes last in every order and is counted by itself. A tap on a sport, a kind or an order takes along what was typed and ticked (`KeepTyped.tsx`). The page says how many cards have no value or no year. The copy on the phone knows them too (`narrowPocket`).
- **Several grades** (`grades.ts`): "psa 9 or 10", "psa 9 10", "psa 9/10", "psa 9+", "9 and up" are always read as a wish, also where the words find a card, and the page says "PSA 9 or 10". One grade, "psa 9", stays words, and "9/10" alone a number. In the address: `graded=1`, `9-up`, `10`, `psa-9-10`. Without signal the filters of the address hold; new ones are typed.
- **What collectors say** (`words.ts`): nicknames, set abbreviations, shorthand, each as another way to write what is on the card. This is the
  file to add a word to, one line each; `words.test.ts` checks the form. A nickname for one printing has that printing's number or art in it.
- **Names in other languages** (`data/species*.ts`): Pokemon in Japanese, Korean, Chinese, French, German, Spanish and Italian, from
  [PokeAPI](https://github.com/PokeAPI/pokeapi) (BSD 3-Clause). `scripts/search-words.ts` makes these files. A phone fetches them only when a search needs them.
- **Slips of the thumb** (`correct.ts`): only when nothing was found, only towards words on cards in the same place, and always with the line
  "Nothing for “charzard”. Showing Charizard." and a way back. Numbers are never changed, nor real names: Jordon does not become Jordan.
  Wants are never corrected on their own; the want list asks "Did you mean Charizard?" and shows where that one is.
- **How it is kept, in a slab or not** (`KEPT_AS` in `words.ts`): "mint griffey", "raw", "off center". A card's search text ends with marks that nobody can type (`markers` in `src/lib/db/text.ts`). "Mint" in the name of a set still counts, and a vendor's private notes are never in that text.
- **A name as it is heard** (`nameNear` in `correct.ts`): "Isaiah Thomas" is Isiah where only he is here, "Griffy" is Griffey, and the page says so. A name that is here as typed comes first, with the other beside it ("Also here"). Two names in one question at a vendor's own table and in My cards: `bothOf` in `either.ts`.
- **A word that is on no card** (`without` in `correct.ts`) is left out and named, "No card here with “sparkly”. Showing Griffey.", when the rest names somebody who is here. The organizer reads nothing of it (`askedAtTable`). A whole sport or game (`kindAsked`) is never "nobody has it": many lists do not say it. `everyday.test.ts` asks a hundred everyday questions in five places: add to it what somebody asked in vain.
- **A missing child** (`src/lib/search/missing.ts`) is read before anything else a search can mean: "Missing a child? Go to the nearest staff at once", and no kids' tables or cards above it. So are a child found alone, somebody hurt and "somebody is bothering me" (`BOTHERED`): that one leads to `/shows/<slug>/help#bothered`, which `hallHelp()` also gives to Report and Block, and to My case. What was stolen, lost or damaged leads to the help page (`sentence.ts`).
- **A set from a notebook** ("65 Topps FB", "71 Topps baseball: 5, 100, 250") is read by `src/lib/sets/said.ts`, for the paste page and My sets:
  one want for each number, kept as "1971 Topps baseball #5", where the number is the card's and never a grade.
- **The same want with and without the sport** ("1971 Topps #5", "1971 Topps baseball #5") is one, where cards of that set are known in that one sport only (`src/lib/data/want-twins.ts`): the longer line takes
  the place of the shorter, and what stands on a list twice from before counts and alerts once. Older names of a set in My sets join the right one, numbers included (`putRight` in `sets.ts`).
- **A pasted deck** (`src/lib/wants/paste.ts`, `same.ts`): headings and notes are left out and shown under "3 lines skipped". "2 Thoughtseize" and 1 in the sideboard are one want for 3. A line that is on the list already
- **Its game and its basic lands** (`src/lib/wants/deck.ts`): the form of a list says which game it is of (Arena and Moxfield, Pokemon TCG Live, One Piece). Its basic lands, energies and DON!! cards are left out, with one tap to put them back. The game is kept with each want (`wants.game`), and then only cards of that game count, by whole words: "Swamp" is no Swampert. A card that does not say its game still counts. What somebody types themselves is read as before.
  A basic land is left out of any list with something else on it, and a want that is nothing but a basic land (`landOf`) means only a Magic card with that name. The rule is in `want-match.ts`, so old wants follow it in alerts, walk and counts too. A question typed into a search is not a want.
  is said ("you need 2"), with one choice for all: keep the higher number, use the new one, or add them. With the new number a card they have enough of goes off the list, which the line says before saving. A certain printing beside "any" stays a want of its own until somebody taps "It is the same card".
- **"You have 1 in My cards. Missing: 3"** (`own-free.ts`, `src/lib/wants/own.ts`): a pasted line says what lies in My cards, and one choice above looks for all or only for what is missing. Not counted: sold, promised, on hold, lent, reported missing, or in their case for
  others to take; another set or number; and anything for a customer. A complete line can still be read and is not saved. What is in their case for sale or trade is said ("You have 4 in My cards, for sale or trade") and counted only after one more tick.
- **A purchase goes off every want it answers** (`want-also.ts`), for the same person only and never below nothing. "Undo" gives back what was taken (`bought.facts.also`, `reservations.want_also`, which no vendor reads).
- **A line of a want list** is read as a search is: "2x" and "x2" are no words of a card. `want-match.ts` decides which cards a want means, everywhere, with two differences (`line.ts`): "PSA 10" is the grade and never the number,
  and "rookie" need not be on the card when the line names a maker or a number. Then only cards of the rookie year match: the year of the cards here that say rookie, or else the first year of that card here. The page and the alert say that the card does not say so.
  A want without a match gets one of three answers (`want-answer.ts`): a slip, "Listed, but not as “LP”" with the cards, or "Not listed at any show right now" with the word that is on no card. Such cards send no alert and are on no walk.

- **Questions** (`ask.ts`): one order for the show's page, the search over all shows (`src/lib/data/ask-shows.ts`) and the copy on a phone, and only where the words as typed find nothing: wishes, a type of Pokemon,
  the same without what is said around it ("where is", "do you have", "for a 9 year old", "who loves", "carte"), then a slip,
  and last of all a name that is here, anywhere in the sentence (`named.ts`): "Charizard, what can I get for 30 dollars?" The page says that the other words were not used. A name that is also a word ("Mew", "Will"), or a line that is no talk ("charizard shadowless psa 3"), only gets a button "Show Mew". A question that nothing here answers says so; it is never "Nobody has listed" and never counted as something people ask for.
- **Two things** (`either.ts`): "Pikachu or Charizard under $40" shows the cards of both, one of each in turn, when each is here by itself; two vendors work too. A name with "and" in it is looked for first, and "Sword and Shield" is one name.
  Inside, such a search is its parts with `EITHER` between them (`match.ts`), and the same index answers it. Each part is counted as asked for. "Pikachu, Charizard" is read alike, and so are two names of Pokemon side by side.
- **A table and a card** (`tableIn` in `place.ts`): "vintage vault gengar" lists what that table has of it. When it has none, the page says so and lists the others. The whole name has to be there.
- **A table without cards** is found by its own line, if it has a booth number (`serves` in `place.ts`): first for "grading", for other words only when no card fits. Nobody else's line is searched.
- **"Slab City Hobby"**: when nothing is found for the rest, "slab", "graded" and "vintage" were part of a name.
- **Whole sentences** (`sentence.ts`): "where can I get a card graded" is "grading", "where do beginners go to trade" is "beginners", "what time do you close" is the door times and "the way out" the entrance. A long sentence in which only one word is known (`isSentence`) is answered as not understood, not as a card nobody listed. "Graded Charizard" stays a search for cards.
- **Types** (`types.ts`, `data/pokemon-types.ts`): "water type" is every Pokemon of that type in the games, 2 KB for all of them. "Water" alone finds the word first, with a line to the type and its number above the first card. "A water pokemon" is searched as "water pokemon" (`withoutArticle`). "Water or fire" shows the first and has a line to the other.
- **Short years** (`isShortYear` in `meaning.ts`): "griffey 89" is a card with that number and also one of 1989, in every search and for wants; the number comes first (`firstOf`).
  Not after a grader, a set code, "bin" or "no.", nor beside another number, and with a Pokemon only from 96 on. "'89" is only the year, "#89" only the number.
- **Surnames** (`surname.ts`): after "roberto clemente" come the sports cards whose whole name is "Clemente", by themselves and not counted with the others. A remark beside it, "Gretzky (creased)", is no part of the name. A pasted list names no sport; then the maker in the set does. Where nothing with the whole name is still for sale they come first, and no page says that nobody has listed it.
  A vendor's search in their own cards ("Do you have it?", My cards, "Add cards", a helper's table, the copy on the phone) knows them too, with any word before the surname taken for a first name, and says "that says only “Clemente”". One's own count as found, so nothing is noted for the organizer.

- **Places** (`place.ts`): on a show's page a booth number, a vendor (three letters that begin a word of the name are enough), "restroom", "food",
  "beginners", "lost", "grandfather" (the page for a found box), "gift" or "dollar box" gets one line above the cards, with signal and without. The words for a place must be the whole search. Such a search is not counted
  as something people ask for, unless part of a vendor's name also found cards.

`queries.fixture.ts` has 360 searches with the right answers. Add one there when a search goes wrong.

## The pocket show

Opening a show that is on, or starts within a week, saves it on the phone: every case, the floor map and, signed in, the
person's walk, holds and wants. `src/lib/pocket/format.ts` describes the format: fixed parts with a hash each, so a phone sends the token
it has and gets only what changed (`GET /api/pocket/<slug>?have=<token>`, 204 when nothing did). `src/lib/data/pocket.ts` keeps
the finished parts in memory and looks at the database at most once a minute. The matching rules are in
`src/lib/search/match.ts`, used by the server's SQL and by the phone.

The personal part comes from `/api/pocket/<slug>/mine`, is kept in its own cache and goes at sign-out or when somebody else signs
in (`src/components/pocket`). The service worker (`src/lib/pocket/worker.ts`, served by `/sw.js`) goes to the network first for every
page and stores only `/pocket`, fetched without cookies, which draws the address it was opened at from the saved copy. Set
`SHOWSWAP_OFFLINE=off` to remove the worker and all saved data from phones as they come back; `next dev` has it off unless it
is `on`. `/today` is where the installed app starts.

Without signal `/reservations` and `/wants` show the holds and wants that came with the walk (`src/app/pocket/OwnView.tsx`), with their age. Messages are not kept.
`src/components/pocket/Seen.tsx`: what My walk, Holds or a card said live is written into that copy at once, out of what the page has in hand, so without signal nobody reads less than they saw last.

### When the signal goes in the middle of a tap

`src/components/signal/wire.ts` stands between every page and the network (`src/instrumentation-client.ts`), so no button needs an answer of its own to this:
- **A tap** (any server action somebody pressed a button for) carries an id, `x-tap`. When no answer comes, the page stays as it is, with what was typed, and a strip says "We don't know yet if your hold for Lucas Raymond arrived" (`data-sends` on a form gives it the word). The strip has a place of its own under the header, never over the foot of a page, and what else stays up there stands below it (`--top-h`). It is in the saved copy too, and goes at sign-out. Once there is signal the phone asks `/shows/-/live?of=tap`. It arrived: the same request goes out again with the same id, brings the answer, and the strip says "Sent" for a few seconds. It did not: "Not sent", with "Send again", also from another page: the form, without files, sign-in or anything secret, waits in `sessionStorage`.
- **Sent twice is done once:** an action that makes something new, or whose second try would be refused, does it inside `once(userId, await tapId(), …)` (`src/lib/data/once.ts`). The deed and its id are one transaction in `taps`, kept for two days. An action that only sets how something is does not need it. A new action that creates something does.
- **What the site refused** keeps its reason on the next pages and is never offered to be sent again. **"It arrived"** is said once, soon after.
- **A page that refreshes itself** waits for the signal instead of being thrown away. **A link** opens the saved copy; where there is none it says so and opens by itself later.
- **The walk goes on:** ticks wait on the phone (`src/components/walk/ticks.ts`) and are laid over the saved walk (`src/lib/pocket/ticks.ts`), marked "Not sent yet". A tick on the live page without an answer goes there as well. Whatever page opens next sends them, and has them counted before it is drawn: until they are sent they also travel in the cookie `showswap_ticks` (`getCurrentUser`), and the id makes each count once. The personal part of the copy is renewed after every other tap on a page of the show (about 560 rows read for a visitor with a full walk), and otherwise every nine minutes instead of five.
- `src/app/error.tsx` and `global-error.tsx` stand in for the framework's own page. A page that came halfway is loaded again once by itself.
- An answer whose scripts are not on the phone yet waits for them. What a page loads later without being asked stands in `orNothing()` (`src/components/or-nothing.ts`), so that a missing extra never breaks it.
- We don't use Next's `experimental.useOffline`: it sends an action again on the word that one without an answer never arrived.

## Point at the slab

A phone finds a slab by its cert number. For a vendor (`/my-shows/<slug>/scan`, and over the packing list, where it opens without signal):
packing ticks each slab into the box as it is seen, at the table one slab shows what can be done with it now, packing up ticks it back in. For
a visitor (`/shows/<slug>/scan`): the card's page at this show opens. The last four digits, typed, always do the same. The camera starts after
a tap and stops when the page is left or hidden; pictures never leave the phone. No grading company is asked, and nothing here says a slab is genuine.

- `src/lib/scan/cert.ts` turns a code into a cert number. The grading companies publish no format that we found, so nothing depends on one: it
  takes bare digits, web addresses and longer rows of digits, looks among the cards at hand first, and asks when it is not certain.
- `src/lib/scan/barcode.ts` reads striped codes (Interleaved 2 of 5 and Code 128). It is our own because the general readers look along rows
  and columns of the picture only, and lose the low, wide code of a label when it is turned by some 10 degrees or badly lit.
- QR codes are read by the browser's `BarcodeDetector` where it has one, otherwise by zxing-cpp (Apache 2.0, packaged by zxing-wasm, MIT) from
  `public/scan/zxing-3.1.9`: 1 MB, 0.4 MB on the wire, fetched when a camera is turned on and then kept for use without signal. WebAssembly needs
  `'wasm-unsafe-eval'`; only the worker's own response has it, the pages' policy stays as it is.
- To take a newer zxing-wasm: change its version in `package.json`, copy `dist/reader/zxing_reader.wasm` and `dist/iife/reader/index.js` into a
  folder with the new number, and change `SCAN_DIR` in `src/lib/scan/files.ts` and the path in `public/_headers`. `decode.test.ts` compares them.
- `decode.test.ts` reads drawn labels that were turned, tilted, dimmed, blurred and made noisy. Out of focus by a bar's width or behind a
  reflection nothing is read. It says nothing about real plastic: try real slabs before a show.

## Trade night

An evening of a show with folding tables, where the app says who sits where. The organizer sets it up at `/shows/<slug>/edit/trade-night`
(time, place, tables, seats) and runs it at `/shows/<slug>/trade-night`; `/room` below that is the big screen, with a bell. Everybody
else joins with one tap, with or without a booth.

- **The clock** (`src/lib/trade-night/clock.ts`, pure): rounds of 25 minutes. Nothing runs on a timer. Whoever asks first after a round
  has ended writes the next one down (`nightNow` in `src/lib/data/trade-night-seat.ts`). Times are kept as day of the show and minutes.
- **The seating** (`seating.ts`, pure, the same result for the same people): what counts is the best reason each person has to talk to
  somebody new at the table, more for those who had nothing or no chair before. Friends stay together, blocked people apart, and a kept
  seat stays. It fills the tables one party at a time and then tries a fixed number of swaps.
- **The reasons** (`reasons.ts`): a want, a hole in a set, something close to a want, or what both brought. The phone works its
  sentences out with the same code. Others learn "wants your Gengar", never the words of a want or which set it is for.
- **What it is worth** (`simulate.ts`, made-up people, three to six rounds, the same friends and blocks; against tables drawn by lot). Share of
  turns at a table with a trade in at least one direction with somebody new: 60 people 78% against 43%, 200 people 88% against 46%. In
  small rooms there are simply fewer matches and people meet again: 24 people 53% against 29%, 8 people 26% against 17%. Run it with
  `SIMULATE=1 npx vitest run src/lib/trade-night --disable-console-intercept`. Real binders will give other numbers.
- **Privacy**: names are chosen for the evening, on the big screen only for those who say yes. A trade link shows only when the other has
  a case here and goes by the account's name. Cards are forgotten when the evening ends, people a day later, so that a report or a block is
  still possible.
- **No signal**: the page stays, and the phone keeps the table of the round (`src/components/trade-night/kept.ts`) until it is over or
  they sign out.
- **The demo's evening** has no fixed hours: it is in its second to fifth round whenever somebody looks, and starts afresh every 100
  minutes, or ten minutes after a visitor paused or ended it.

## Your day at the show

`/shows/[slug]/day` turns what somebody did at a show into a poster: their way through the hall, stamps, cards that came home and how.
Vendors have their own (`?side=table`). A show of several days has one for each day and one for all of it.

- `src/lib/data/day.ts` collects the facts, `src/lib/day/words.ts` writes the headline from them, `src/lib/day-art/poster.ts` draws. No
  amounts anywhere, no names of other private people, and fewer than three people are not counted. The line joins stops we know of, by
  the shortest way; it is not a recording of where somebody walked.
- What is ticked off is taken out of the facts (`choose`) before anything is written or drawn.
- The SVG has no fonts in it: letters are outlines (`src/lib/day-art/type.ts`, made by `scripts/day-type.py`), so Safari and the
  canvas draw the same picture. The phone makes the PNG.
- A link (`/day/[token]`, table `day_shares`) shows a copy of the facts as they were when it was made. Switching it off deletes the row.
- Link previews need a JPEG or PNG, and drawing an SVG on Workers takes a native module or megabytes of WebAssembly. So the person's own
  browser makes a 1200 by 630 JPEG, and the server checks type, size and dimensions and strips its metadata before it keeps it.

## The big board

`/shows/<slug>/board`, the show on an old television at the entrance: what was just put out, what the hall looks for, new tables on the floor
map, slabs to guess, the last hour, the trade night's clock, the hours before and after the doors, and always the code to the show. The organizer
opens it from "The organizer's part", and types `<site>/p/<number of the show>` on the television. Data: `src/lib/data/board.ts`, rules: `src/lib/board` and `src/lib/data/vouch.ts`.

- **It is not a page of the app.** Browsers in televisions are years old (Tailwind 4 needs Chrome 111), so the route sends a small document of
  its own, with `public/board/board.css` and `board.js` in what Chrome 79 understands. `src/lib/board/screen.test.ts` keeps it that way.
- **Anybody with the address may open it**, so nothing is on it that is not public: no value, no price and no order that gives one away, no name of
  a visitor or a vendor, nothing on hold, not for sale or at home. **A card behind the case stays off**, which is how a vendor keeps one off it.
- **Turns.** Newest first, at most three cards of a table ("+197 more there"), and every table before the second card of any (`turns.ts`).
- **Words.** Vendors type names and visitors type wishes. Only a **whole name** that is known goes up, because "Karen Smith" is made of words that
  are on cards too: a Pokémon, a name on a list of real cards and players, one TCGplayer sells (the address of its market reference says so), or one that
  three vendors have who signed up before the first day. The list in `vouch.ts` keeps rude words, adverts and loose numbers off even then. What does not
  pass is left out and is found everywhere else as before. A set has to exist, and a booth has to look like one. The organizer's own words stand as written.
- **One vendor cannot keep the screen**: a card taken out and put back, or deleted and typed again (`case-out.ts`), is not new, and what is new
  interrupts the turns at most every two minutes (`isNews` in `board.js`).
- What the hall looks for: from three people (`askedHere`), only cards and players, the number in steps, and booths only from "What I buy".
- **What it costs**: a screen asks every 25 seconds, not while hidden, and every ten minutes in the weeks before. The answer is shared for 15
  seconds, is made of the kept lists of the cases (6 rows while nothing happens), and writes nothing: the clock of a trade night is read by `nightClock`,
  which seats nobody.
- **Without a network** it goes on with what it has, and drops what is no longer sure: a card after 90 minutes, wishes and the map after 15,
  everything but the way to the show after an hour. It loads itself again when there is a new version, but only once that can be fetched.
- The picture moves by a few pixels all the time and changes sides every half hour, for the sake of the screen. Arrow keys turn the pages, space stops them.
- The font is `public/board/archivo.woff2`, with its licence next to it.

## Missing slabs

A graded slab has a number of its own, so a lost one can be asked after. Its owner puts up a notice (`/cards/<id>/missing`), and whoever has that
very slab in front of them, grader and number, reads it before it goes into a case or changes hands: scanning, adding, importing, filling a
case, trades, Two binders, handovers. Rules in `src/lib/data/missing.ts` and `missing-settle.ts`, words in `src/lib/scan/missing.ts`.

A wrong notice hurts somebody who bought in good faith, so the rules lean towards whoever has the slab:

- **The words accuse nobody.** "The owner of this slab says it went missing in Novi on 12 December." The page makes that sentence from a show's
  town and a day; the owner cannot write to the public at all, so there is nothing to insult anybody with. The police number and photo are the owner's alone.
- **No notice means nothing.** Screens stay silent; none says that a slab is "clear". The visitors' scanner shows a notice only for a slab
  that is in no case at the show: a passer-by must not learn something about the vendor behind a table.
- **The owner never learns who or where.** They hear once, at the earliest 3 days later, that somebody saw it: by then a weekend's show is over,
  so the time does not give the place away. They get what to do next (grading company, organizer, police), and that nobody should be confronted.
  The holder can write to them, a choice, and is told first that both names show.
- **Only a slab that was theirs before.** It must have been in the collection, with this number, 14 days before the day it was last seen. Somebody
  who notes a number at a weekend's show cannot claim it. Changing the number starts the 14 days again. A card that came by a
  ShowSwap handover counts at once: the record is the proof.
- **Not one they let go of.** Sold, traded or handed over ends it, also after the row was taken out, deleted or typed in again (`slabs_let_go`).
  "Not sold after all" within 15 minutes is a mis-tap; later it counts as a sale. A sale outside ShowSwap cannot be known: that is what the next rule is for.
- **One tap pauses it.** Whoever has the number among their cards says "There is a mistake", and the notice is off every screen until the desk
  has looked. Once the desk left it up, more taps reach the desk but do not pause it. Others can report it, which pauses nothing. The price
  of that rule: a dishonest holder can win some days. We chose that over a false notice that sticks to an honest one.
- **Two claims** on one number are told to the desk only, without names in the text; neither side hears of it. There is one notice per slab.
- **Limits.** 15 notices a day (a whole case can go at once), 30 open. It runs out after 30 days unless renewed. A vendor gets at most 5 alerts
  about missing slabs in 24 hours. Alerts go to vendors at that show and at shows in the same state in the next 28 days, not to people blocked either way.
- **Found** ends it for everybody who was told, and deletes who was told, the photo and the police number. The passport never mentions a notice.
  A deleted account takes its notices along; a paused one's are hidden. The copy of a show for use without signal has no notices in it, so
  without signal a slab somebody does not have yet shows nothing, and the owner's form needs signal.

Better than a notice is not needing one. Packing up, once the first card is back in the box and at most five slabs are out, the list and the
scanner name them with the last thing known: "Last known 2:40 PM, when you moved it behind the case" (`src/lib/data/last-known.ts`). It is only ever
something that was done on ShowSwap, in those words: not a claim that anybody saw the slab.

## The night-before post

`/my-shows/<slug>/post` ("To post" under "Pictures of my case", which is in sight and leads here first for the last three days before the show) makes a picture for a feed (4:5) or a story (9:16), and `/shows/<slug>/post` the same for the organizer: the floor plan filling up.

- **Which cards** (`src/lib/post/choose.ts`, pure): not the dearest, but a mix of what the case is about, what at least three people look for at this show, and what no other case there has. Held cards, lots, missing slabs and cards staying home are never in it. At most one personal-collection card is, marked "just to see". The vendor reads why each one was picked, and a tap swaps it for the next best.
- **The text** (`src/lib/post/words.ts`) says only what can be counted in the case.
- **The drawing** (`src/lib/post-art`) works through a small `Pen`. The phone draws on a canvas; the server draws link pictures with the same code and a pen in plain JavaScript (`raster.ts`, `png.ts`), its letters from `type.ts` (made by `scripts/post-type.py`). No photo from another site is ever in one. A vendor's own photo stays on their phone.
- **The link** `/p/<code>` remembers which cards were in the picture (`post_pictures`), also after one was taken out and put back. It opens the case with those cards first, says which of them are gone, held or staying home, and shows the nearest the vendor still has. After the show it leads to the vendor's next one. In the demo: `/p/vaultpic`.
- **Link previews** for a show, a case and a card come from `/preview/<kind>/<id>.png`. Nothing is uploaded: the server draws one when it is first asked for, keeps it in `link_pictures` (200 at most) and draws again when something on it changed. At most 40 are drawn in a minute. Past that, and for a case that was closed or taken down, the answer is `public/og.png`. Raise `LOOK` in `src/lib/data/preview.ts` when the drawing changes.

## Find it in the box

A vendor says once how a box, row or binder is sorted and which cards are in it (`/my-shows/<slug>/boxes`, "Your boxes" on the case page), and every
card gets a place: "White box: row 2, about a third in, after Gengar 094, before Gyarados 026". `src/lib/boxes` works it out and
runs on the server and on the phone: `number.ts` and `sets.ts` hold the order of numbers and sets, `layout.ts` the places, `plan.ts`
the words, the proposals and the checks on what a phone sends. Nothing is stored for a card. `box_plans` has one row for each
vendor, so sold, held, moved and new cards shift the answer without a write, and the boxes are there again at the next show.

- A card that fits two boxes is in the one whose rule says more about it. Cards behind the case are in no box unless its rule says so.
- Rows are taken to be equally full until the vendor says what a row starts with. Close to a border it says "End of row 1 or start
  of row 2". Cards that the order does not tell apart are "one of 4 in that spot", and none of them is named as a neighbour. Nor is a
  card that is kept aside or in a lot.
- "Found it" and "It wasn't there" are kept for the last eight answers of a box. Three misses in the last six, and more misses than
  hits, mean that the box is probably out of order; the vendor can then treat it as not sorted.
- Buyers read at most "Ask for the white box, row 2" on the card's page (`buyerPlace`). It is off until the vendor ticks it for a
  box, because it tells everybody where cards lie. It is never shown for slabs, for cards behind the case, on hold or in the
  personal collection, or for cards worth $100 or more or without a known value.
- A new set is one name in `ERAS` in `sets.ts`, at its place in the order of release. A set that is not there goes by its year.

## The best copy

Three tables can have the same raw card, and one of them is the cleanest. Where a show has two or more copies, the card's page, a search and
a want lead to `/shows/<slug>/cards/<id>/copies`: a short round past just those tables in walking order, a check to do with the
card in the other hand, and then the copies side by side.

- Each copy says whether it is for sale, its grade and its figure. Slabs of the company of the card it was opened from come first, then others for sale, and last what is for trade only or held for somebody else; each group in walking order (`planStops`).
- **Which cards are copies** is in `src/lib/best/printing.ts`: the same printing as typed by hand, so 1st Edition is not Unlimited, reverse
  holo is not normal and Japanese is not English. What one vendor says and another does not makes it "another printing here".
- **The answer** (`words.ts`) adds up what was tapped: a clear mark counts as three small ones, the front twice. It is not a grade
  and the page says so. A side nobody turned over is never compared with one that was seen. For slabs it is the number, then the look.
- **Centering** (`center.ts`) is measured by the person: four lines each way over their own photo.
- **Photos** are in IndexedDB on the phone (`src/components/best/kept.ts`) and no code sends one. They go at sign-out or after two weeks.
- **Remarks** are kept on the phone first and sent to `/api/copies/<slug>`; `copy_looks` has one row for a person and a show. Only `myLooks`
  reads it, for that person. No vendor learns of a remark, and a figure somebody writes in a note is just text.
- A remark ticks the card off on the walk when it was only there to be looked at. Holds and agreed trades stay.
- Without signal `/pocket` draws the same page (`src/app/pocket/CopiesView.tsx`). Asking for a hold needs signal.

## My money and prices

Vendors set no price here: a visitor asks, hears a number, and has forgotten it six tables later. "What did they tell you?" on a card's
page and at a stop of the walk (the button says "They told me a price, or I bought it") opens a number pad; `/shows/<slug>/told` has the answers together and one next step. It is a private notebook.

- **The numbers are only in `localStorage`** (`src/components/told/kept.ts`, one entry per account and show, 200 answers and 20 shows at most). There is no table,
  route or action for them, and none may be added: no vendor, helper, message, hold, alert or link learns of one. `told.test.ts` fails when code that talks to the server reads them.
- They stay after the show. The first tap on "Sign out" says how many amounts of purchases were never copied (`notCopied`). They go when the person clears them or deletes the account, or somebody else signs in on that phone, and with the browser's data. Signing out, or a session that ran out, only hides them until the same person signs in there again.
- **Nothing is judged.** The newest answer is first, never the lowest; the market value stands there with its source and no comparison. When only the vendor's own file has a number, it says so, with a link to recent sales. The pad does not show what another table said, because the vendor can see the screen.
- `src/lib/told/told.ts` is all of the logic: what counts as the same card (raw and slabs apart), when an answer is old (two hours, or another show day), a card listed again under a new number, a table that moved, and the next step.
- **"I bought it"** ends the want it was for, or takes one off "2x". That is in the account (`bought`, `src/lib/data/bought.ts`; the want keeps `paused = 2`, so "Undo" brings it back) and goes through the same outbox as a tick of the walk.
  Their own open hold on that copy ends with it (`endBoughtHold`; `bought.hold` keeps how it was, so "Undo" puts it back), and the vendor reads that they are not coming for it any more, not why (the same words as after "I can't come").
  The number comes off the sets they build by the same tick as "I have it" (`tickOwned`, `bought.ticked`), and so off a friend's walk; "Undo" takes back only the ticks it made. It also puts them back at the stop they were at (`bought.walk`), unless they have gone on since. Not when the want had a note ("For Tom").
- **From "I bought it" to My cards** is a tap of its own (`addBought`, `bought.card_id`), under the line and beside each purchase, never by itself. The copy says "Added by you" and has no cert number, because anybody can say that they bought a slab. Number and passport come along only once the vendor marked it sold or traded to them, and then into that same card. "Undo" takes the card out again unless it was changed, listed or promised. The number in its vendor's own file goes along as it stood (`facts.figure`, `keptFigures` in `own-values.ts`): "from the vendor's own file, unchecked", for the buyer alone, until any better one is there. What they paid stands beside it in My cards, out of the phone (`PaidHere`), and on no screen that is held out to a table.
  The same copy again is asked about ("Is this a second one?"). A pasted list leaves a bought line off and counts it out loud, with "Look for it again".
  What was paid is in the notebook only, and can be typed again there on a phone that lost it. The vendor's card is not marked sold by it. "Copy the list" writes seven columns with tabs, and by customer what is left and what is known of it (`wantsLeftAt`): not listed here, here and not bought, table not visited yet. It never says that a card was not at the show.
- **"Money I brought"** stands on top from the start, and the show's page then says "$30 to spend", later "1 bought, $26 left". With a card whose amount is not on this phone (cleared, or bought with another one) nobody knows what is left, so it says "2 bought, 2 without an amount, at most $30 left". The pad says "You have $17 left." after "I bought it", or by how much the sum is more, and stops nobody. "59 still to find" is about the want list; "left" is only ever money.
- **"What did you get?"** (`Got.tsx`) is offered after "Sold it" in My cards for a card whose purchase is on this phone, and for no card that was in a case: vendors' sales are asked nothing. The amount stays on the phone like what was paid (`Buy.sold`), and Undo takes it away. After "What did they buy?" on the round of Sell my cards the same is asked once for all that the table took (`Book.stacks`), as soon as one of those cards is noted as bought; the line there never shows the amount, because the next table can read along. It counts as money at the show that is open that day; no page says a gain or a percentage.
- **It does not go back to that table.** At the same show no page that names tables or people for somebody's own cards names the one a card came from (`src/lib/data/came-from.ts`: Sell my cards, Trade up, trades of two and three with their alerts, the list at a table, two binders, trade night). At a later show it may. Undo of a sale on the round brings all of this back with the card: every table that names a card is in one of the lists of `src/lib/data/card-goes.ts`, and a test reads them out of the schema.
- Not offered on a vendor's own cards, nor to who helps at that table. Without signal `/pocket` draws the same (`src/app/pocket/ToldView.tsx`).

## Who here would buy this?

`/shows/<slug>/sell`, for people who carry a box in. They pick from My cards, scan slabs or write a line ("A binder of Sword and Shield
holos") and get one short round: which tables, why, and which cards to have on top. Matching is pure and in `src/lib/sell` (`kinds.ts`
reads a card or a line, `match.ts` chooses the tables, about six at most: line by line, so that a table that asks for a line, was asked, or is the only one for it stays when another line comes (`Keep`); the others are one tap away, `plan.ts` is what the page and the phone share). A card typed in My cards is read like a search (`typed.ts`); when that does
not say what it is, the page asks.

- Vendors say what they buy once, on "What I buy" (`src/lib/data/buying.ts`). It is public and stays from show to show; "Not today, I am
  full" lasts one day. Prices, percentages, budgets, "half off" and "3 for 2" are refused (`saysMoney`): a price is agreed at the table. A table's line, "About you", the note buyers see and the line for kids
  refuse sums and shares too, by a narrower reading (`namesPrice`: "1999 to 2007", "100% authentic" and "Dollar box for kids" are fine). Messages are not read for it.
- A vendor who said what they buy is taken at their word, and so is what they leave out: "vintage only", "no women's", "slabs", "everything but Pokemon" (`clauses.ts`, `limits.ts`). The quick table says after Save what it understood. Others are judged by their case, and the page says that they have not said.
- One statement per table. "They want this" is only for what the vendor's own words name: the card, the player or the kind (`asksFor`), also a kind of card: "alt arts", "vintage holos", "Luka rookies", of a game they buy (`asked.ts`). Otherwise "They will have a look". Below it each card stands under "They asked for" or "They will only have a look".
- "Vintage sports" on a line says no sport. A short list of players from before 1980, or else the cards of that name in the hall, say which it is (`withSport`), and a vendor who asks for the player by name is taken at their word. Otherwise, and for an old card without a sport, the page asks which one, where a table here buys one sport or another. An answer about a card is written on the card when it has no sport or game yet (`sayWhatItIs`).
- Cards for sale or trade that are not on the list are counted above it, and one tap adds them (`notOnSell`). What somebody took off the list is remembered with it (`off`) and is not counted.
- "Fifties and sixties baseball" with "Vintage sports, before 1980" tapped: a card of 1972 is one they will look at. "Sixties only" leaves it out.
- **What somebody carries is private.** Nobody else can read a list. A vendor sees cards only on the seller's own screen, or when the
  seller asks that table first (`askAhead`): then the ticked cards and a name, until taken back. Only what the table asked for is ticked before anybody touches it (`askedFor`), there and on "Show them the cards". Alerts name no cards. Vendors who opt in get
  a count of kinds, by the rule of small groups.
- Sold cards leave My cards, and undo brings them back whole. A card with a history (a case, a trade, a passport) stays with quantity 0.
- An old sale goes with its "Undo" when its purchase is taken back (`dropSoldOf`, card by card), when they clear the money of the day (`forgetSales`: the phone says only that) and with "Clear the whole list". On the server, undo gives back a bought card only while its purchase stands and nothing else in My cards came from it.
- A visit remembers what was on the list (`seen` in the list of `selling.ts`). The table is back on the round for cards that came later, and for these only. "You have shown it to everybody here" needs a real visit with that card at each table that might want it: "Skip", and visits from before this was written down, say something else.
- The round works without signal: `src/components/sell/useSell.ts` keeps it in localStorage for that account and sends taps to
  `/api/sell/<slug>`. It goes at sign-out. The service worker and the saved copy of the show never have it.
- What cases are made of is remembered for ten minutes (`casesAt`), and kept for each case until its cards change (`profileOf`).
- For each card somebody asks about ahead, the vendor reads the line of "Want to buy it?", and "They are here with it" opens it there.

### Want to buy it?

The other side of the table: somebody holds a card out and asks "do you buy?". On My case, while the show is on and on the day
before it (`offersOpen`: vendors buy from each other while they set up), the field of "Do you have it?" answers that too. The vendor types the card or scans the slab and reads one sentence ("5 or more people here look for it, and 1 other table has one"),
their next show, the tables that have it, their own copies and where they lie, and the market references as everywhere else.
No advice, no price field, and nothing about who offered it. Rules: `src/lib/offered`, data: `src/lib/data/offered.ts`, screen: `src/components/offered`.

- Until the doors have opened for the first time it speaks of "people who are coming", and whoever looks for the card hears that it *will be* at the show. Nothing else of a show day opens early.
- **How many people, never who**, and only from three on (`small-groups.ts`), in steps: 3, 5, 10, 15, 20. Nobody, one and two read the same, and a number that goes up by one tells nobody who came. It belongs to the
  card; for the grade in the hand it says only "at least 3 of them" or "fewer than 3", so that no two answers can be subtracted.
- **No price gets in through the name**: a line with one ("Lugia for 40", "obo", "USD 40") is refused as everywhere in the quick table (`lineHasPrice`).
- A card that is offered is not a question of a visitor: nothing is written to the ask log.
- Several printings are asked about, never guessed. A slab somebody reported missing shows that notice first, and has no "I bought it".
- **I bought it** is a line of the quick table with its own key (`b-…`, `src/lib/tables/line.ts`): in the collection, the case and the search at once,
  one card however often it is sent, kept on the phone without signal, undone with one tap unless somebody has a hold on it.
- **One more of the same**: when the case has that very card already, the stack says so and one tap makes it one more copy (`QuickLine.one`, `fold` in `data/twice.ts`). It is asked, because nobody said what condition the new one is in. Not answered, it stays a card of its own.
  A file that then says more than the line has is held against what was bought (`data/bought-too.ts`): "Is that one of the 5?", once for all. After a yes the case has exactly the file's number; what has a hold, a trade or a sale on it stays, and counts.
- A table that only shows the card is said too, after those that sell it: "one other table shows one, not for sale" (`tables.see`).
- A person hears once about a card. From the sixth card of a stack within an hour that meets the same wish, one "More cards that match" stands for the rest (`alertWants`).
- Without signal the tables and references come from the saved copy of the show; how many people look for it needs signal.

### I found a box

`/shows/<slug>/sell/box`, the easy door into "Sell or trade my cards" for somebody with a box from an attic, no account and no word for any of it.
Five or six questions, one on a screen, then three tables in walking order, why each and which part of the box it
is for, a sentence to say there, and a page to turn round to the vendor. The first question is ticked: everything that is in the box. One line on the front page leads here. The way in is the "Sell or trade my cards" line and the top of its page. Somebody with a list there does not see it.
Whoever has their cards written down finds one line at the foot of the first question, and on the page "Sell or trade my cards" before an account (`components/sell/OwnList.tsx`): it leads to the field for a list, for somebody new by way of an account.

- `src/lib/found/box.ts` turns answers into what `src/lib/sell/match.ts` matches, and `words.ts` has every word. `found.test.ts` goes through
  all combinations of answers and refuses words about money and words of the trade. Add an answer there, and it is read too.
- **Nothing is sent, and nothing stored with us.** `foundHall` (`src/lib/data/found.ts`) sends the same public facts to everybody: what tables say they buy and
  how many cards of which kind they show. The phone does the rest, so it goes on without signal once it is open. The answers are
  behind the `#` of the address, which browsers keep to themselves. No count is kept, and no vendor is told. The phone
  keeps the last round until the end of the day (`src/components/found/kept.ts`), to offer it next to starting again.
- **No table can be bought or favoured.** Fits are counted in steps of a quarter, and between equals a number decides that the phone drew with
  the first answer (`lotOf`). The order on the page is the walk from the entrance.
- **Two tables for every kind** that was ticked, where the show has two: one that takes several of them comes first, and there are never more than six stops (`roundFor`). With one table for a
  kind the page says so there; when there was no room for the second, it names it below the round. One kind is three tables as before.
- **A sentence can make a kind smaller**: "Women's basketball", "Lions only", "Football before 2000" (`src/lib/found/narrow.ts`, read on the server). Such a table is asked about a box of that kind
  only where there are not two others, and then with its own words. One for other years than those of the box is asked only when nobody else takes the kind; one whose words name its years
  ("Football before 2000", and the box is from 1980 to 1999) comes before a table for all years. With sports in the box, Pokemon from before 2000 goes to tables for old Pokemon.
- **"Ask them before you go"** opens a message that is written already. The phone keeps it in the memory of the tab (`src/lib/found/note.ts`), past a sign-up, and only Send
  sends it. A table that takes no first messages has no such link (`to` in `foundHall`).
- **No figure of our own.** "If somebody names a sum" (`src/lib/say/sum.ts`) has six sentences and no verdict. `src/lib/search/worth.ts` says what a number on a card's page is
  for, shows the same card in other grades for what it is, and leads to recent sales when nobody has the card that was typed.
- Left out: tables that say "not today", that say they buy other things, that take only hard cases when there are none, and those that are taken
  down, paused or blocked. Before the doors open it says when to come, and sends nobody in.
- A table that has not said what it buys is only there for its cards, and the page says so.
- After "Pokémon" the question about the year has one more answer, "Japanese writing". The round is then the tables that buy Japanese cards, each with its own sentence, and "Ask if they take old ones". After "old" the table for Japanese cards stands below the round in one line (`alsoAsk`), and no question is added for it.
- What it says about cards, to be checked by somebody who knows them when it is changed: English Pokémon and Magic cards have the name of the game on
  the back. Japanese Pokémon cards until 2001 say "Pocket Monsters" there. Their year is at the bottom edge of the front, the last one counts, and the oldest Magic cards may have none. Sports cards have
  it on the back near the bottom, if at all; with a list of seasons, the card is usually from the year after the last one. Yu-Gi-Oh! cards print 1996 whatever
  their age, so nobody is asked. Graded cards are in a closed hard case with the label inside, often with 1 to 10. Cleaning and pressing can harm a card.

## Importing

None of the platforms offers an API for reading a user's collection, so import is by exported file. Which headings each app
writes, where that was seen and how sure it is: `src/lib/importers/FORMATS.md`. A layout is added there first, with its source.

**A market value comes only from a heading that cannot be the vendor's own price**: "Market Price", "Market Value", "FMV", an app's
own column in that app's own file. "Price", "Value", "My value", "Est.", "Comp", "Sticker", "Asking" and Collectr's "Price Override"
are left out, and the screen says so. A market value in a plain spreadsheet is never shown either, and its column is named as not used: only the four apps are credited
as a source. When the headings are Collectr's own (`whose.ts`; the source somebody picks is not enough), the figure carries its name and the day out of
"Market Price (As of …)" (`cards.market_from`). If a file has such a column and no market value, the next import of it clears the value stored from it before.

The browser reads the file (`file.ts`: old alphabets, UTF-16, .xlsx) and blanks costs, own prices and notes that say what was paid
(`withoutPrices`) before anything is sent. The server never reads those columns either.

When something in a file is unclear the preview asks **one** question, with an example from that file, and works without an answer (but for the one below, about a card that would be changed):
which column is the name, are these the cards you already have from another app (`data/import-same.ts`), are these dates card numbers,
who graded these. Everything else is a sentence under the counts. `nasty.testkit.ts` makes the broken files the tests use.

**A new file while the table sells** (`data/import-counts.ts`; the preview and the save both ask `countsIn`). The check page lists the quantities that change, and asks whether the sales
at the table are taken off in this file, only when yes and no give different numbers. Yes: the file counts, and the sales are settled (`cards.copy_filed`). No: they come off the file's number and
**stay open for the next file**. Not sure: the smaller number, and "Count these at the table". A file with exactly the old number is taken as the old one, without a question. `users.sales_said`
is the last answer: a hint, never chosen, and without an answer for this file neither the page nor the server saves. Never fewer than what is promised to somebody. Quantity 0 in a row means none is left, unless more than one row in five says it.

**A cert is one slab.** Two certs are two cards, also when nothing else differs, and the same cert twice is one card. Collectr has no
column for it, so for a graded card it is read out of the note (`certInNote`). A slab that was saved before under another key, or as one
of "2 copies", is found again by `certRows` in `data/import-match.ts`. Rows that are added together are named before saving.

**What contradicts a card is another card** (`src/lib/same-card.ts`). Year, set, number, printing, condition and grade must agree wherever both say one; a typed line that says
exactly the same is that card, and one that differs is new, without a question. Only where nothing contradicts and one side says less is it asked, both side by side: no answer is chosen
beforehand, there is no Save until there is one (the save route refuses too), and the button names what it does ("Save 1 card, fill in 1 card"). A row of a file with an id of its own still corrects its card.

**Notes from a file are the owner's** (`file_notes`, `data/file-notes.ts`) until they say that buyers can read them: for the whole file at
the import, or card by card. The table is apart from `cards` because that row is read for visitors. Notes that were public before stay
public, and My cards asks about them once.

**What a file leaves out is only noted down** (`file_lists`, `data/file-lists.ts`): cards from the last big file of the same kind that are not in this one, and
cards with something in the file that could not be read ("Your file: Qty “lot”. Saved as 1."). My cards shows both under Show only some, "After an import". The import
marks, deletes and ticks nothing, and a file that covers only a part leaves the list as it was. "Sold or gone" (`data/gone.ts`) is the owner's own choice there. It asks
first when cards lie in a case, leaves out those on hold or in an agreed trade and names them, and "Put all back" restores each with its number of copies
(`cards.gone_qty`). "Looks right" settles every ticked card over all pages, with Undo (`lookAgain`), and a quantity is typed right there. Visitors never read "Sold" on such a card: it is in no list of the show.

**The owner's own search reads their own notes too** (`cardsByNote`): in My cards after the cards with the word on them, and in their case and at the table with "in your note".
Visitors and helpers find nothing by a private note.

**A pasted list** needs no headings: `plain-list.ts` turns "2x greninja ex 214/167 nm" lines into a CSV on the device. A line that is no
card is shown word for word, and a price in a line is not sent.

**A sheet of their own** (`src/lib/importers/own-list.ts`, `src/lib/tables/year.ts`, only on the import page, never for a want list): "75 Yount RC", "Yaz 67" and "Dryden 72-73"
have their year read from the front or the end of the name. Where it could be a number as well ("99 Wayne Gretzky", "Topps 75", any number in a list with no old sports cards) the
page asks and leaves it until somebody says. "67 Topps G" is GD. No brand is made up: one question covers all lines without one. "4 monster boxes $1 each card" goes with the boxes
people dig through, without the price. With boxes on their page already it asks "Are these the same boxes?": yes keeps the one that is there, with the name and words they choose, and the line is kept with the box (`lines`, never shown), so it is asked once. Each line has "Change" for name, year, brand and condition. Answers hang on the words of the line, so they hold after "Back". Lines with neither
year nor brand are named before saving and after. Older cards of that kind are offered once in My case (`read_again_year`).
The quick table reads such a line with the same function, and asks nothing: "83 Boggs" is 1983 beside other old cards, "99 Wayne Gretzky" stays as typed. "4 of them", "x 4" and "four of these" are copies, "about 20 Topps 1988" is a lot,
and "in hard case, 7" is a grade: the page asks whose, and without an answer it is a note. What stands behind a comma never takes the place of the brand. The questions stand one after the other,
"1973?" is that year with the note "not sure of the year". "luffy op05-119" is Luffy with that number, on the quick table too (`codeNumber` in `src/lib/tables/line.ts`), and "1990 leaf" was made by Leaf.
and the ones that are answered are one line each with "Change". Saving is possible at any time.

**A list from somebody who has no table** (`/cards/import?sell=<slug>`): several lines pasted under "What you have" on the sell page stay on the phone (`components/sell/SellLine.tsx`) and one tap opens this
same page, which reads them at once. After saving, "Sell them at <show>" puts these cards on their list there, a box as a line. Whoever comes without `sell` and has a table nowhere gets the
same button for the shows that are on, or the next one, beside "I have a table". With only written lines on the list, the sell page says how many saved cards are not on it and adds them with one tap.

**"What are these cards?"** (`data/sports.ts`, `components/SportAsk.tsx`): a sheet names no sport, and then "Baseball" does not show the table. The site takes the sport from cards with the same name, the vendor's
own first and then those in cases, only when all of them agree, never from the brand (OPC made hockey and baseball). It shows the numbers and asks once for the whole list; what nobody knows
stays open. A list of a card game and a file are not asked. A sport somebody gave a card is not changed by a later import. My case has one line for cards from before, which leads to `/my-shows/<slug>/sport`.

**The same sheet next week** (`list_lines`, `data/list-lines.ts`): the words of each line, without how many, are kept with the card that came of it. A line that is here already is not added and not asked
about, whatever was answered or put right since, but it goes into the case of this show. Another number of copies is asked about. One that was sold comes back only with "I have one again".
A card from before lines were read as they are now ("75 Yount") is found by its old name, read again and compared (`before` in `list-lines.ts`), and put right where it stands. "Monster Boxes Card" goes when its line is a box.
Whoever has such cards twice already is asked once in My case, "You have 19 cards twice. Keep one of each?" (`data/twice.ts`, `card_twins`, found once per database), with Undo. The row that a hold, a sale, a message or a walk
hangs on stays (`hangsOn`: any table that points at a card counts, unless it is named there as harmless); when both have something, both stay.

**The check page** shows 25 lines of a file (a pasted list all of them, up to 500), and one tap the rest: 500 at a time (`ROWS_STEP`), which the same address reads again with `from`.

**From the page of a show the save button does both**: "Save 9 cards and put them in my case", with "Only save" beside it. Of a list that is every line,
of a file only what is new, and never what is marked personal collection. A typed list that was only saved is remembered for that table (`case_waiting`,
`data/waiting.ts`): "Needs you now" says "9 cards you typed are not in your case yet" until they are put in or "They stay out" is tapped. Nothing else in My cards counts.

Photos load by themselves only from the apps people import from and the sources of market values (`PHOTO_DOMAINS` in
`src/lib/photo-hosts.ts`), so an imported file cannot make every visitor's phone call on somebody's server. A photo from anywhere
else is a link on the card's page. A new importer or price source with photos needs its domain added there.

## Floor maps and signs

The organizer lays out the hall at `/shows/<slug>/edit/map`; it is public at
`/shows/<slug>/map` (booths by row, A1 or 101, or tables numbered straight through, 1 to 35 in 4 rows), marks the booths with matching cards during a search, and
is left out everywhere for a show without one. "How to walk there"
(`/shows/<slug>/way?to=A05&from=C12`, no account) shows the way as a line on the map, and says it in words below, with about how many steps each stretch is. Both ends
may be a place on the map (`?to=restrooms`), and the map page links them. Vendors print a booth sign at
`/my-shows/<slug>/sign`, organizers an entrance poster at `/shows/<slug>/sign`.
The QR codes use the address the page was opened at (the `Host` header). Set
`SHOWSWAP_ORIGIN`, e.g. `https://showswap.example`, behind a proxy that
rewrites it.

On `/shows/<slug>/map` a dashed outline is a table nobody is at right now, and the yellow box with a thick edge is the next stop of the reader's own walk, on the day only. While their number is next or called somewhere (`turnAhead`), that booth is the yellow one and is named first; the next stop is the dark box with a yellow edge. No other stop or hold is marked: that is My walk. The key names a sign only while it is on the map.

## Limits on signing in, and the content policy

`src/lib/data/sign-in-limit.ts` counts wrong passwords for ten minutes: per email, and on Cloudflare per email and address too.
The visitor's address is read only there, from `CF-Connecting-IP`; anywhere else that header could be made up, so only the count
per email applies. A browser that has signed in to an account before keeps its own count, so a stranger typing wrong passwords
cannot keep the owner out of it. Emails and addresses are stored only as keyed hashes, and old rows are removed.

Nobody approves a new show or vendor. What stands in the way of misuse instead:

- Whoever lists a show named like somebody else's within a week of it (`sameShowName` in `src/lib/look-alike.ts`), or like one with tables on another date and with more words, is asked once: "Is it one of these?" (only one with tables, or else the one listed first, `isKnown`; never an empty later copy). "No, list mine" always
  works. Two different cities ask nothing, nor does one's own next date. One letter wrong ("Moter City") counts as the same name in the same town, or within a week when a town is missing (`oneName` in `src/lib/data/shows.ts`); in another town only the same name letter for letter does. Renaming a show, or changing its dates or city, asks the same. The one that came after then says "Another organizer has a show by this name … This is not that one" (`sameNamed`); the first one, by tables of others and then by age, says nothing, and no line repeats a title.
  Refused is only the name of another organizer's show that has tables with "cancelled", "moved", "on fire", "stay home" or the like (`saysOver`), and any title that says a show is off or scares people away ("police at the door"; `saysOff`: calling off is a button) or accuses in a statement ("is a rip-off", `blamesIn`).
- A table may not join under a name that stands at the show already, nor take it by renaming (`own-line.ts`, `sameVendorName`): it adds what tells the two apart, such as the town. Spaces and words like "Cards" or "Shop"
  do not count, if two words of the name are left (`sameShopName`); what the show or its town is called is nobody's. An old copy without a number and cards is left out of the public lists until it has one (`listedCases`); its owner reads why. Names
  that are only similar are allowed, both tables carry a line about the other, and one tap ("That table uses my name") tells the organizer.
- A vendor's name may not hold another table's name with an accusing word, or another table's number as a place (`pointsAt`). No word is refused by itself, and "A1 Cards" is a shop. A name from before is asked about, never changed.
- Nobody else may be called "ShowSwap", or have the whole name of a listed show with "organizer", "staff" and the like (`posesAs` in `src/lib/data/old-names.ts`), unless they run every current show of that name, so listing a copy opens nothing; who had it before the copy keeps it. At a show only its own organizer has such a name. What people call a place in the hall ("Help Desk", "Ticket Office", "Table Rent Collector", also with the show's name or town behind it: "Help Desk Motor City"; `isHallPlace`) is for organizers only, and a search for such a place shows the hall's own, whatever a table is called.
  Such a word with a name of their own is fine ("Security Cards"): beside a message and a hold request
  of a person who does not run the show it then says "This is a visitor, not the organizer of …" (`notWho`). A message or note about a booth, table or entry fee says it whoever wrote it (`aboutFees`), and "organizer here", "pay booth fees", "table rent is due" or "tickets and booth questions" in a table's own words is refused (`claimsShow`).
- Names, a table's line and the title, venue, city and text of a show may not accuse another table, another show or everybody ("Row A are all crooks", `blamesAll`, `blamesOne`). One word alone never counts. `old-names.test.ts` has a long list of honest names: add to it before you change a rule. Swear words (`swears`, a short list of whole words) and "Kit is an idiot", "the guy at the corner cheats" (`blamesSome`) are refused in a name, a line and a profile; `troll8.test.ts` has the honest ones. So are "the guy by the stage sells fakes" and, but for the organizer, news about the show ("show closes at noon", "everybody out"; `saysThisOff`): "This line is about your own table." A table without cards sells no tickets, gives no refunds and takes no cash box (`sellsShow`). Anything cleverer is left to "Report" and the organizer; `troll9.test.ts` has the honest ones.
- What was written before these rules is not changed in the database. `openCases` and `nameAt` give visitors "Booth Z99" for the name of such a table (anything new that prints a vendor's name to visitors has to use one of them), and `listShows` leaves out a show without a table that would be
  refused today. Its page still opens. The owner reads why, on My case or on the show's page, and once in Alerts, like the organizer (`sweepOldNames`). A table's line, profile or line for kids that would be refused today is left out in the same way, each by itself (`linesOff`), and so is a card's note with a price. A name that is only a copy, or has another table's number in it, stays, and the one who came second is asked.
- Whoever was first with a show's name hears once when another show with that name is listed for the same days, never with its title (`tellTwins`).
- A name the organizer took off is closed at that show with its words turned round and with one letter changed too (`likeIt` in `stops.ts`, from six letters on).
- A show stands under "Just listed, no tables yet" until two tables besides the organizer's have joined. Its link, search by name and invitations work at once.
- A table's public words may not name another vendor of the show or another table's number (`own-line.ts`). What is only possibly about a vendor goes through.
- Five shows a day; five waiting holds per person at one table and fifteen at one show (`reservations.ts`); five messages in a row without an answer (`messages.ts`), after which a hold goes without its note.
- "Who can write to me first?" on Account and folded on My case (`src/lib/data/strangers.ts`, `users.first_from`): anybody, or only people they deal with. After a block one button does it until midnight. New people then send no free words: no message, no note on a hold or a trade, and a coming time that is only a time (`onlyTime`). Holds, trades and the fixed question about a raw card still arrive. The card names the hold or the booth instead of the button, and never why.

`next.config.ts` sends a Content-Security-Policy with every page, built in `src/lib/photo-hosts.ts`. Scripts, styles, fonts and
requests come from the site only. Inline scripts are allowed: Next needs them, and the stricter way (a nonce from `proxy.ts`) runs
on Node middleware, which the Cloudflare adapter calls experimental.

## Market values

Pages read stored quotes in bulk (`marketValues` in `src/lib/data/market.ts`,
one read per page) and never fetch while rendering. Sources are checked in
the background after the response (`refreshPricesLater` in
`src/app/_lib/prices.ts`, built on `after()`): after an import, after cards
go into a case, after a card is added or edited, and when a show, a vendor's
case or a card page is viewed. Vendors also have a "Refresh market values"
button on My cards and on their case, and "14 cards have no value" below it opens them, each with a link to the field that is empty (`valueGap`), or that
there is nothing to add. "No price found" is said only when every source that can be asked has answered (`looked`); otherwise it says that a price site has not answered, on the card's page with "Try again" (`tryPriceAgain`; a site that failed is asked about a card once a minute at most). A card of one's own without a stored quote takes the newest one of the same card in the same
condition from anybody's copy, never a value out of somebody's file (`own-values.ts`). A card without a category gets it from a set that only Pokemon has (`src/lib/sets/kind.ts`). The `cards.price_cents` column is left
in the schema for old databases; the application never reads or writes it.

- **A figure does not change under somebody who looks at it.** A view is what makes us ask the sources, so what it brings in is shown from the
  next night on (`shown_from` and `was` on `card_prices`, 09:00 UTC). A card without any figure gets its first at once, and so do an import, an
  edited card and the vendor's own button. A list, its filters and the card's page therefore say the same.
- **What a figure is not** stands beside it: "Not for this condition (HP)" on a played raw card (`notFor` in `src/lib/pricing/types.ts`), and "Value
  in the vendor's own file" with "Not checked. The number may be old" (`MAY_BE_OLD`) for one from an import; "Collectr market price, Dec 20, 2026" with "not checked by ShowSwap" when the file is Collectr's own. No figure is worked out for a condition.
- **A sum** says where it is from as soon as part of it is only in somebody's own file: "$88 from TCGplayer, $230 from the owner's own file" (`addUp` in `src/lib/pricing/types.ts`, `sumSays` in `TradeSide.tsx`), or asked on eBay. It is then a "Value", never a "Market value".
- **Asking is not sold.** eBay's Browse interface knows only what is for sale, so its figure says "Asking on eBay" wherever it stands, and "6 for sale now, the
  middle one asks this" where it is explained (`kindOn`, `fromWhere`, `askedBasis`). A figure from Alt is a last sale and says "Sold on". No sum mixes the two without saying which part is which.
- **What it sold for** is one tap from the figure at the top of a card's page: eBay's sold results for that card, with company and grade for a slab (`soldWords`). A link, no figure of ours.
- **Two figures more than double apart** both stand on the card's page, next to what they were told, and in the copy on the phone (`farApart`; `apart` in the values). The word for the condition of a raw card says who gave it.
- **The cert number** has a way to the grader's own check (`certCheck` in `src/lib/card-words.ts`) and never a tick. "What do these words mean?" explains only the words on that card.
