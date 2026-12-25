"use client";
import { MAX_COPIES } from "@/lib/several";
import { Select, type SelectProps } from "./ui";

/** "How many?" of one card: 1 to 20, whoever asks. It never stops earlier, because where it stopped would say how many there are. */
export function HowMany({ label = "How many?", max = MAX_COPIES, className = "w-32", ...rest }: Omit<SelectProps, "options"> & { max?: number }) {
  return <Select label={label} className={className} options={Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} {...rest} />;
}
