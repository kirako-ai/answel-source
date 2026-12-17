import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { classNames } from "./classNames";

export interface TabBarItem<T extends string> {
  id: T;
  /** Visible label, which is also the button's accessible name. */
  label: string;
  /** Tooltip. */
  title?: string;
  icon: ReactNode;
  /** Count pill (unread, available); hidden at 0. */
  count?: number;
}

export interface TabBarProps<T extends string> {
  items: Array<TabBarItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
}

/**
 * Bottom tab bar: equal columns, active tab in the text color with a bar on the top border, count
 * pill in the primary fill. Classes: answel-bottom-nav, answel-nav-item, answel-nav-item-active,
 * answel-nav-item-label, answel-nav-badge.
 */
export function TabBar<T extends string>({ items, activeId, onChange }: TabBarProps<T>) {
  const t = useT();
  return (
    <nav className="answel-bottom-nav" aria-label={t("tab.navLabel")}>
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={classNames("answel-nav-item", isActive && "answel-nav-item-active")}
            title={item.title}
            aria-current={isActive ? "page" : undefined}
          >
            {item.icon}
            <span className="answel-nav-item-label">{item.label}</span>
            {item.count !== undefined && item.count > 0 && (
              <span className="answel-nav-badge">{item.count > 99 ? "99+" : item.count}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
