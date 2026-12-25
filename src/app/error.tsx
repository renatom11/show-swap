"use client";

import { Broken } from "@/components/signal/Broken";

export default function ErrorPage({ error }: { error: unknown }) {
  return <Broken error={error} />;
}
