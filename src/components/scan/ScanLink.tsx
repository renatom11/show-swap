import Link from "@/components/Link";
import { ScanIcon } from "@/components/icons";

const LOOK = "absolute inset-y-1.5 right-1.5 inline-flex items-center gap-1.5 rounded-md bg-sunken px-3 text-sm font-bold text-ink hover:bg-line";
/** Stands inside a search field, at its end: "or point at it". The field needs room for it on the right (pr-24). `small`: only the picture on a phone, where the field shares its line (pr-16 sm:pr-24). */
export function ScanLink({ href, small = false }: { href: string; small?: boolean }) {
  return <Link href={href} prefetch={false} aria-label="Scan a slab" className={LOOK}><ScanIcon className="size-5" /><span className={small ? "max-sm:hidden" : undefined}>Scan</span></Link>;
}
export function ScanButton({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label="Scan slabs" className={LOOK}><ScanIcon className="size-5" />Scan</button>;
}
