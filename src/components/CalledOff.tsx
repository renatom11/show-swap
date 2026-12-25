import type { ReactNode } from "react";
import { Notice } from "@/components/ui";

/** On every page of a show that its organizer called off (src/lib/data/end-show.ts). */
export function CalledOff({ children, className }: { children: ReactNode; className?: string }) {
  return <Notice tone="error" className={className}><b>This show is called off.</b> Its organizer said so. {children}</Notice>;
}
