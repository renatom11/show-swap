"use client";

import { useState } from "react";
import { cx } from "@/components/cx";

export interface CardPhotoProps {
  /** From photoSrc (src/lib/photo-hosts.ts), which decides what may load. */
  src: string;
}
/** Sits over the printed face. If the photo fails, it goes away and the printed face shows. */
export function CardPhoto({ src }: CardPhotoProps) {
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  if (state === "failed") return null;
  const settle = (img: HTMLImageElement) => setState(img.naturalWidth > 0 ? "ok" : "failed");
  return (
    // Straight from the app or price source: next/image would fetch and resize every photo on our server.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // The photo can settle before hydration, when no event handler is attached yet.
      ref={(img) => {
        if (img?.complete && state === "loading") settle(img);
      }}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(e) => settle(e.currentTarget)}
      onError={() => setState("failed")}
      className={cx("absolute inset-0 size-full rounded object-contain", state === "ok" && "bg-felt-deep")}
    />
  );
}
