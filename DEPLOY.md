# Deploying the demo to Cloudflare

From Git Bash, with the Cloudflare account you already use. Run everything in the project folder.

How it works: the whole Next.js server and its SQLite database run inside one
Cloudflare Durable Object. Data survives restarts and new deploys.

## Before the first deploy

**Plan.** Use Workers Paid ($5 a month). The Free plan allows 10 ms of CPU per
request, and one sign-in needs more than that. You can try Free first; if pages
or sign-in fail with "Error 1102", upgrade in the dashboard and deploy again.

**Windows.** The build tool (OpenNext) runs on Windows, but its authors do not
guarantee it and it prints a warning saying so. This project has only been
built on Linux so far. Try Git Bash first. If the build fails there, use one of
the two routes in [If the build fails on Windows](#if-the-build-fails-on-windows).

**Name.** The site is deployed as a Worker called `show-swap`. If your account
already has a Worker with that name, change both places it appears in
`wrangler.jsonc` first, or this deploy replaces it.

## First deploy

Get the code (skip if you have it):

```bash
git clone https://github.com/renatom11/show-swap.git
cd show-swap
git checkout claude/eager-hamilton-4thbk7
```

Check Node. It must be 22.19 or newer:

```bash
node --version
```

Install:

```bash
npm ci
```

Check that you are logged in to the right account (`npx wrangler login` if not):

```bash
npx wrangler whoami
```

Build and deploy. The last lines print the link to share, such as
`https://show-swap.<your-subdomain>.workers.dev`:

```bash
npm run cf:deploy
```

Set the password for the demo accounts. It asks for the value; use at least 8
characters, and not `showswap`, which is in the public README and is refused:

```bash
npx wrangler secret put DEMO_PASSWORD
```

If Git Bash does not show a prompt, use this instead:

```bash
read -rsp "Demo password: " P && printf '%s' "$P" | npx wrangler secret put DEMO_PASSWORD; unset P
```

The password applies by itself within a minute or so. Then sign in as
`vintage@showswap.test` (vendor), `fan@showswap.test` (attendee) or
`organizer@showswap.test` (organizer). Until it is
set, visitors can browse and create their own accounts, but nobody can sign in
to the demo accounts. Running the command again changes the password and signs
everyone out of the demo accounts.

## Become the owner

People can report messages, cases, photos and shows. Somebody has to look at
that: you, at `/desk`. Make a long key and keep it in your password manager:

```bash
openssl rand -hex 16
```

Then set who the owner is. It asks for the value; type your email, `=` and the
key, for example `you@example.com=3f1c...`. Several owners are separated by
commas:

```bash
npx wrangler secret put SHOWSWAP_OWNERS
```

Sign up on the site with that email (not a demo account), open `/desk/key` and
type the key once. After that `/desk` is linked from your account page, and you
get an alert when something is reported.

Nobody checks that a sign-up email is real, so the email alone gives nothing: if
somebody registers yours first, they still lack the key. Set the secret again
with another email of yours. Running the command again with a new key also puts
out everybody who used the old one.

## Help somebody back in

The site sends no email, so somebody who forgot their password, has no spare key
and no device that is still signed in can only ask you.

Say how to reach you. "Can't get in?" shows it to everybody, so give only what
may be public: a name with a phone number, an address or a page. Without it the
page says that you have not said how to reach you. Put it beside the other
settings under `vars` in `wrangler.jsonc` and deploy:

```jsonc
"SHOWSWAP_CONTACT": "Your name, 555 0100"
```

1. Be sure that it is them. See them at their table, or ask something only they
   know: what is in their case, whom they wrote to last. An email or a message
   that says "it's me" proves nothing, and whoever gets the link gets the account.
2. Open `/desk`, tap "Let somebody back in" and type the email of their account.
   You see the name, since when they are here and their latest tables.
3. Type your own password and tap "Make the link". Let them scan the code on your
   screen, or send them the link. It works once, for one hour, and is not shown
   again. A new one ends the one before.

They choose a new password; you never see it. They get an alert when the link is
made and when it is used, and both are in "What was done here" on the desk. A
paused account stays paused.

Locked out yourself? Your spare key or another phone of yours gets you into your
account, and there the desk asks for the owner's key once more. No link can be
made for an owner's account. With nothing left, sign up with another email and
set `SHOWSWAP_OWNERS` to that one (see "Become the owner"); once your old email
is not in it any more you can make a link for your old account from there.

## Deploy new commits

```bash
git pull
npm ci
npm run cf:deploy
```

The database is kept, and new columns are added to it by themselves.

## From the demo to a real site

Change `SHOWSWAP_DEMO` **and** `SHOWSWAP_DATABASE` in `wrangler.jsonc`. With the flag alone the made-up shows
and accounts stay, without the notice that says so. The steps are in the README under "Your first real show".

## The size of the Worker

Cloudflare's free plan takes a Worker of at most 3 MB after compression (3,072
KiB); Workers Paid takes 10 MB. `npm run cf:build` ends by
saying how much is left, and fails above 3,040 KiB with the five heaviest parts,
so nothing is uploaded then. To only measure, after a build:

```bash
npm run cf:size
```

What keeps it small:

- `"minify": true` and `"keep_names": false` in `wrangler.jsonc`. The second
  saves 90 KB; the price is that functions in an error's stack trace have short
  names. Set it to `true` for a while if you have to read one.
- The data layer, the prices, the readers of import files and the big tables are
  in it once. Next would put
  a copy into the bundle of the pages and one into that of the route handlers,
  next to the one `cf-worker.ts` uses. `src/lib/once` and the aliases in
  `next.config.ts` do this; `src/lib/once/shared.test.ts` guards it.
- `turbopackChunking` in `next.config.ts` keeps Next from repeating small
  modules in many files.
- What is only ever drawn on a phone has an empty stand-in for the Worker, by an
  alias in `next.config.ts` (the saved copy: `src/app/pocket/none.tsx`). Such a
  file must be imported from a client component. From a server component the
  phone gets the stand-in too, and only a try in the browser shows it.
- `scripts/slim-worker.mjs`, a step of `npm run cf:build`, takes out of
  the finished bundle what is in it twice or never runs (Next's test proxy and
  Preview Mode, the second copy of the loader and of shared files, the list of
  client files per page) and shortens the names of the server's files. It
  changes no library. After an upgrade of Next.js or OpenNext it may warn
  that a step "is left out": the site works all the same, but the Worker is
  bigger, so look at that step before the next upgrade. An error in the logs that
  names `server/chunks/x7.js` is looked up in `.open-next/chunk-names.json`.

## Phones that ring

Nothing to set up. The key pair that signs the messages is made by the site the
first time somebody taps "Ring my phone", and stays in the database. It costs
nothing extra: a message is one outgoing request, and the alarm that wakes the
server is one request and one written row each time.

Check it on your own phone in one or two minutes:

1. Android: open the site in Chrome. iPhone (iOS 16.4 or newer): open it in
   Safari, tap Share (it may be behind "..."), "Add to Home Screen", and open it
   from there.
2. Sign in, tap the bell at the top, tap "Ring my phone" and allow it.
3. Tap "Try it" and lock the phone. It rings after about ten seconds.

On the demo you can also see the real thing alone: sign in as
`fan@showswap.test`, take a number at Vintage Vault, booth A12, tap "Ring my
phone" and lock the phone. It rings when you are next and again about two
minutes after you took the number.

If nothing comes: sound on, no "Do not disturb", notifications allowed for the
browser itself in the phone's settings. `npx wrangler tail` shows "ring:
refused by ..." when a push service does not accept the site. `wrangler.jsonc`
with `SHOWSWAP_OFFLINE` set to `off` turns it all off, together with the saved
copies.

## See the logs

```bash
npx wrangler tail
```

Stop it with Ctrl+C. Past logs are in the dashboard under the Worker's
Observability tab.

## New features and the demo data

A deploy keeps the database. At its next start the demo gets the example content
of features that are new since, and nothing visitors made is changed. The log
says `Demo data added: ...`, once. To start over completely instead:

## Reset the demo data

In `wrangler.jsonc`, change `"SHOWSWAP_DATABASE": "demo-1"` to `"demo-2"` (any
name not used before), then:

```bash
npm run cf:deploy
```

The site starts again with fresh demo data. **This drops every account, card
and message visitors added.** Changing the name back brings the old data back.
Commit the change, or the next clean checkout goes back to the old name.

The free plan allows 100,000 written rows a day, and a fresh demo writes about
44,000. Reset it once a day at most, or the site stops until the next day.

It also allows 5 million rows read a day. What takes many rows to work out is
stored in the database and used until something it was made from changes
(`src/lib/db/kept.ts`), so a page of the big demo reads 50 to
5,000 rows when the server has slept. A visitor who opens home, the show, a case,
a search and a card costs 7,000 to 9,000 with everything their browser asks for
besides (17,000 when signed in), which leaves room for some 500 of those a day.

A whole show day was simulated on the local Worker with the demo data: 12 vendors
(4 of them with a helper) and 100 visitors, 7 hours. Next to pages, walks, holds and
sales it has 240 cards bought at the tables ("Want to buy it?", 20 for each vendor), 78 numbers taken at six busy
tables and 36 phones that may ring.

| | In the day | Free plan | To spare |
|---|---|---|---|
| Rows read | 4.29 million | 5 million | 14% |
| Rows written | 52,000 | 100,000 | 48% |
| Requests | 37,400 | 100,000 | 63% |

So that is about what the free plan carries, and rows read run out first. The same day without purchases, numbers and
ringing took 3.19 million, where it was 4.53 million before. How often people tap, look and buy is assumed; the rows are counted. The server stays awake all
day in it: at a quiet show it sleeps between visitors, and each visitor then costs more.

| What | Rows read each |
|---|---|
| My case opened | about 900 |
| A card held out to a vendor, looked up | about 1,080, in two questions |
| "I bought it" | about 410, and 87 written |
| A step of the walk | about 300 to 360 |
| "Take a number" | 28; "I'm free" 38; asking whether it is their turn 9 |
| A phone that rings | about 9 |

The first look at a name whose set nobody has asked about since the server woke up costs 3,000 to 6,000, once.

A page in a pocket or in another tab asks for nothing. A bigger show, or a day
on which many keep the walk open, needs the paid plan.

The first visit after a deploy reads about 80,000, because new code does not use
the answers of the code before it.
For that reason always deploy with `npm run cf:deploy`: `wrangler deploy` alone,
after a change in the code, would use answers of the code before it.

## Try it on your own computer first

This runs the real Cloudflare runtime locally at http://localhost:8787:

```bash
npm run cf:dev
```

To have a demo password there, put `DEMO_PASSWORD=...` in a file called
`.dev.vars` (ignored by git). For everyday work keep using `npm run dev`. After
any `cf:` command, run `npm run build` again before `npm start`.

## If the build fails on Windows

First stop any running `npm run dev`. If the error mentions `EPERM` or
`symlink`, turn on Developer Mode in Windows settings and try again. Otherwise:

**Let Cloudflare build it.** In the dashboard, Workers & Pages, create a Worker
from the GitHub repository `renatom11/show-swap`:

- Name: `show-swap`
- Production branch: `claude/eager-hamilton-4thbk7`
- Build command: `npm run cf:build`
- Deploy command: `npx opennextjs-cloudflare deploy`
- Builds for other branches: off

After that every push to the branch deploys. Set `DEMO_PASSWORD` with the
command above.

**Or use WSL.** Install it from PowerShell with `wsl --install`, open Ubuntu,
install Node 22.19 or newer there, clone the repository again inside Ubuntu and
follow the steps above, including `npx wrangler login`.

## Sharing it

Send the link and the demo password together. The home page then offers "A show
day in two minutes": three short stories through the real pages, for a collector,
a vendor and an organizer. Each asks for that password. Without `DEMO_PASSWORD`
the stories are not offered.

The link is public. Anyone who has it can create an account, and anyone you
give the demo password can act as every demo account, the organizer included. To let in only people you
choose, turn on Cloudflare Access for the Worker (Worker, Access). Shows are then
not saved for use without signal, because the saved page is fetched without
cookies and Access refuses that. Search
engines are asked to stay away while `SHOWSWAP_DEMO` is `"1"` in
`wrangler.jsonc`.

eBay values need `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET`, each set with
`npx wrangler secret put <NAME>`. Without them eBay is not checked.
