import type { ComponentPropsWithRef, ReactNode } from "react";
import { classNames } from "./classNames";

export type ButtonVariant = "primary" | "outline" | "ghost";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  /** primary: filled with the client color; outline: 1 px border; ghost: no border. */
  variant?: ButtonVariant;
  /** md: 40 px (default); sm: 32 px. */
  size?: ButtonSize;
  /** Full width. */
  block?: boolean;
  /** Icon before the text. */
  icon?: ReactNode;
  /** Icon after the text (an arrow, for instance). */
  trailingIcon?: ReactNode;
}

/** Pill button. Classes: answel-btn, answel-btn-{variant}, answel-btn-sm, answel-btn-block. */
export function Button({
  variant = "primary",
  size = "md",
  block = false,
  icon,
  trailingIcon,
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={classNames(
        "answel-btn",
        `answel-btn-${variant}`,
        size === "sm" && "answel-btn-sm",
        block && "answel-btn-block",
        className
      )}
      {...rest}
    >
      {icon}
      {children}
      {trailingIcon}
    </button>
  );
}

export interface IconButtonProps extends Omit<ComponentPropsWithRef<"button">, "children"> {
  /** Accessible name (aria-label), also shown as a tooltip unless `title` is given. */
  label: string;
  /** The icon, from icons.tsx. */
  icon: ReactNode;
}

/** 32 px square button holding one icon. Class: answel-icon-btn. */
export function IconButton({
  label,
  icon,
  className,
  type = "button",
  title,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={classNames("answel-icon-btn", className)}
      aria-label={label}
      title={title ?? label}
      {...rest}
    >
      {icon}
    </button>
  );
}
