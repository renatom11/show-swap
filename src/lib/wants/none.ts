// Stands in for ./paste.ts on the server, where nobody pastes (next.config.ts).
import type * as Paste from "./paste";

export const readWants: typeof Paste.readWants = () => { throw new Error("only in a browser"); };
