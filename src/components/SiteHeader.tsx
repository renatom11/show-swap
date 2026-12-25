import Link from "@/components/Link";
import type { ComponentType } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { BellIcon, BoothIcon, CardsIcon, InboxIcon, SearchIcon, ShowsIcon, UserIcon, type IconProps } from "@/components/icons";
import { Logo } from "@/components/Logo";
import { NavLink } from "@/components/NavLink";
import { ROUTES } from "@/components/routes";
import { SignUpButton } from "@/components/SignUpButton";
import { Button } from "@/components/ui/Button";

export interface SiteHeaderProps {
  /** null: signed out. Left out: not known yet, so neither state is shown (use as the Suspense fallback). */
  user?: { name: string } | null;
  /** Unread messages. */
  unread?: number;
  /** Hold requests on the user's cards that are waiting for an answer: the number on "My table". */
  requests?: number;
  /** Unread alerts. The bell says that there are some; the page says what they are. */
  alerts?: number;
  signOutAction?: () => void | Promise<void>;
}
interface Item {
  href: string;
  label: string;
  icon: ComponentType<IconProps>;
  unread?: number;
  /** What the number counts. */
  of?: string;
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
      { href: ROUTES.myShows, label: "My table", icon: BoothIcon, unread: requests, of: "hold requests to answer" },
      { href: ROUTES.inbox, label: "Inbox", icon: InboxIcon, unread, of: "unread" },
    );
  }
  const tabs: Item[] = user === null ? [...items, { href: ROUTES.signIn, label: "Sign in", icon: UserIcon }] : items;
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-3 focus:font-bold">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        {/* From 768px on everything is capped by the width too: five words, two numbers, the bell and the account fit there whatever size the text is. */}
        <div className="page-x flex h-(--header-h) items-center gap-[min(1.5rem,6vw)] md:gap-[min(1.5rem,1.9vw)] md:px-[min(1.5rem,3vw)]!">
          <Link href={ROUTES.home} aria-label="ShowSwap home" className="flex min-h-11 items-center text-[min(1.25rem,5.4vw)] md:text-[min(1.25rem,2.6vw)]"><Logo /></Link>
          <nav aria-label="Main" className="hidden h-full flex-1 md:block">
            <ul className="flex h-full gap-[min(0.25rem,4px)]">
              {items.map((i) => (
                <li key={i.href}>
                  <NavLink
                    href={i.href}
                    className="flex h-full items-center gap-[min(0.5rem,8px)] border-y-4 border-t-transparent px-[min(0.75rem,12px,1vw)] text-[min(1rem,1.8vw)] font-bold whitespace-nowrap -outline-offset-3"
                    activeClassName="border-b-primary"
                    inactiveClassName="border-b-transparent text-muted hover:text-ink"
                  >
                    {i.label}
                    {!!i.unread && <UnreadCount n={i.unread} of={i.of} />}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2 md:gap-[min(0.5rem,1vw)]">
            {user && (
              <NavLink
                href={ROUTES.alerts}
                className="relative grid size-[min(2.75rem,56px)] md:size-[min(2.75rem,5.8vw)] shrink-0 place-items-center rounded-lg hover:bg-sunken"
                activeClassName="bg-sunken text-ink"
                inactiveClassName="text-muted hover:text-ink"
              >
                <BellIcon />
                <span className="sr-only">Alerts{alerts > 0 && `, ${alerts} unread`}</span>
                {alerts > 0 && <span aria-hidden="true" className="absolute top-[6px] right-[6px] size-[12px] rounded-full border-2 border-surface bg-danger" />}
              </NavLink>
            )}
            {user && <AccountMenu name={user.name} requests={requests} signOutAction={signOutAction} />}
            {user === null && (
              <>
                {/* On a phone this lives in the tab bar. */}
                <span className="hidden md:block"><Button href={ROUTES.signIn} variant="ghost" size="sm" className="no-underline!">Sign in</Button></span>
                <SignUpButton />
              </>
            )}
          </div>
        </div>
      </header>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line-strong bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="flex h-(--tabs-h)">
          {tabs.map(({ href, label, icon: Icon, unread: n, of }) => (
            <li key={href} className="min-w-0 flex-1">
              <NavLink
                href={href}
                className="flex h-full flex-col items-center justify-center gap-1 border-t-4 text-[min(0.75rem,4.2vw)] font-bold -outline-offset-3"
                activeClassName="border-primary text-ink"
                inactiveClassName="border-transparent text-muted"
              >
                <span className="relative">
                  <Icon className="size-[min(1.5rem,32px)]" />
                  {!!n && <span className="absolute -top-2 left-3.5"><UnreadCount n={n} of={of} /></span>}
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

function UnreadCount({ n, of }: { n: number; of?: string }) {
  return (
    <span className="type-number block min-w-[min(1.25rem,24px)] rounded-full bg-danger px-[min(0.375rem,7px)] text-center text-[min(0.75rem,15px)] leading-[min(1.25rem,24px)] text-on-danger">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> {of}</span>
    </span>
  );
}
