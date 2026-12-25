// The id of the tap that a server action came with. Server only.
import { headers } from "next/headers";
import { TAP_HEADER } from "@/components/signal/names";

/** "" for a form sent without a script. */
export async function tapId(): Promise<string> {
  try { return (await headers()).get(TAP_HEADER) ?? ""; } catch { return ""; }
}
