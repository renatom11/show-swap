"use client";
// One route past everything on a list. It starts with an example list; once somebody has looked for cards in the hall at the top of
// the page, it is their list, planned on their phone.
import { useEffect, useState, useSyncExternalStore } from "react";
import { plural } from "@/components/format";
import { find, type Scene, type SceneWalk } from "@/lib/home/scene";
import { Floor, HallFrame, Stop, Way } from "./Hall";
import { onLooked, readLooked, readNone } from "./looked";

/** Fewer than this is not a list: the rest of the example stays on it. */
const LIST = 4;

export function ListWalk({ scene }: { scene: Scene }) {
  const looked = useSyncExternalStore(onLooked, readLooked, readNone);
  const [own, setOwn] = useState<{ for: readonly string[]; walk: SceneWalk } | null>(null);
  useEffect(() => {
    if (!looked.length) return;
    let alive = true;
    void import("@/lib/home/walk").then(({ planWalk }) => {
      if (alive) setOwn({ for: looked, walk: planWalk(scene, [...looked, ...scene.picks.filter((p) => !looked.includes(p))].slice(0, LIST)) });
    }).catch(() => { /* No signal: the example is still there. */ });
    return () => { alive = false; };
  }, [looked, scene]);

  const { stops, path } = own?.walk ?? scene.walk;
  const mine = new Set(own?.for);
  return (
    <div className="felt overflow-hidden rounded-xl">
      <div className="p-3 pb-0">
        <HallFrame hall={scene}>
          <Floor hall={scene} />
          {path.length > 0 && <Way key={path.join(" ")} path={path} />}
          {stops.map((s, i) => <Stop key={s.at} x={scene.tables[s.at].x} y={scene.tables[s.at].y} n={i + 1} />)}
        </HallFrame>
      </div>
      <div className="p-4 pt-3">
        <p className="text-sm text-on-felt-muted">{mine.size ? "The cards you just looked for are on this list." : "An example list."}</p>
        {/* Room for the longest list, so nothing below moves when it changes. */}
        <div className="min-h-[16.25rem]">
        <ol className="mt-1 divide-y divide-white/15">
          {stops.map((s, i) => {
            const t = scene.tables[s.at];
            return (
              <li key={s.at} className="flex min-h-12 items-center gap-3 py-1.5">
                <span className="type-number grid size-7 shrink-0 place-items-center rounded-full bg-[#ffe23d] text-[#171500]">{i + 1}</span>
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block truncate">{s.wants.join(", ")}</b>
                  <span className="block truncate text-sm text-on-felt-muted">{t.vendor}{s.wants.some((w) => find(scene, w).find((h) => h.at === s.at)?.card.hidden) && ", behind the case"}</span>
                </span>
                <span className="type-number shrink-0 text-xl">{t.label}</span>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 border-t border-white/15 pt-2 font-bold">{plural(stops.length, "table")}, one walk.</p>
        </div>
      </div>
    </div>
  );
}
