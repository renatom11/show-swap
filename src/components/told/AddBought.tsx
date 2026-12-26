"use client";
// One tap from "I bought it" to My cards. Never by itself: not everything that is bought is kept, and some of it is for somebody else.
import { useState } from "react";
import { addBought } from "@/components/walk/add-bought";
import { SMALL_LINK } from "@/components/told/ToldRow";
import { inMyCards, isSold, type Buy } from "@/lib/told/told";
import { changeTold, useTold } from "./kept";

/** `known`: what the account said when the page was read: where it is in My cards, or null. Left out where nobody asked it. */
export function AddBought({ who, slug, it, known }: { who: number; slug: string; it: Omit<Buy, "key">; known?: number | null }) {
  const [card, setCard] = useState(0), [state, setState] = useState<"" | "busy" | string>("");
  // Sold, all of it: then it is in My cards no longer, and is not to be put there. The account knows of copies that are left.
  const sold = isSold(useTold(who, slug), it.b), at = card || (known === undefined ? !sold && it.card : known);
  if (!who) return null;
  if (at) return <a href={`/cards/${at}`} className={SMALL_LINK} data-in-my-cards>In My cards<span className="sr-only">: {it.name}</span></a>;
  if (sold) return null;
  const add = async () => {
    setState("busy");
    const { b, id, at, want, n } = it, r = await addBought(who, `/shows/${slug}`, { b, id, at, want, n });
    setState(r.error ?? "");
    if (r.card) { setCard(r.card); changeTold(who, slug, (book) => inMyCards(book, b, r.card!)); }
  };
  return (
    <>
      <button type="button" disabled={state === "busy"} onClick={() => void add()} className={`${SMALL_LINK} wrap-anywhere text-left`} data-add-bought>{state === "busy" ? "Adding…" : `Add ${it.name} to my cards`}</button>
      {state && state !== "busy" && <span role="alert" className="basis-full font-bold text-danger-text">{state}</span>}
    </>
  );
}
