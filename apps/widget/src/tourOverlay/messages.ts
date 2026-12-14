import type { Translate } from "../i18n";
import type { TourStep } from "./types";

export function getBlockedReasonMessage(
  reason: string | null | undefined,
  t: Translate
): string | null {
  switch (reason) {
    case "mode_mismatch":
      return t("tour.hint.modeMismatch");
    case "element_click_required":
      return t("tour.hint.clickElement");
    case "field_fill_required":
    case "field_fill_invalid":
      return t("tour.hint.fillField");
    case "route_mismatch":
      return t("tour.hint.routeMismatch");
    case "checkpoint_invalid_route":
      return t("tour.hint.invalidRoute");
    case "selector_missing":
      return t("tour.hint.selectorMissing");
    default:
      return null;
  }
}

export function getAdvanceGuidance(step: TourStep | undefined, t: Translate): string | null {
  if (!step) return null;
  const mode = step.advanceOn ?? "click";
  if (mode === "elementClick") {
    return t("tour.hint.clickElement");
  }
  if (mode === "fieldFill") {
    return t("tour.hint.fillField");
  }
  return null;
}
