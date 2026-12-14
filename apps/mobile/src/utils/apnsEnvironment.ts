export type ApnsEnvironment = "sandbox" | "production";

/**
 * Maps the APNs environment of the iOS build (`aps-environment` of the embedded provisioning
 * profile, from expo-application) to the APNs host the backend must use for this token.
 * `null` (simulator, or a store build without an embedded profile) lets the backend choose.
 */
export function toApnsEnvironment(
  serviceEnvironment: "development" | "production" | null | undefined
): ApnsEnvironment | undefined {
  if (serviceEnvironment === "development") {
    return "sandbox";
  }
  if (serviceEnvironment === "production") {
    return "production";
  }
  return undefined;
}
