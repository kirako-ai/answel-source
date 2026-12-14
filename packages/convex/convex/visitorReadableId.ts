import { formatReadableVisitorId as formatSharedReadableVisitorId } from "@answel/types";
import type { Id } from "./_generated/dataModel";

export function formatReadableVisitorId(visitorId: Id<"visitors"> | string): string {
  return formatSharedReadableVisitorId(String(visitorId));
}
