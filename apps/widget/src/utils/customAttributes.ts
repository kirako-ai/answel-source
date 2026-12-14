import type { UserIdentification } from "../main";

/**
 * Builds a customAttributes patch from `user`, preserving explicit `null` values (which remove
 * keys on the backend) and omitting `undefined` values (absent values keep existing keys).
 * Returns `undefined` when there are no attributes to send.
 */
export function buildCustomAttributesPatch(
  user: Pick<UserIdentification, "company" | "customAttributes"> | undefined
): Record<string, unknown> | undefined {
  if (!user) return undefined;

  const patch: Record<string, unknown> = {};
  if (user.company) {
    patch.company = user.company;
  }

  if (user.customAttributes) {
    for (const [key, value] of Object.entries(user.customAttributes)) {
      if (value !== undefined) {
        patch[key] = value;
      }
    }
  }

  return Object.keys(patch).length > 0 ? patch : undefined;
}

/**
 * Merges incoming custom attributes into an existing map: omitted or `undefined` keys keep their
 * values, non-null values overwrite, and explicit `null` values remove keys.
 */
export function mergeWidgetCustomAttributes(
  current: Record<string, unknown> | undefined,
  patch: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!patch) return current;

  const merged: Record<string, unknown> = { ...(current ?? {}) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null) {
      delete merged[key];
    } else {
      merged[key] = value;
    }
  }

  return Object.keys(merged).length > 0 ? merged : undefined;
}
