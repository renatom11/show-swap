import Link from "@/components/Link";
import { ScanIcon } from "@/components/icons";

const LOOK = "absolute inset-y-1.5 right-1.5 inline-flex items-center gap-1.5 rounded-md bg-sunken px-[min(0.75rem,3vw)] text-sm font-bold text-ink hover:bg-line";
/** Stands inside a search field, at its end: "or point at it". The field needs room for it on the right (pr-24). `small`: only the picture on a phone, where the field shares its line (as in SearchForm). */
export function ScanLink({ href, small = false }: { href: string; small?: boolean }) {
  return <Link href={href} prefetch={false} aria-label="Scan a slab" className={LOOK}><ScanIcon className="size-[min(1.25rem,5.2vw)]" /><span className={small ? "max-sm:hidden" : undefined}>Scan</span></Link>;
}
export function ScanButton({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label="Scan slabs" className={LOOK}><ScanIcon className="size-5" />Scan</button>;
}
