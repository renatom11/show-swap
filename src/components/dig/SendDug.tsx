"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { digBox } from "./kept";

/** What was found in a box without signal, sent from wherever they look next. The page then counts it. */
export function SendDug() {
  const router = useRouter(), { unsent } = digBox.use(), left = unsent.length;
  useEffect(() => (left === 1 ? digBox.onSent(() => router.refresh()) : undefined), [left, router]);
  return null;
}
