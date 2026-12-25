// The saved walk with what was ticked since it was saved. A pure function.
import { boothIndex, matchBooths, type FloorMap } from "@/lib/floormap";
import { planRoute } from "@/lib/route";
import { stopNumber, type MineStop, type PocketMine } from "./format";
import { TICK_FOR_MS, type Tick } from "./names";

/** The order stays as it was, but for a stop that is put off or put back: the live page works out the best way again. */
export function withTicks(mine: PocketMine, map: FloorMap | null, ticks: readonly Tick[], now = Date.now()): PocketMine {
  const news = ticks.filter((t) => now - t.at < TICK_FOR_MS && (t.unsent || t.at >= (mine.savedAt ?? 0)));
  if (!news.length) return mine;
  let stops: MineStop[] = [...mine.stops], done = [...(mine.done ?? [])], start = mine.start;
  const index = map && boothIndex(map.booths.map((b) => b.label));
  for (const t of news) {
    const stop = stops.find((s) => stopNumber(s) === t.stop), had = done.find((d) => stopNumber(d) === t.stop);
    if (t.say === "done" && stop) {
      stops = stops.filter((s) => s !== stop);
      done.push({ show_vendor_id: stop.show_vendor_id, ...(stop.stop && { id: stop.stop }), vendor_name: stop.vendor_name, booth: stop.booth, number: done.length + 1, stop, ...(t.unsent && { unsent: true as const }) });
      const label = index && matchBooths(stop.booth, index)[0], booth = map?.booths.find((b) => b.label === label), last = stop.path[stop.path.length - 1];
      if (booth) start = { kind: "booth", label: booth.label, at: last ? { x: last[0], y: last[1] } : { x: booth.x, y: booth.y } };
    } else if (t.say === "done" && had && t.unsent) done = done.map((d) => (d === had ? { ...d, unsent: true as const } : d));
    else if (t.say === "skip" && stop) stops = [...stops.filter((s) => s !== stop), stop];
    else if (t.say === "next" && stop) stops = [stop, ...stops.filter((s) => s !== stop)];
    else if (t.say === "reopen" && had) {
      done = done.filter((d) => d !== had);
      if (!stop) stops = [had.stop ?? { number: 0, show_vendor_id: had.show_vendor_id, ...(had.id && { stop: had.id }), vendor_name: had.vendor_name, booth: had.booth, items: [], directions: [], path: [] }, ...stops];
    }
  }
  let from = start?.kind === "booth" ? start.label : null;
  stops = stops.map((s, i) => {
    const booths = index ? matchBooths(s.booth, index) : [], leg = map && booths.length ? planRoute({ map, here: from, stops: [{ id: 1, booths }] }).legs[0] : undefined;
    if (leg) from = leg.booth;
    return { ...s, number: done.length + i + 1, directions: leg ? leg.steps : s.directions, path: leg ? leg.path.map((c): [number, number] => [c.x, c.y]) : s.path };
  });
  return { ...mine, stops, done, start };
}
