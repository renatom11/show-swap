import Link from "next/link";
import type { ComponentType } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { BellIcon, BoothIcon, CardsIcon, InboxIcon, SearchIcon, ShowsIcon, UserIcon, type IconProps } from "@/components/icons";
import { Logo } from "@/components/Logo";
import { NavLink } from "@/components/NavLink";
import { ROUTES } from "@/components/routes";
import { Button } from "@/components/ui/Button";

export interface SiteHeaderProps {
  /** null: signed out. Left out: not known yet, so neither state is shown (use as the Suspense fallback). */
  user?: { name: string } | null;
  /** Unread messages. */
  unread?: number;
  /** Hold requests on the user's cards that are waiting for an answer. Shown in the account menu. */
  requests?: number;
  /** Unread alerts, for the bell. */
  alerts?: number;
  signOutAction?: () => void | Promise<void>;
}
interface Item {
  href: string;
  label: string;
  icon: ComponentType<IconProps>;
  unread?: number;
}

/** Top bar everywhere, plus a tab bar at thumb height below 768px. The root layout pads the body for it. */
export function SiteHeader({ user, unread = 0, requests = 0, alerts = 0, signOutAction }: SiteHeaderProps) {
  const items: Item[] = [
    { href: ROUTES.shows, label: "Shows", icon: ShowsIcon },
    { href: ROUTES.search, label: "Search", icon: SearchIcon },
  ];
  if (user) {
    items.push(
      { href: ROUTES.myCards, label: "My cards", icon: CardsIcon },
      { href: ROUTES.myShows, label: "My shows", icon: BoothIcon },
      { href: ROUTES.inbox, label: "Inbox", icon: InboxIcon, unread },
    );
  }
  const tabs: Item[] = user === null ? [...items, { href: ROUTES.signIn, label: "Sign in", icon: UserIcon }] : items;
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-3 focus:font-bold">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="page-x flex h-15 items-center gap-6">
          <Link href={ROUTES.home} aria-label="ShowSwap home" className="flex min-h-11 items-center text-xl"><Logo /></Link>
          <nav aria-label="Main" className="hidden h-full flex-1 md:block">
            <ul className="flex h-full gap-1">
              {items.map((i) => (
                <li key={i.href}>
                  <NavLink
                    href={i.href}
                    className="flex h-full items-center gap-2 border-y-4 border-t-transparent px-3 font-bold -outline-offset-3"
                    activeClassName="border-b-primary"
                    inactiveClassName="border-b-transparent text-muted hover:text-ink"
                  >
                    {i.label}
                    {!!i.unread && <UnreadCount n={i.unread} />}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {user && (
              <NavLink
                href={ROUTES.alerts}
                className="relative grid size-11 shrink-0 place-items-center rounded-lg hover:bg-sunken"
                activeClassName="bg-sunken text-ink"
                inactiveClassName="text-muted hover:text-ink"
              >
                <BellIcon />
                <span className="sr-only">Alerts</span>
                {alerts > 0 && <span className="absolute -top-0.5 left-6"><UnreadCount n={alerts} /></span>}
              </NavLink>
            )}
            {user && <AccountMenu name={user.name} requests={requests} signOutAction={signOutAction} />}
            {user === null && (
              <>
                {/* On a phone this lives in the tab bar. */}
                <span className="hidden md:block"><Button href={ROUTES.signIn} variant="ghost" size="sm" className="no-underline!">Sign in</Button></span>
                <Button href={ROUTES.signUp} size="sm" className="whitespace-nowrap">Get started</Button>
              </>
            )}
          </div>
        </div>
      </header>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line-strong bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="flex h-16">
          {tabs.map(({ href, label, icon: Icon, unread: n }) => (
            <li key={href} className="min-w-0 flex-1">
              <NavLink
                href={href}
                className="flex h-full flex-col items-center justify-center gap-1 border-t-4 text-xs font-bold -outline-offset-3"
                activeClassName="border-primary text-ink"
                inactiveClassName="border-transparent text-muted"
              >
                <span className="relative">
                  <Icon className="size-6" />
                  {!!n && <span className="absolute -top-2 left-3.5"><UnreadCount n={n} /></span>}
                </span>
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

function UnreadCount({ n }: { n: number }) {
  return (
    <span className="type-number block min-w-5 rounded-full bg-danger px-1.5 text-center text-xs leading-5 text-on-danger">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}
