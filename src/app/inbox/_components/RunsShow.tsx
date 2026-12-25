import { Badge } from "@/components/ui";

/** Next to the name of whoever runs the show a conversation is about. It goes by the show, not by what somebody calls themselves. */
export function RunsShow() {
  return <Badge tone="trade" className="px-2! text-base! leading-snug!">Runs this show</Badge>;
}
