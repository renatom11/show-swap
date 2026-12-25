"use client";

import { useState } from "react";
import { Input } from "@/components/ui";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";

export interface BoothFieldProps {
  /** Booth labels on the show's floor map. Left out when the show has no map: then nothing is checked. */
  labels?: string[];
  defaultValue?: string;
  hint: string;
}

/** What was typed, when it is a number that is not on the map. "" otherwise. */
export const offMap = (value: string, labels?: string[]) => (labels !== undefined && !isNoBooth(value.trim()) && matchBooths(value, boothIndex(labels)).length === 0 ? value.trim() : "");
export function OffMap({ typed, go }: { typed: string; /** Nobody is stopped by it. */ go: string }) {
  return (
    <div role="status">
      {typed && (
        <p className="mt-2 rounded-lg bg-reserved-bg px-3 py-2 text-sm font-semibold text-reserved-fg wrap-anywhere">
          “{typed}” isn’t on the map; check with the organizer. {go}
        </p>
      )}
    </div>
  );
}

/** The vendor's booth number. A number that is not on the show's map gets a gentle note, and can still be saved. */
export function BoothField({ labels, defaultValue = "", hint }: BoothFieldProps) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div>
      <Input
        label="Booth or table number" name="booth" optional maxLength={20} placeholder="B14" autoCapitalize="characters" autoComplete="off"
        defaultValue={defaultValue} onChange={(e) => setValue(e.target.value)} hint={hint}
      />
      <OffMap typed={offMap(value, labels)} go="You can save it anyway." />
    </div>
  );
}
