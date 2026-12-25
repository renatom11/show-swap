import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import { YesNo } from "@/components/icons";

export interface PanelProps {
  as?: "div" | "section" | "article" | "aside" | "li";
  title?: ReactNode;
  /** Right of the title. */
  actions?: ReactNode;
  /** Set false for edge-to-edge content such as a list of CardRow. */
  padded?: boolean;
  className?: string;
  children?: ReactNode;
}
export function Panel({ as: Tag = "div", title, actions, padded = true, className, children }: PanelProps) {
  return (
    <Tag className={cx("min-w-0 rounded-xl border border-line bg-surface", padded && "p-4 md:p-5", className)}>
      {(title || actions) && (
        <div className={cx("flex flex-wrap items-center justify-between gap-3", padded ? "mb-4" : "border-b border-line p-4")}>
          {title && <h2 className="type-title text-lg">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </Tag>
  );
}

export interface EmptyStateProps {
  title: string;
  /** Say what to do next. */
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}
/** An empty spot in the case. */
export function EmptyState({ title, children, action, className }: EmptyStateProps) {
  return (
    <div className={cx("flex flex-col items-center rounded-xl border-2 border-dashed border-line-strong px-5 py-10 text-center", className)}>
      <p className="type-title max-w-full text-xl wrap-anywhere">{title}</p>
      {children && <div className="mt-2 max-w-md text-muted">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}

export interface NoticeProps {
  tone?: "info" | "success" | "error";
  children: ReactNode;
  className?: string;
  /** Said by the live region of the site already (../aloud). */
  quiet?: boolean;
}
/** Form-level and page-level messages. Errors are announced at once. */
export function Notice({ tone = "info", children, className, quiet }: NoticeProps) {
  const color = { info: "bg-trade-bg text-trade-fg", success: "bg-sale-bg text-sale-fg", error: "bg-sold-bg text-sold-fg" }[tone];
  return (
    <div role={quiet ? undefined : tone === "error" ? "alert" : "status"} className={cx("rounded-lg px-4 py-3 font-semibold", color, className)}>
      {tone === "success" && <YesNo yes className="mr-2 inline-block align-text-bottom" />}
      {children}
    </div>
  );
}

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
}
export function PageHeader({ title, subtitle, actions, className }: PageHeaderProps) {
  return (
    <header className={cx("mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="type-display text-heading wrap-break-word md:text-4xl">{title}</h1>
        {subtitle && <div className="mt-2 max-w-2xl text-muted md:text-lg">{subtitle}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-3">{actions}</div>}
    </header>
  );
}

export interface StatProps {
  label: string;
  value: ReactNode;
  hint?: string;
  className?: string;
}
/** Wrap a group in <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">. */
export function Stat({ label, value, hint, className }: StatProps) {
  return (
    <div className={cx("flex min-w-0 flex-col rounded-xl border border-line bg-surface p-4", className)}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd>
        <span className="type-number block text-3xl leading-9">{value}</span>
        {hint && <span className="text-sm text-muted">{hint}</span>}
      </dd>
    </div>
  );
}
