"use client";
import { Button } from "@/components/ui";

const KEY = (slug: string) => `showswap-home:${slug}`;
/** Whether this phone still has to say it for this show. Asked at the tap; without storage it is said again. */
export function homeUnsaid(slug: string): boolean {
  try {
    if (localStorage.getItem(KEY(slug))) return false;
    localStorage.setItem(KEY(slug), "1");
  } catch {}
  return true;
}

/** After "Home", for one card once in a show and for several at once every time: whoever sends a card home may take it for hidden. */
export function HomeNote({ name, many, effect, disabled, onHide, onOk }: {
  /** Of one card. */ name: string; many: boolean;
  /** What hiding would do to people's holds. "" when nobody is affected. */ effect: string;
  disabled: boolean; onHide: () => void; onOk: () => void;
}) {
  return (
    <div role="status" className="rounded-xl border-2 border-ink bg-surface p-3 shadow-case" data-home-note>
      <p className="leading-snug wrap-anywhere"><b>{many ? "These cards stay home." : `${name} stays home.`}</b> Visitors still find {many ? "them and can ask you to bring them" : "it and can ask you to bring it"}.{effect && ` If you hide ${many ? "them" : "it"}: ${effect}`}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" className="min-h-11!" disabled={disabled} onClick={onHide}>Hide {many ? "them" : "it"} instead</Button>
        <Button size="sm" variant="secondary" className="min-h-11!" onClick={onOk}>That’s fine</Button>
      </div>
    </div>
  );
}
