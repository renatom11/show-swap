"use client";

import { useSyncExternalStore } from "react";
import { CopyList } from "@/app/sets/_components/CopyList";
import { Button } from "@/components/ui";

const never = () => () => {};
/** A phone hands a text to its messages in one tap. A laptop's share window is of no use for that, so there it is copied. */
const canSend = () => typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches;

export function SendInvite({ text }: { text: string }) {
  const phone = useSyncExternalStore(never, canSend, () => false);
  return (
    <>
      {/* They closed the window, or it did not open: the other button is next to it. */}
      {phone && <Button onClick={() => void navigator.share({ text }).catch(() => {})}>Send the invitation</Button>}
      <CopyList text={text} label={phone ? "Copy it" : "Copy the invitation"} variant={phone ? "secondary" : "primary"} />
    </>
  );
}
