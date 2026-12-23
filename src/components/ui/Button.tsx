import Link from "@/components/Link";
import type { ComponentProps, ReactNode } from "react";
import { cx } from "@/components/cx";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

interface ButtonStyle {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Stretch to the container's width. */
  block?: boolean;
}
type AsButton = ButtonStyle & { href?: undefined } & ComponentProps<"button">;
type AsLink = ButtonStyle & { href: string; children?: ReactNode } & Omit<ComponentProps<typeof Link>, "href">;
export type ButtonProps = AsButton | AsLink;

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "border-2 border-line-strong bg-surface text-ink hover:border-ink",
  ghost: "text-ink underline decoration-line-strong decoration-2 underline-offset-4 hover:bg-sunken hover:decoration-ink",
  danger: "bg-danger text-on-danger hover:bg-danger-hover",
};
const SIZE: Record<ButtonSize, string> = {
  sm: "min-h-10 px-3 text-sm",
  md: "min-h-12 px-5 text-base",
  lg: "min-h-14 px-6 text-lg",
};

export function buttonClass({ variant = "primary", size = "md", block }: ButtonStyle = {}): string {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-lg text-center leading-tight font-bold transition-colors",
    "active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55",
    VARIANT[variant],
    SIZE[size],
    block && "w-full",
  );
}

export function Button(props: ButtonProps) {
  if (props.href !== undefined) {
    const { variant, size, block, className, ...rest } = props;
    return <Link className={cx(buttonClass({ variant, size, block }), className)} {...rest} />;
  }
  const { variant, size, block, className, type = "button", ...rest } = props;
  return <button type={type} className={cx(buttonClass({ variant, size, block }), className)} {...rest} />;
}
