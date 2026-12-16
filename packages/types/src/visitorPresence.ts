/**
 * A visitor is considered online while their last heartbeat or session activity is more recent
 * than this threshold. Shared between Convex and the web app so views can re-evaluate presence
 * locally as wall-clock time passes (Convex queries do not re-run on `Date.now()`).
 */
export const VISITOR_ONLINE_THRESHOLD_MS = 2 * 60 * 1000; // 2 minutes

export function isVisitorOnline(lastSeenAt?: number, now = Date.now()): boolean {
  if (typeof lastSeenAt !== "number" || !Number.isFinite(lastSeenAt)) {
    return false;
  }
  return now - lastSeenAt < VISITOR_ONLINE_THRESHOLD_MS;
}
