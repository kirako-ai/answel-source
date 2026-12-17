import type { ComponentPropsWithRef, ReactNode } from "react";
import { ChevronRight } from "../../icons";
import { classNames } from "./classNames";

export interface CardProps extends ComponentPropsWithRef<"div"> {
  /** 14 px inner padding; leave it off for a card of rows. */
  padded?: boolean;
}

/** Bordered surface, radius 12. Classes: answel-card, answel-card-padded. */
export function Card({ padded = false, className, ...rest }: CardProps) {
  return (
    <div
      className={classNames("answel-card", padded && "answel-card-padded", className)}
      {...rest}
    />
  );
}

export interface RowProps {
  title: ReactNode;
  /** Second line under the title, muted. */
  description?: ReactNode;
  /** Render the description as a mono caps label (counts, dates). */
  descriptionAsLabel?: boolean;
  /** Before the text: an Avatar, a tile (<span className="answel-tile"><Zap /></span>), an icon. */
  leading?: ReactNode;
  /** After the text: a time (<span className="answel-label">14:20</span>), a badge. */
  trailing?: ReactNode;
  /** Chevron at the end, for rows that open something. */
  chevron?: boolean;
  /** Makes the row a button. */
  onClick?: () => void;
  /** Disables the button row (an item not available here). */
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  "data-testid"?: string;
}

/**
 * List row inside a Card; consecutive rows are separated by a 1 px border. A button when
 * `onClick` is given, a div otherwise. Classes: answel-row, answel-row-body, answel-row-title,
 * answel-row-description, answel-row-chevron.
 */
export function Row({
  title,
  description,
  descriptionAsLabel = false,
  leading,
  trailing,
  chevron = false,
  onClick,
  disabled,
  className,
  ...rest
}: RowProps) {
  const content = (
    <>
      {leading}
      <span className="answel-row-body">
        <span className="answel-row-title">{title}</span>
        {description !== undefined && description !== null && (
          <span
            className={classNames("answel-row-description", descriptionAsLabel && "answel-label")}
          >
            {description}
          </span>
        )}
      </span>
      {trailing}
      {chevron && <ChevronRight className="answel-row-chevron" size={16} />}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={classNames("answel-row", className)}
        onClick={onClick}
        disabled={disabled}
        {...rest}
      >
        {content}
      </button>
    );
  }
  return (
    <div className={classNames("answel-row", className)} {...rest}>
      {content}
    </div>
  );
}
