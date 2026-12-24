"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

/** Hands a message with a link to the phone's own share sheet, or puts it on the clipboard where there is none. */
export function SendLink({ text, url }: { text: string; url: string }) {
  const [copied, setCopied] = useState(false), [failed, setFailed] = useState(false);
  const send = async () => {
    try {
      if (navigator.share) return await navigator.share({ text, url });
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
    } catch (e) {
      // They closed the share sheet.
      if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(true);
    }
  };
  return (
    <>
      <Button size="lg" block onClick={send}>Send the link</Button>
      <p role="status" className="mt-2 text-sm empty:hidden">{copied ? "Copied. Paste it into a message to your friend." : failed ? "This browser does not let us copy it. Press and hold the link below." : ""}</p>
    </>
  );
}
