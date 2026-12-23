"use client";

import Link from "@/components/Link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { cx } from "@/components/cx";

export interface NavLinkProps {
  href: string;
  className?: string;
  activeClassName: string;
  inactiveClassName: string;
  children: ReactNode;
}

function Active(props: NavLinkProps) {
  const path = usePathname();
  return <Plain {...props} active={path === props.href || path.startsWith(`${props.href}/`)} />;
}
function Plain({ href, className, activeClassName, inactiveClassName, children, active }: NavLinkProps & { active: boolean }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={cx(className, active ? activeClassName : inactiveClassName)}>
      {children}
    </Link>
  );
}
/** A link that knows when it is current. usePathname suspends on routes with unknown params, so it brings its own boundary. */
export function NavLink(props: NavLinkProps) {
  return (
    <Suspense fallback={<Plain {...props} active={false} />}>
      <Active {...props} />
    </Suspense>
  );
}
