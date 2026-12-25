"use client";
// "Take it off my page", pressed by mistake: the box as it was stays on this phone, and one tap puts it back.
import { ActionForm } from "@/app/cards/_components/ActionForm";
import type { FormState } from "@/app/cards/_lib/options";
import { useTyped } from "@/components/typed";
import { SubmitButton } from "@/components/ui";
import { cleanDigBox, saysWords, type DigBox } from "@/lib/dig/boxes";
import { digBoxAction } from "./actions";

const OFF = "box-off", keyOf = (who: number) => `${who}:box-off`;

/** `at`: how many boxes stand before it. */
export function TakeOff({ who, box, at }: { who: number; box: DigBox; at: number }) {
  const [, keep] = useTyped(keyOf(who));
  const act = async (prev: FormState, form: FormData): Promise<FormState> => {
    form.set("op", "drop");
    const state = await digBoxAction(box.key, prev, form);
    if (state.error) return state;
    keep(JSON.stringify({ ...box, at }));
    return { said: state.message, at: OFF };
  };
  return <ActionForm action={act} className="mt-2"><SubmitButton variant="ghost" className="-ml-3" pendingLabel="Taking it off…">Take it off my page</SubmitButton></ActionForm>;
}

/** `keys`: the boxes that are on the page. */
export function TakenOff({ who, keys }: { who: number; keys: readonly string[] }) {
  const [text, keep] = useTyped(keyOf(who));
  let box: DigBox | null = null, at = 0;
  try { const was = JSON.parse(text || "null"); box = cleanDigBox(was); at = Number(was?.at) || 0; } catch { /* nothing to put back */ }
  if (!box || keys.includes(box.key)) return null;
  const b = box;
  const back = async (prev: FormState): Promise<FormState> => {
    const form = new FormData();
    form.set("op", "back");
    form.set("box", JSON.stringify(b));
    form.set("at", String(at));
    const state = await digBoxAction(b.key, prev, form);
    if (state.error) return { error: state.error };
    keep("");
    return { said: state.message, at: "nobody-title" };
  };
  return (
    <div id={OFF} className="mb-3 rounded-xl border-2 border-line-strong bg-surface px-4 py-3" data-box-off>
      <p className="leading-snug wrap-anywhere">Off your page: <b>{b.name || (b.kind === "binder" ? "Binder" : "Box")}</b>, {saysWords(b.says)}</p>
      <ActionForm action={back} className="mt-2 flex flex-wrap items-center gap-x-4">
        <SubmitButton variant="secondary" pendingLabel="Putting it back…">Put it back</SubmitButton>
        <button type="button" onClick={() => keep("")} className="min-h-11 font-bold underline decoration-2 underline-offset-4">That’s fine</button>
      </ActionForm>
    </div>
  );
}
