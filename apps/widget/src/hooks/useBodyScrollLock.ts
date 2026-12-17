import { useEffect } from "react";

/**
 * Stops the host page from scrolling under the full-screen widget (mobile). The page's own
 * overflow values come back as soon as `active` turns false or the widget unmounts.
 */
export function useBodyScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof document === "undefined") return;
    const elements = [document.documentElement, document.body];
    const saved = elements.map((element) => ({
      element,
      value: element.style.getPropertyValue("overflow"),
      priority: element.style.getPropertyPriority("overflow"),
    }));
    for (const element of elements) {
      element.style.setProperty("overflow", "hidden", "important");
    }
    return () => {
      for (const { element, value, priority } of saved) {
        if (value) {
          element.style.setProperty("overflow", value, priority);
        } else {
          element.style.removeProperty("overflow");
        }
      }
    };
  }, [active]);
}
