import type { ReactNode } from "react";
import { ChevronLeft, X } from "../../icons";
import { useT } from "../../i18n";
import { IconButton } from "./Button";
import { ClientLogo } from "./ClientLogo";
import { classNames } from "./classNames";

export interface HeaderStatus {
  text: ReactNode;
  /** online: green dot; offline: muted dot. */
  tone?: "online" | "offline";
}

export interface HeaderProps {
  title: ReactNode;
  /** Line under the title, with a dot: reply time, offline notice. */
  status?: HeaderStatus | null;
  /** Client logo (`logo` of the messenger settings) and name for the initial; none when both are empty. */
  logo?: { url?: string | null; name?: string | null } | null;
  /** Shows a back button. */
  onBack?: () => void;
  /** data-testid of the back button. */
  backTestId?: string;
  /** Shows a close button. */
  onClose?: () => void;
  /** data-testid of the close button. */
  closeTestId?: string;
  /** Icon buttons before the close button (<IconButton />). */
  actions?: ReactNode;
  className?: string;
}

/**
 * Screen header: back, client logo, title and status line, actions, close. Neutral surface with a
 * bottom border, no colored band. Classes: answel-header, answel-header-text, answel-header-title,
 * answel-header-status, answel-header-actions; the back and close buttons keep answel-back and
 * answel-close, which the end-to-end tests use.
 */
export function Header({
  title,
  status,
  logo,
  onBack,
  backTestId,
  onClose,
  closeTestId,
  actions,
  className,
}: HeaderProps) {
  const t = useT();
  return (
    <div className={classNames("answel-header", className)}>
      {onBack && (
        <IconButton
          className="answel-back"
          label={t("header.back")}
          icon={<ChevronLeft />}
          onClick={onBack}
          data-testid={backTestId}
        />
      )}
      {logo && <ClientLogo logoUrl={logo.url} name={logo.name} />}
      <div className="answel-header-text">
        <span className="answel-header-title">{title}</span>
        {status && (
          <span className="answel-header-status">
            <span
              className={classNames(
                "answel-status-dot",
                status.tone === "offline" && "answel-status-dot-offline"
              )}
              aria-hidden="true"
            />
            {status.text}
          </span>
        )}
      </div>
      {(actions || onClose) && (
        <div className="answel-header-actions">
          {actions}
          {onClose && (
            <IconButton
              className="answel-close"
              label={t("header.close")}
              icon={<X />}
              onClick={onClose}
              data-testid={closeTestId}
            />
          )}
        </div>
      )}
    </div>
  );
}
