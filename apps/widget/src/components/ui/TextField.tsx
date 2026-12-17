import {
  useCallback,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithRef,
  type ReactNode,
  type Ref,
} from "react";
import { classNames } from "./classNames";

export interface TextFieldProps extends ComponentPropsWithRef<"input"> {
  /** Icon at the start of the field (Search, for instance). */
  icon?: ReactNode;
  /** Class of the bordered wrapper; `className` goes on the input. */
  fieldClassName?: string;
}

/**
 * One-line field: bordered wrapper (answel-field, radius 10, focus ring) around the input
 * (answel-field-input). `ref` and every input attribute go to the input.
 */
export function TextField({
  icon,
  fieldClassName,
  className,
  type = "text",
  ...rest
}: TextFieldProps) {
  return (
    <div className={classNames("answel-field", fieldClassName)}>
      {icon}
      <input type={type} className={classNames("answel-field-input", className)} {...rest} />
    </div>
  );
}

export interface TextareaProps extends ComponentPropsWithRef<"textarea"> {
  /** Grows with its content up to this many lines, then scrolls. Default 6. */
  maxRows?: number;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") {
    ref(value);
  } else if (ref) {
    (ref as { current: T | null }).current = value;
  }
}

/** Multi-line field that grows with its content. Class: answel-textarea. */
export function Textarea({
  maxRows = 6,
  rows = 1,
  className,
  ref,
  onInput,
  value,
  ...rest
}: TextareaProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);

  const resize = useCallback(() => {
    const element = innerRef.current;
    if (!element) return;
    const style = window.getComputedStyle(element);
    const lineHeight = parseFloat(style.lineHeight) || 20;
    const chrome =
      parseFloat(style.paddingTop) +
      parseFloat(style.paddingBottom) +
      parseFloat(style.borderTopWidth) +
      parseFloat(style.borderBottomWidth);
    element.style.height = "auto";
    const maxHeight = lineHeight * maxRows + (Number.isFinite(chrome) ? chrome : 0);
    element.style.height = `${Math.min(element.scrollHeight, maxHeight)}px`;
  }, [maxRows]);

  // Controlled value changes (cleared after sending, for instance)
  useLayoutEffect(() => {
    resize();
  }, [resize, value]);

  return (
    <textarea
      ref={(element) => {
        innerRef.current = element;
        assignRef(ref, element);
      }}
      rows={rows}
      value={value}
      className={classNames("answel-textarea", className)}
      onInput={(event) => {
        resize();
        onInput?.(event);
      }}
      {...rest}
    />
  );
}
