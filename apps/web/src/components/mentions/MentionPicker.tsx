"use client";

import { AtSign } from "lucide-react";
import type { MentionPickerState } from "./useMentionAutocomplete";

/** The member list that "@" opens above a note composer (#187). */
export function MentionPicker({
  picker,
  className = "",
}: {
  picker: MentionPickerState;
  className?: string;
}): React.JSX.Element | null {
  if (!picker.isOpen) {
    return null;
  }
  return (
    <div
      id={picker.listboxId}
      role="listbox"
      aria-label="Mention a teammate"
      data-testid="mention-picker"
      className={`absolute bottom-full left-0 z-20 mb-1 max-h-60 w-72 overflow-y-auto rounded-md border bg-background p-1 shadow-lg ${className}`}
    >
      {picker.options.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">No matching teammate</p>
      ) : (
        picker.options.map((option, index) => {
          const isActive = index === picker.activeIndex;
          return (
            <div
              key={option.userId}
              id={`${picker.listboxId}-option-${index}`}
              role="option"
              aria-selected={isActive}
              data-testid={`mention-option-${option.userId}`}
              // Keep the focus in the composer while picking with the mouse
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => picker.onHover(index)}
              onClick={() => picker.onSelect(option)}
              className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm ${
                isActive ? "bg-muted text-foreground" : "text-foreground"
              }`}
            >
              <AtSign className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" />
              <span className="truncate font-medium">{option.name}</span>
              {option.email && option.email !== option.name ? (
                <span className="truncate text-xs text-muted-foreground">{option.email}</span>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}

/** Accessibility attributes linking a composer field to its open picker. */
export function mentionFieldProps(picker: MentionPickerState | undefined): {
  "aria-autocomplete"?: "list";
  "aria-expanded"?: boolean;
  "aria-controls"?: string;
  "aria-activedescendant"?: string;
} {
  if (!picker) {
    return {};
  }
  const hasActiveOption = picker.isOpen && picker.options.length > 0;
  return {
    "aria-autocomplete": "list",
    "aria-expanded": picker.isOpen,
    ...(picker.isOpen ? { "aria-controls": picker.listboxId } : {}),
    ...(hasActiveOption
      ? { "aria-activedescendant": `${picker.listboxId}-option-${picker.activeIndex}` }
      : {}),
  };
}
