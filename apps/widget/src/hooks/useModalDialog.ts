import { useEffect, useRef, type RefObject } from "react";
import { getDeepActiveElement, isFocusInside, isFocusLost, trapTabKey } from "../utils/focus";

interface ModalDialogOptions {
  /** The dialog is shown. */
  active: boolean;
  /** Escape closes the dialog; without it, Escape is left to the widget. */
  onEscape?: () => void;
  /** Keeps Tab inside the dialog (aria-modal dialogs). */
  trapFocus?: boolean;
}

/**
 * Keyboard behavior of a dialog over the page (outbound post, large survey, tour step): focus
 * moves to the dialog when it opens and back where it was when it closes, Escape closes it, Tab
 * stays inside when it is modal. The dialog element needs tabIndex={-1}.
 *
 * Escape is caught in the capture phase and marked handled (preventDefault), so the widget
 * window, which listens later, does not close as well: the dialog on top closes first.
 */
export function useModalDialog(
  ref: RefObject<HTMLElement | null>,
  { active, onEscape, trapFocus = false }: ModalDialogOptions
): void {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const previous = getDeepActiveElement();
    const dialog = ref.current;
    if (dialog && !isFocusInside(dialog)) {
      dialog.focus({ preventScroll: true });
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const element = ref.current;
      if (!element || event.defaultPrevented) return;
      if (event.key === "Escape" && onEscapeRef.current) {
        event.preventDefault();
        onEscapeRef.current();
      } else if (trapFocus) {
        trapTabKey(event, element);
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      const shouldRestore = isFocusLost() || isFocusInside(dialog);
      if (
        shouldRestore &&
        previous instanceof HTMLElement &&
        previous.isConnected &&
        previous !== document.body
      ) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [active, ref, trapFocus]);
}
