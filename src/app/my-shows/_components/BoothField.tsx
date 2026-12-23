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

/** The vendor's booth number. A number that is not on the show's map gets a gentle note, and can still be saved. */
export function BoothField({ labels, defaultValue = "", hint }: BoothFieldProps) {
  const [value, setValue] = useState(defaultValue);
  const typed = value.trim();
  const missing = labels !== undefined && !isNoBooth(typed) && matchBooths(typed, boothIndex(labels)).length === 0;
  return (
    <div>
      <Input
        label="Booth or table number" name="booth" optional maxLength={20} placeholder="B14" autoCapitalize="characters" autoComplete="off"
        defaultValue={defaultValue} onChange={(e) => setValue(e.target.value)} hint={hint}
      />
      <div role="status">
        {missing && (
          <p className="mt-2 rounded-lg bg-reserved-bg px-3 py-2 text-sm font-semibold text-reserved-fg wrap-anywhere">
            “{typed}” isn’t on the map; check with the organizer. You can save it anyway.
          </p>
        )}
      </div>
    </div>
  );
}
