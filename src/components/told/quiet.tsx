// What the Worker has in place of ./useAsk.tsx and ./Bought.tsx (next.config.ts): the same empty places, so that the page on the phone starts
// from what the server drew. The rest happens after a tap, and there only.
import type { Ask } from "./useAsk";

const quiet: Ask = { open: () => {}, ui: <p role="status" className="text-sm font-bold empty:hidden" data-told-said /> };
export const useAsk = (): Ask => quiet;
export const Bought = () => <div role="status" className="my-3 empty:hidden" data-just-bought />;
