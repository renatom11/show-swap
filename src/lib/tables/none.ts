// Stands in for ./whole.ts on the server, where nobody taps or pastes.
import type * as Whole from "./whole";

const here = (): never => { throw new Error("only in a browser"); };
export const readWhole: typeof Whole.readWhole = here, plainList: typeof Whole.plainList = here, aboutLines: typeof Whole.aboutLines = here;
