// "What you buy", for a vendor: said once, kept from show to show. On the page "To buy" of their case.
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { answerAheadAction, buyingFullAction, buyingIdeaAction, saveBuyingAction } from "@/app/my-shows/[slug]/buy/buying";
import { cardGradeLine, cardSetName, formatPrice, plural } from "@/components/format";
import { CardFace } from "@/components/CardFace";
import { Badge, Checkbox, Input, Panel, Radio, SubmitButton } from "@/components/ui";
import Link from "@/components/Link";
import { ownWords, sumUp } from "@/lib/offered/words";
import { askedAhead, buyingIdeas, myBuying, offeredLines, peopleSelling } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { PRICE_SOURCE_LABEL } from "@/lib/pricing/types";
import { KINDS, MAX_LINE, WHEN_WORDS, buyingWords, isBuying, kindLabel } from "@/lib/sell/kinds";
import type { Show } from "@/lib/types";

/** Cards of people who asked ahead that get a line about who looks for them. */
const MOST_LINES = 24;

export function BuyingEditor({ userId, show }: { userId: number; show: Show }) {
  const { says, full, counts } = myBuying(userId, show), said = isBuying(says), phase = showPhase(show);
  const ideas = buyingIdeas(userId, show.id, says), people = peopleSelling(userId, show);
  const form = (
    <ActionForm action={saveBuyingAction.bind(null, show.id)} className="space-y-5">
      <fieldset>
        <legend className="font-bold">Tap what you buy</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {KINDS.map(([key, label]) => (
            <label key={key} className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border-2 border-line-strong bg-surface px-3 py-1.5 leading-tight font-semibold hover:border-ink has-checked:border-ink has-checked:bg-ink has-checked:text-bg has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
              <input type="checkbox" name="kind" value={key} defaultChecked={says.kinds.includes(key)} className="sr-only" />{label}
            </label>
          ))}
        </div>
      </fieldset>
      <Input label="Sets, players or characters you ask for by name" optional name="names" defaultValue={says.names.join(", ")} placeholder="Evolving Skies, Lions, Umbreon" hint="Up to six, with commas between them." maxLength={260} autoComplete="off" />
      <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
        <fieldset><legend className="font-bold">Raw or slabs</legend>
          <Radio name="form" value="any" defaultChecked={says.form === "any"} label="Both" /><Radio name="form" value="raw" defaultChecked={says.form === "raw"} label="Raw only" /><Radio name="form" value="slab" defaultChecked={says.form === "slab"} label="Slabs only" />
        </fieldset>
        <fieldset><legend className="font-bold">When</legend>
          <Radio name="when" value="any" defaultChecked={says.when === "any"} label="Any time" /><Radio name="when" value="quiet" defaultChecked={says.when === "quiet"} label="When it is quiet" /><Radio name="when" value="closing" defaultChecked={says.when === "closing"} label="In the last hour" />
        </fieldset>
      </div>
      <fieldset><legend className="font-bold">Also</legend>
        <Checkbox name="bulk" defaultChecked={says.bulk} label="Bulk too" hint="Commons and cards worth next to nothing. Without this, nobody is sent to you with them." />
        <Checkbox name="sealed" defaultChecked={says.sealed} label="Sealed too" />
      </fieldset>
      <Input label="In your own words" optional name="line" defaultValue={says.line} maxLength={MAX_LINE} placeholder="WOTC holos, any condition. Played is fine." hint="Leave out prices, percentages and budgets. You agree a price at the table, and ShowSwap does not record offers." autoComplete="off" />
      <Checkbox name="counts" defaultChecked={counts} label="Tell me what kinds of cards people came to sell" hint="Only a number, from three people up. Never who, and never which cards." />
      <SubmitButton pendingLabel="Saving…">{said ? "Save" : "Say what I buy"}</SubmitButton>
    </ActionForm>
  );
  return (
    <Panel as="section" title="What you buy" className="mb-8">
      <div id="buying" className="scroll-mt-20 space-y-4">
        {said ? (
          <>
            {says.line && <p className="text-lg leading-snug wrap-anywhere">“{says.line}”</p>}
            <p className="wrap-anywhere">{buyingWords(says)}.{says.when !== "any" && ` ${WHEN_WORDS[says.when]}.`}</p>
            {full && <p className="rounded-lg bg-reserved-bg px-4 py-2.5 font-bold text-reserved-fg">Not today: you are full. Nobody is sent to you with cards until tomorrow.</p>}
          </>
        ) : (
          <p>Say it once instead of forty times a day. People who brought cards to sell are sent to the tables that buy them, and it stays for your next show.</p>
        )}
        {phase === "live" && said && <ActionForm action={buyingFullAction.bind(null, show.id, !full)}><SubmitButton variant="secondary" size="sm" className="min-h-11!">{full ? "I am buying again" : "Not today, I am full"}</SubmitButton></ActionForm>}
        {ideas.length > 0 && (
          <div>
            <h3 className="font-bold">{said ? "Buying more?" : "From your own case and lists"}</h3>
            <ul className="mt-1 divide-y divide-line">
              {ideas.slice(0, said ? 2 : 4).map((i) => (
                <li key={i.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                  <span className="min-w-0 flex-1 basis-48 leading-snug wrap-anywhere">{i.text}</span>
                  <ActionForm action={buyingIdeaAction.bind(null, show.id, i.key)}><SubmitButton variant="secondary" size="sm" className="min-h-11!">I buy these<span className="sr-only">: {i.text}</span></SubmitButton></ActionForm>
                </li>
              ))}
            </ul>
          </div>
        )}
        {people.length > 0 && <p className="leading-snug"><b>People came to sell:</b> {people.slice(0, 5).map((p) => `${kindLabel(p.kind)}, ${p.people} people`).join("; ")}.</p>}
        {counts && people.length === 0 && phase !== "past" && <p className="text-sm text-muted">Not enough people have said yet what they came to sell.</p>}
        <details open={!said && ideas.length === 0}>
          <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-2 underline-offset-4">{said ? "Change it" : "Say it yourself"}</summary>
          <div className="mt-3">{form}</div>
        </details>
      </div>
    </Panel>
  );
}

/** People who asked if they should bring cards over. */
export function AskedAhead({ userId, show }: { userId: number; show: Show }) {
  const asked = askedAhead(userId, show);
  if (!asked.length) return null;
  // What My case says when such a card is held out ("Want to buy it?"), before they come over.
  const faces = asked.flatMap((a) => a.cards.filter((c) => c.face)).slice(0, MOST_LINES), said = offeredLines(userId, show, faces.map((c) => c.face!)), live = showPhase(show) === "live";
  const says = new Map(faces.map((c, i) => [c, [sumUp(said[i]), ownWords(said[i].own)].filter(Boolean).join(" ")]));
  return (
    <Panel as="section" title={`${plural(asked.length, "person asks", "people ask")} if you want to see their cards`} className="mb-8">
      <ul id="asked" className="scroll-mt-20 space-y-6">
        {asked.map((a) => (
          <li key={a.id} className="space-y-3">
            <p className="flex flex-wrap items-center gap-2"><b className="text-lg wrap-anywhere">{a.name}</b>{a.status === "yes" && <Badge tone="sale" className="whitespace-normal!">You said: bring it over</Badge>}</p>
            <ul className="space-y-2">
              {a.cards.map((c) => (
                <li key={c.key} className="flex gap-3">
                  {c.face && <div className="w-12 shrink-0"><CardFace card={c.face} compact /></div>}
                  <p className="min-w-0 leading-snug wrap-anywhere"><b>{c.name}</b>{c.face && ` ${cardGradeLine(c.face)}`}{c.face && <span className="block text-sm text-muted">{cardSetName(c.face)}</span>}{c.value && <span className="block text-sm">{formatPrice(c.value.cents)} market value, {PRICE_SOURCE_LABEL[c.value.source]}</span>}
                    {says.has(c) && <span className="mt-1 block">{says.get(c)}</span>}
                    {live && <Link href={`/my-shows/${show.slug}?offer=${encodeURIComponent([c.name, c.face?.set_name, c.face && cardGradeLine(c.face)].filter(Boolean).join(" "))}#case-find`} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">They are here with it<span className="sr-only">: {c.name}</span></Link>}
                  </p>
                </li>
              ))}
            </ul>
            {a.status === "asked" && (
              <div className="flex flex-wrap gap-2">
                <ActionForm action={answerAheadAction.bind(null, show.id, a.id, true)}><SubmitButton>Bring it over</SubmitButton></ActionForm>
                <ActionForm action={answerAheadAction.bind(null, show.id, a.id, false)}><SubmitButton variant="secondary">Not today</SubmitButton></ActionForm>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted">Only your table sees this. Keep it to yourself: it says what somebody has in their bag.</p>
    </Panel>
  );
}
