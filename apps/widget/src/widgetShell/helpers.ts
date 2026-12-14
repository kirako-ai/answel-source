import type { MainTab } from "../hooks/useWidgetTabVisibility";
import type { TicketFormData, WidgetTabHeader } from "./types";

export function normalizeTicketFormData(formData: Record<string, unknown>): TicketFormData {
  const normalized: TicketFormData = {};
  for (const [key, value] of Object.entries(formData)) {
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      value === null
    ) {
      normalized[key] = value;
      continue;
    }

    if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
      normalized[key] = value;
      continue;
    }

    normalized[key] = null;
  }
  return normalized;
}

export function resolveWidgetActiveTab(
  activeTab: MainTab,
  fallbackTab: MainTab,
  isTabVisible: (tab: MainTab) => boolean
): MainTab {
  return isTabVisible(activeTab) ? activeTab : fallbackTab;
}

export function getWidgetTabHeader(activeTab: MainTab): WidgetTabHeader {
  switch (activeTab) {
    case "home":
      return { titleKey: "tab.home.title", showNew: false };
    case "messages":
      return { titleKey: "tab.messages.title", showNew: true };
    case "help":
      return { titleKey: "tab.help.title", showNew: false };
    case "tours":
      return { titleKey: "tab.tours.title", showNew: false };
    case "tasks":
      return { titleKey: "tab.tasks.title", showNew: false };
    case "tickets":
      return { titleKey: "tab.tickets.title", showNew: false };
    default:
      return { titleKey: "tab.home.title", showNew: false };
  }
}
