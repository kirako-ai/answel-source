import { createError } from "../utils/errors";
import type { SeriesEntryTrigger } from "./contracts";

/** Automatic events the widget and the SDKs send (`events.trackAutoEvent`, `events.trackBatch`). */
export const SERIES_AUTO_EVENT_NAMES = [
  "page_view",
  "screen_view",
  "session_start",
  "session_end",
] as const;

/** Contact fields whose change raises `visitor_state_changed` (`collectStateChanges`). */
export const SERIES_CONTACT_FIELDS = ["email", "name", "externalUserId"] as const;

export const MAX_SERIES_ENTRY_TRIGGERS = 20;
const MAX_TRIGGER_TEXT_LENGTH = 200;

function cleanText(value: string | undefined, field: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_TRIGGER_TEXT_LENGTH) {
    throw createError(
      "INVALID_INPUT",
      `Entry trigger ${field} is longer than ${MAX_TRIGGER_TEXT_LENGTH} characters`
    );
  }
  return trimmed === "" ? undefined : trimmed;
}

/**
 * Trims the entry triggers sent by the editor and refuses the ones the runtime can never match:
 * an unknown automatic event, an attribute change without attribute, a contact field that is not
 * tracked. An empty event name still means "any event", an empty from/to value "any value".
 * Texts are trimmed.
 */
export function normalizeSeriesEntryTriggers(
  triggers: SeriesEntryTrigger[] | undefined
): SeriesEntryTrigger[] | undefined {
  if (triggers === undefined) {
    return undefined;
  }
  if (triggers.length > MAX_SERIES_ENTRY_TRIGGERS) {
    throw createError(
      "INVALID_INPUT",
      `A series accepts at most ${MAX_SERIES_ENTRY_TRIGGERS} entry triggers`
    );
  }

  return triggers.map((trigger, index) => {
    const position = `Entry trigger ${index + 1}`;
    if (trigger.source === "event" || trigger.source === "auto_event") {
      const eventName = cleanText(trigger.eventName, "event name");
      if (
        trigger.source === "auto_event" &&
        eventName !== undefined &&
        !(SERIES_AUTO_EVENT_NAMES as readonly string[]).includes(eventName)
      ) {
        throw createError("INVALID_INPUT", `${position}: unknown automatic event "${eventName}"`);
      }
      return { source: trigger.source, ...(eventName !== undefined && { eventName }) };
    }

    const attributeKey = cleanText(trigger.attributeKey, "attribute");
    if (attributeKey === undefined) {
      throw createError(
        "INVALID_INPUT",
        trigger.source === "visitor_state_changed"
          ? `${position}: choose the contact field that changes`
          : `${position}: enter the attribute that changes`
      );
    }
    if (
      trigger.source === "visitor_state_changed" &&
      !(SERIES_CONTACT_FIELDS as readonly string[]).includes(attributeKey)
    ) {
      throw createError("INVALID_INPUT", `${position}: unknown contact field "${attributeKey}"`);
    }
    const fromValue = cleanText(trigger.fromValue, "from value");
    const toValue = cleanText(trigger.toValue, "to value");
    return {
      source: trigger.source,
      attributeKey,
      ...(fromValue !== undefined && { fromValue }),
      ...(toValue !== undefined && { toValue }),
    };
  });
}
