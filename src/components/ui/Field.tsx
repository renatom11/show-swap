import { useId, type ComponentProps, type ReactNode } from "react";
import { cx } from "@/components/cx";

export interface LabelProps extends ComponentProps<"label"> {
  optional?: boolean;
}
export function Label({ optional, className, children, ...rest }: LabelProps) {
  return (
    <label className={cx("block text-sm font-bold", className)} {...rest}>
      {children}
      {optional && <span className="font-normal text-muted"> (optional)</span>}
    </label>
  );
}

export interface FieldExtras {
  /** Visible label. If you leave it out, pass aria-label. */
  label?: ReactNode;
  hint?: ReactNode;
  /** Error text. Also marks the control invalid. */
  error?: ReactNode;
  /** Adds "(optional)" to the label. */
  optional?: boolean;
}
export interface FieldProps extends FieldExtras {
  /** id of the control inside. Give the control aria-describedby={`${htmlFor}-note`}. */
  htmlFor: string;
  className?: string;
  children: ReactNode;
}

/** Label + control + hint/error, for custom controls. Input, Textarea and Select already include it. */
export function Field({ label, hint, error, optional, htmlFor, className, children }: FieldProps) {
  return (
    <div className={cx("min-w-0 space-y-1.5", className)}>
      {label && <Label htmlFor={htmlFor} optional={optional}>{label}</Label>}
      {children}
      {(error || hint) && (
        <div id={`${htmlFor}-note`} className="space-y-0.5 text-sm">
          {error && <p data-wrong className="font-semibold text-danger-text">{error}</p>}
          {hint && <p className="text-muted">{hint}</p>}
        </div>
      )}
    </div>
  );
}

// 16px text: anything smaller makes iOS zoom the page on focus.
const CONTROL =
  "block w-full rounded-lg border-2 bg-surface px-3 text-base text-ink placeholder:text-muted disabled:opacity-55 " +
  "border-line-strong hover:border-ink aria-invalid:border-danger";

function describe(id: string, extras: FieldExtras, own?: string) {
  const note = extras.error || extras.hint ? `${id}-note` : undefined;
  return {
    "aria-invalid": extras.error ? (true as const) : undefined,
    "aria-describedby": [own, note].filter(Boolean).join(" ") || undefined,
  };
}

/** `className` on these three goes to the wrapper (use it for width and grid placement). */
export type InputProps = FieldExtras & ComponentProps<"input">;
export function Input({ label, hint, error, optional, className, id, ...rest }: InputProps) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <Field {...{ label, hint, error, optional, className }} htmlFor={cid}>
      <input
        id={cid}
        className={cx(CONTROL, rest.type === "file" ? "py-2.5 file:mr-3 file:rounded file:bg-sunken file:px-3 file:py-1 file:font-bold" : "h-12")}
        {...rest}
        {...describe(cid, { error, hint }, rest["aria-describedby"])}
      />
    </Field>
  );
}

export type TextareaProps = FieldExtras & ComponentProps<"textarea">;
export function Textarea({ label, hint, error, optional, className, id, rows = 4, ...rest }: TextareaProps) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <Field {...{ label, hint, error, optional, className }} htmlFor={cid}>
      <textarea
        id={cid}
        rows={rows}
        className={cx(CONTROL, "py-2.5")}
        {...rest}
        {...describe(cid, { error, hint }, rest["aria-describedby"])}
      />
    </Field>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}
export type SelectProps = FieldExtras & ComponentProps<"select"> & { options?: SelectOption[] };
export function Select({ label, hint, error, optional, className, id, options, children, ...rest }: SelectProps) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <Field {...{ label, hint, error, optional, className }} htmlFor={cid}>
      <div className="relative">
        <select
          id={cid}
          className={cx(CONTROL, "h-12 appearance-none truncate pr-10")}
          {...rest}
          {...describe(cid, { error, hint }, rest["aria-describedby"])}
        >
          {options?.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>
          ))}
          {children}
        </select>
        <svg viewBox="0 0 12 8" className="pointer-events-none absolute top-1/2 right-3.5 w-3 -translate-y-1/2" aria-hidden="true">
          <path d="m1 1 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </div>
    </Field>
  );
}

export interface CheckboxProps extends Omit<ComponentProps<"input">, "type"> {
  label: ReactNode;
  hint?: ReactNode;
}
/** The whole row is the tap target. */
export function Checkbox({ label, hint, className, ...rest }: CheckboxProps) {
  return <Choice type="checkbox" {...{ label, hint, className }} {...rest} />;
}
export function Radio({ label, hint, className, ...rest }: CheckboxProps) {
  return <Choice type="radio" {...{ label, hint, className }} {...rest} />;
}
function Choice({ label, hint, className, ...rest }: CheckboxProps & { type: "checkbox" | "radio" }) {
  return (
    <label className={cx("flex min-h-11 cursor-pointer items-start gap-3 py-2.5", className)}>
      <input className="mt-0.5 size-5 shrink-0 accent-primary" {...rest} />
      <span className="min-w-0">
        <span className="block leading-6 font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}
