"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  collectMentionedUserIds,
  filterMentionCandidates,
  findActiveMentionQuery,
  getMentionName,
  insertMention,
  type MentionCandidate,
  type NoteMentionRef,
} from "@answel/types";
import type { Id } from "@answel/convex/dataModel";

/**
 * "@" mentions of teammates in an internal note composer (#187). Typing "@" opens a member picker
 * filtered by what follows; arrows move, Enter or Tab picks, Escape closes. The picked members
 * still named in the text are the note's mentions.
 */

export type MentionMember = {
  userId: Id<"users">;
  name?: string | null;
  email?: string | null;
};

export type MentionOption = MentionCandidate<Id<"users">>;

type MentionField = HTMLTextAreaElement | HTMLInputElement;

export interface MentionPickerState {
  isOpen: boolean;
  options: MentionOption[];
  activeIndex: number;
  listboxId: string;
  onSelect: (option: MentionOption) => void;
  onHover: (index: number) => void;
  onCaretChange: (caret: number | null) => void;
}

export interface UseMentionAutocompleteOptions {
  value: string;
  onChange: (value: string) => void;
  inputRef: React.RefObject<MentionField | null>;
  members: readonly MentionMember[] | undefined;
  /** Mentions are for internal notes only: off in a reply to the visitor */
  enabled: boolean;
  listboxId: string;
}

export interface UseMentionAutocompleteResult {
  picker: MentionPickerState;
  /** Handle a key in the field first; true when the picker used it */
  handleKeyDown: (event: React.KeyboardEvent) => boolean;
  /** The members to store on the note, from the text about to be sent */
  getMentionedUserIds: (text: string) => Id<"users">[];
  reset: () => void;
}

export function useMentionAutocomplete({
  value,
  onChange,
  inputRef,
  members,
  enabled,
  listboxId,
}: UseMentionAutocompleteOptions): UseMentionAutocompleteResult {
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissedStart, setDismissedStart] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [picked, setPicked] = useState<NoteMentionRef<Id<"users">>[]>([]);

  const candidates = useMemo<MentionOption[]>(
    () =>
      (members ?? [])
        .map((member) => ({
          userId: member.userId,
          name: getMentionName(member),
          email: member.email ?? undefined,
        }))
        .filter((member) => member.name),
    [members]
  );

  const active = enabled && caret !== null ? findActiveMentionQuery(value, caret) : null;
  const activeQuery = active?.query ?? null;
  const activeStart = active?.start ?? null;
  const isDismissed = activeStart !== null && activeStart === dismissedStart;
  const options = useMemo(
    () =>
      activeQuery !== null && !isDismissed ? filterMentionCandidates(candidates, activeQuery) : [],
    [activeQuery, candidates, isDismissed]
  );
  const isOpen = active !== null && !isDismissed;
  const safeActiveIndex = options.length > 0 ? Math.min(activeIndex, options.length - 1) : 0;

  // A new query starts from the first match
  useEffect(() => {
    setActiveIndex(0);
  }, [activeQuery, activeStart]);

  // Typing elsewhere forgets a closed picker, so the next "@" opens again
  useEffect(() => {
    if (dismissedStart !== null && activeStart !== dismissedStart) {
      setDismissedStart(null);
    }
  }, [activeStart, dismissedStart]);

  const onSelect = useCallback(
    (option: MentionOption) => {
      if (!active) {
        return;
      }
      const next = insertMention(value, active, option.name);
      onChange(next.text);
      setCaret(next.caret);
      setPicked((current) =>
        current.some((mention) => mention.userId === option.userId)
          ? current
          : [...current, { userId: option.userId, name: option.name }]
      );
      const field = inputRef.current;
      if (field) {
        window.requestAnimationFrame(() => {
          field.focus();
          field.setSelectionRange(next.caret, next.caret);
        });
      }
    },
    [active, inputRef, onChange, value]
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent): boolean => {
      if (!isOpen || event.nativeEvent.isComposing) {
        return false;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (options.length === 0) {
          return false;
        }
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((safeActiveIndex + step + options.length) % options.length);
        return true;
      }
      if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
        const option = options[safeActiveIndex];
        if (!option) {
          return false;
        }
        event.preventDefault();
        onSelect(option);
        return true;
      }
      if (event.key === "Escape") {
        // Prevented, so the page's Escape shortcut leaves the composer alone
        event.preventDefault();
        setDismissedStart(activeStart);
        return true;
      }
      return false;
    },
    [activeStart, isOpen, onSelect, options, safeActiveIndex]
  );

  const getMentionedUserIds = useCallback(
    (text: string) => (enabled ? collectMentionedUserIds(text, picked) : []),
    [enabled, picked]
  );

  const reset = useCallback(() => {
    setPicked([]);
    setDismissedStart(null);
    setCaret(null);
  }, []);

  return {
    picker: {
      isOpen,
      options,
      activeIndex: safeActiveIndex,
      listboxId,
      onSelect,
      onHover: setActiveIndex,
      onCaretChange: setCaret,
    },
    handleKeyDown,
    getMentionedUserIds,
    reset,
  };
}
