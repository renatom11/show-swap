import Form from "next/form";
import { useId } from "react";
import { SearchIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui/Button";
import { cx } from "@/components/cx";
import { ScanLink } from "@/components/scan/ScanLink";

export interface SearchFormProps {
  /** Page that reads the query, e.g. "/search" or "/shows". */
  action: string;
  label: string;
  placeholder?: string;
  /** Query parameter name. */
  name?: string;
  defaultValue?: string;
  buttonLabel?: string;
  /** Extra query parameters to keep, e.g. { show: "motor-city" }. */
  hidden?: Record<string, string>;
  hideLabel?: boolean;
  /** Page that finds a slab with the camera. Its button stands at the end of the field. */
  scanHref?: string;
  className?: string;
}
/** GET form: navigates to action?name=value. */
export function SearchForm({
  action, label, placeholder, name = "q", defaultValue, buttonLabel = "Search", hidden, hideLabel, scanHref, className,
}: SearchFormProps) {
  const id = useId();
  return (
    <Form action={action} prefetch={false} role="search" className={className}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1.5 block font-bold"}>{label}</label>
      {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {/* With large text the button goes under the field, and what is inside the field stops growing: there has to be room for a word. */}
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 grow-999 basis-36">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-[min(0.875rem,3.6vw)] size-[min(1.25rem,5.2vw)] -translate-y-1/2 text-muted" />
          <input
            id={id}
            type="search"
            name={name}
            defaultValue={defaultValue}
            placeholder={placeholder}
            enterKeyHint="search"
            autoComplete="off"
            className={cx("h-14 w-full rounded-lg border-2 border-line-strong bg-surface pl-[min(2.75rem,11.5vw)] text-base text-ink placeholder:text-muted hover:border-ink md:text-lg", scanHref ? "pr-[min(4rem,16.5vw)] sm:pr-24" : "pr-3")}
          />
          {scanHref && <ScanLink href={scanHref} small />}
        </div>
        <button type="submit" className={cx(buttonClass({ size: "lg" }), "grow px-5!")}>{buttonLabel}</button>
      </div>
    </Form>
  );
}
