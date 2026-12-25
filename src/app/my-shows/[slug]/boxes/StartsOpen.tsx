"use client";
import { useState, type ComponentProps } from "react";

/** A fold that is open or shut as the page came, and after that only as the person leaves it: the first box saved must not shut it over its "Saved". */
export function StartsOpen({ open, ...rest }: ComponentProps<"details">) {
  const [first] = useState(open);
  return <details open={first} {...rest} />;
}
