import { useEffect } from "react";

/**
 * Reserves the height of a fixed-position element at the top of the host page,
 * by adding it to the `padding-top` of `document.body`. The widget lives in a
 * shadow DOM and cannot push the page content with its own layout.
 *
 * The page's own inline `padding-top` is saved and restored on cleanup. The
 * reserved height follows the element's real height (text wrapping, window
 * width) and the page's computed padding (media queries).
 */
export function useReserveBodySpace(element: HTMLElement | null) {
  useEffect(() => {
    if (!element || typeof document === "undefined") return;
    const body = document.body;
    if (!body) return;

    const originalValue = body.style.getPropertyValue("padding-top");
    const originalPriority = body.style.getPropertyPriority("padding-top");

    const restore = () => {
      if (originalValue) {
        body.style.setProperty("padding-top", originalValue, originalPriority);
      } else {
        body.style.removeProperty("padding-top");
      }
    };

    const apply = () => {
      // Read the page's own padding without our previous addition.
      restore();
      const basePadding = parseFloat(window.getComputedStyle(body).paddingTop) || 0;
      const height = element.offsetHeight;
      if (height <= 0) return;
      body.style.setProperty("padding-top", `${basePadding + height}px`, "important");
    };

    apply();

    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(apply) : null;
    observer?.observe(element);
    window.addEventListener("resize", apply);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", apply);
      restore();
    };
  }, [element]);
}
