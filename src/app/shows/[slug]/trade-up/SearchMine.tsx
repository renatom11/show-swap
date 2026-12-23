"use client";

import { Button, Input } from "@/components/ui";

/** Searches My cards and takes the cards that are ticked further down along. */
export function SearchMine({ here, card, q }: { here: string; card: number; q: string }) {
  const take = (form: HTMLFormElement) => {
    form.querySelectorAll("input[name=have]").forEach((x) => x.remove());
    document.querySelectorAll<HTMLInputElement>("input[type=checkbox][name=have]:checked").forEach((x) => {
      const copy = document.createElement("input");
      Object.assign(copy, { type: "hidden", name: "have", value: x.value });
      form.append(copy);
    });
  };
  return (
    <form action={here} onSubmit={(e) => take(e.currentTarget)} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="card" value={card} />
      <Input label="Search My cards" name="q" type="search" defaultValue={q} placeholder="Name, set or grade" className="min-w-0 flex-1 basis-44" />
      <Button type="submit" variant="secondary">Search</Button>
    </form>
  );
}
