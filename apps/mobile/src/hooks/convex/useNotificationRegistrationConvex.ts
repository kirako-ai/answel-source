import type { Id } from "@answel/convex/dataModel";
import { makeFunctionReference } from "convex/server";
import { useMobileMutation } from "../../lib/convex/hooks";

type RegisterPushTokenArgs = {
  token: string;
  userId: Id<"users">;
  platform: "ios" | "android";
  provider?: "fcm" | "apns";
  apnsEnvironment?: "sandbox" | "production";
};

const REGISTER_PUSH_TOKEN_MUTATION_REF = makeFunctionReference<
  "mutation",
  RegisterPushTokenArgs,
  Id<"pushTokens">
>("pushTokens:register");

export function useNotificationRegistrationConvex() {
  return {
    registerPushToken: useMobileMutation(REGISTER_PUSH_TOKEN_MUTATION_REF),
  };
}
