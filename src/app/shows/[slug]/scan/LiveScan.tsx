"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { ShowScan } from "@/components/scan/ShowScan";
import { slabsAction } from "./actions";

export function LiveScan({ slug }: { slug: string }) {
  const router = useRouter();
  const ask = useCallback(() => slabsAction(slug), [slug]);
  return <ShowScan slug={slug} go={(href) => router.push(href)} ask={ask} />;
}
