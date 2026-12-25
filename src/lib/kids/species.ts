// Which Pokemon a card shows, and what a child sees of it. On the server only: the names are in ../search/data/species.
import { ANIMAL, FROM, ODD, TYPE } from "./species-data";
import { speciesName } from "./species-in";

export { speciesIn } from "./species-in";

export interface Species { id: number; name: string; type: string; animal: string; /** What it grows from. 0: nothing. */ from: number }

const odd = new Map(ODD.split(",").map((x) => x.split(":").map(Number) as [number, number]));

export function speciesOf(id: number): Species {
  const i = id - 1, back = FROM[i];
  return { id, name: speciesName(id), type: TYPE[i], animal: ANIMAL[i], from: back === "x" ? odd.get(id)! : back === "0" ? 0 : id - Number(back) };
}
