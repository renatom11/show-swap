"use client";

import { Button } from "@/components/ui";

export function PrintButton({ children = "Print this sign" }: { children?: string }) {
  return <Button size="lg" onClick={() => window.print()}>{children}</Button>;
}
