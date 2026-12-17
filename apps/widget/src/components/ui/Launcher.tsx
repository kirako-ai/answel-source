import type { Ref } from "react";
import { MessageCircle } from "../../icons";
import { useT } from "../../i18n";

export interface LauncherProps {
  onClick: () => void;
  /** Unread messages; a pill shows it when above 0 (99+ beyond 99). */
  unreadCount: number;
  /** Custom launcher icon (`launcherIconUrl` of the messenger settings). */
  iconUrl?: string | null;
  /** Whether the window it opens is shown (aria-expanded). */
  expanded?: boolean;
  /** id of the window it opens (aria-controls). */
  controls?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Flat 56 px circle in the primary fill, no gradient or halo. Classes: answel-launcher,
 * answel-launcher-icon, answel-unread-badge; data-testid widget-launcher.
 */
export function Launcher({
  onClick,
  unreadCount,
  iconUrl,
  expanded = false,
  controls,
  ref,
}: LauncherProps) {
  const t = useT();
  const count = Math.max(0, unreadCount);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className="answel-launcher"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-controls={controls}
      data-testid="widget-launcher"
      aria-label={count > 0 ? t("launcher.openWithUnread", { count }) : t("launcher.open")}
    >
      {iconUrl ? <img src={iconUrl} alt="" className="answel-launcher-icon" /> : <MessageCircle />}
      {count > 0 && (
        <span className="answel-unread-badge" aria-hidden="true">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}
