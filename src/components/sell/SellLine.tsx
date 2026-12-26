"use client";
// "What you have", for one line. Several lines pasted here are a list: they stay on this phone, and one tap takes them to the page that reads lists.
import { useState } from "react";
import { Button, Select, SubmitButton, Textarea } from "@/components/ui";
import { useTyped } from "@/components/typed";
import { KINDS } from "@/lib/sell/kinds";

const linesOf = (text: string) => text.split(/\r\n?|\n/).filter((l) => l.trim()).length;

export function SellLine({ draft, slug }: { draft: string; slug: string }) {
  const [list, setList] = useTyped(draft), [line, setLine] = useState("");
  const say = (text: string) => { if (linesOf(text) > 1) { setList(text); setLine(""); } else setLine(text.replace(/[\r\n]+/g, " ").trimStart()); };
  const n = linesOf(list);
  if (n > 0) return (
    <div className="space-y-3" role="status">
      <p className="leading-snug"><b>{n === 1 ? "A line is waiting here." : `That is a list of ${n} lines.`}</b> Nothing is saved yet. Next you see how each line was read, and then the tables that buy them.</p>
      <Button href={`/cards/import?sell=${slug}`} size="lg" block className="h-auto! min-h-12 py-2 whitespace-normal">{n === 1 ? "Read it" : `Read all ${n} lines`}</Button>
      <Button variant="ghost" onClick={() => setList("")}>Take the list away</Button>
    </div>
  );
  return (
    <>
      <Textarea
        label="What you have" name="line" rows={2} value={line} onChange={(e) => say(e.target.value)} placeholder="A binder of Sword and Shield holos" required autoComplete="off" hint="Or paste a whole list, one card on a line."
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
      />
      <Select label="Kind" name="kind" defaultValue="" options={[{ value: "", label: "As it says" }, ...KINDS.map(([value, label]) => ({ value, label }))]} />
      <SubmitButton variant="secondary" pendingLabel="Finding tables…">Add this line</SubmitButton>
    </>
  );
}
