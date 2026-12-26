"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ROUTES } from "@/components/routes";
import { Button } from "@/components/ui/Button";
import { signUpFrom } from "@/lib/sign-up-from";

const LOOK = "min-h-[min(2.5rem,56px)]! max-[15rem]:min-h-11! text-[min(0.875rem,4.6vw)]! max-[15rem]:text-sm! whitespace-nowrap";
const Here = () => <Button href={signUpFrom(usePathname(), useSearchParams().toString())} size="sm" className={LOOK}>Sign up</Button>;

/** "Sign up" in the header brings people back to the page they were on. */
export function SignUpButton() {
  return <Suspense fallback={<Button href={ROUTES.signUp} size="sm" className={LOOK}>Sign up</Button>}><Here /></Suspense>;
}
