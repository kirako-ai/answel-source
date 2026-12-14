import type { ReactNode } from "react";

/* One frame for every code sample on the page: title bar, body, optional footer. */
export function CodeWindow({
  title,
  icon,
  actions,
  footer,
  children,
  className = "",
}: {
  title?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`home-terminal flex min-w-0 flex-col ${className}`}>
      {(title || actions) && (
        <div className="flex min-h-11 items-center justify-between gap-2 border-b border-white/[0.07] px-4">
          <span className="flex min-w-0 items-center gap-2 font-mono text-[11.5px] text-white/55">
            {icon}
            <span className="truncate">{title}</span>
          </span>
          {actions}
        </div>
      )}
      <div className="min-w-0 flex-1 overflow-x-auto">{children}</div>
      {footer && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] px-4 py-3 font-mono text-[11px] text-white/55">
          {footer}
        </div>
      )}
    </div>
  );
}
