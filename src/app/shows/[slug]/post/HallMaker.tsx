"use client";

import { useCallback, useState } from "react";
import { FormatChoice, Picture, SendOut, usePicture, type PostFormat } from "@/components/post/Picture";
import { Notice } from "@/components/ui";
import { drawHall, type HallFacts } from "@/lib/post-art/hall";
import { standingLine } from "@/lib/tables/hall";
import type { Pen } from "@/lib/post-art/pen";

export function HallMaker({ facts, slug, text, early }: { facts: HallFacts; slug: string; text: string; early: boolean }) {
  const [format, setFormat] = useState<PostFormat>("post");
  const draw = useCallback((pen: Pen, f: PostFormat) => drawHall(pen, facts, f), [facts]);
  const { canvas, file, failed } = usePicture(draw, format);
  return (
    <div className="grid items-start gap-8 md:grid-cols-2">
      <div className="min-w-0">
        <FormatChoice format={format} onChange={setFormat} />
        {failed && <Notice tone="error" className="mb-4">This browser could not draw the picture. Try another one.</Notice>}
        <Picture canvas={canvas} format={format} label={facts.off ? `${facts.show.name}, ${facts.show.when}: called off` : facts.back ? `${facts.show.name}, ${facts.show.when}: it takes place after all` : facts.vendors ? `${facts.show.name}, ${facts.show.when}: ${standingLine({ ...facts, phase: facts.early ? "upcoming" : "live" })}, as of ${facts.asOf}` : `${facts.show.name}, ${facts.show.when}`} />
      </div>
      <div className="min-w-0">
        <SendOut blob={file} name={`${slug}-hall-${format}.png`} text={text} />
        <p className="mt-1 text-muted">
          {facts.vendors > 0 && "The numbers are the ones of this moment, and the picture says when that was."}{facts.sold && " Sold and traded cards are left out here; the show page counts them too."}{early && " Open this page again when more tables have joined."}
        </p>
      </div>
    </div>
  );
}
