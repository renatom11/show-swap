import Link from "@/components/Link";
import { Logo } from "@/components/Logo";
import { ROUTES } from "@/components/routes";

const LINKS = [
  { href: ROUTES.shows, label: "Shows" },
  { href: ROUTES.search, label: "Search cards" },
  { href: ROUTES.newShow, label: "List a show" },
  { href: ROUTES.whoSees, label: "Who sees what" },
];
export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="page-x flex flex-col gap-x-8 gap-y-3 py-6 md:flex-row md:items-center">
        <Logo />
        <ul className="flex flex-wrap gap-x-6">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="flex min-h-11 items-center font-semibold underline-offset-4 hover:underline">{l.label}</Link>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted md:ml-auto">Deals happen at the table. ShowSwap doesn’t take payments.</p>
      </div>
    </footer>
  );
}
