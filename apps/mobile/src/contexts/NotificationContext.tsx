import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import * as Notifications from "expo-notifications";
import * as Application from "expo-application";
import { Platform } from "react-native";
import { useAuth } from "./AuthContext";
import { getErrorMessage } from "../utils/errorMessage";
import { toApnsEnvironment, type ApnsEnvironment } from "../utils/apnsEnvironment";
import { router, usePathname } from "expo-router";
import { useNotificationRegistrationConvex } from "../hooks/convex/useNotificationRegistrationConvex";
import {
  getActiveConversationIdFromPath,
  getConversationIdFromPayload,
  getNotificationNavigationTarget,
  shouldSuppressForegroundNotification,
} from "../utils/notificationRouting";

interface NotificationContextType {
  devicePushToken: string | null;
  notification: Notifications.Notification | null;
  registrationStatus:
    | "idle"
    | "starting"
    | "permission_denied"
    | "token_received"
    | "registered"
    | "error";
  lastError: string | null;
}

const NotificationContext = createContext<NotificationContextType>({
  devicePushToken: null,
  notification: null,
  registrationStatus: "idle",
  lastError: null,
});

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [devicePushToken, setDevicePushToken] = useState<string | null>(null);
  const [notification, setNotification] = useState<Notifications.Notification | null>(null);
  const [registrationStatus, setRegistrationStatus] =
    useState<NotificationContextType["registrationStatus"]>("idle");
  const [lastError, setLastError] = useState<string | null>(null);
  const notificationListener = useRef<Notifications.Subscription>(null);
  const responseListener = useRef<Notifications.Subscription>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const pathname = usePathname();

  const { user, isAuthenticated } = useAuth();
  const { registerPushToken: registerToken } = useNotificationRegistrationConvex();

  useEffect(() => {
    activeConversationIdRef.current = getActiveConversationIdFromPath(pathname);
  }, [pathname]);

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async (incomingNotification) => {
        const payload = incomingNotification.request.content.data as
          | Record<string, unknown>
          | undefined;
        const shouldSuppress = shouldSuppressForegroundNotification({
          payload,
          activeConversationId: activeConversationIdRef.current,
        });

        return {
          shouldShowAlert: !shouldSuppress,
          shouldPlaySound: !shouldSuppress,
          shouldSetBadge: true,
          shouldShowBanner: !shouldSuppress,
          shouldShowList: !shouldSuppress,
        };
      },
    });
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user) return;
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    const authenticatedUserId = user._id;
    const platform: "ios" | "android" = Platform.OS;

    async function registerForPushNotifications() {
      setRegistrationStatus("starting");
      setLastError(null);

      if (platform === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "default",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#792cd4",
        });
      }

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== "granted") {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== "granted") {
        console.log("Push notification permission not granted");
        setRegistrationStatus("permission_denied");
        return;
      }

      try {
        const tokenData = await Notifications.getDevicePushTokenAsync();
        const token = typeof tokenData.data === "string" ? tokenData.data.trim() : "";

        if (!token) {
          throw new Error("Received an empty native device push token");
        }

        setDevicePushToken(token);
        setRegistrationStatus("token_received");

        // Development builds get sandbox APNs tokens, store builds production ones: tell the
        // backend which APNs host to use.
        let apnsEnvironment: ApnsEnvironment | undefined;
        if (platform === "ios") {
          try {
            apnsEnvironment = toApnsEnvironment(
              await Application.getIosPushNotificationServiceEnvironmentAsync()
            );
          } catch {
            apnsEnvironment = undefined;
          }
        }

        await registerToken({
          token,
          userId: authenticatedUserId,
          platform,
          provider: platform === "ios" ? "apns" : "fcm",
          ...(apnsEnvironment ? { apnsEnvironment } : {}),
        });
        console.log("Native push token registered for user", authenticatedUserId);
        setRegistrationStatus("registered");
      } catch (error) {
        console.error("Failed to register push notifications:", error);
        setRegistrationStatus("error");
        setLastError(getErrorMessage(error, "Failed to register for push notifications"));
      }
    }

    registerForPushNotifications();

    notificationListener.current = Notifications.addNotificationReceivedListener(
      (notification: Notifications.Notification) => {
        const data = notification.request.content.data as Record<string, unknown> | undefined;
        const conversationId = getConversationIdFromPayload(data);
        if (
          conversationId &&
          activeConversationIdRef.current &&
          activeConversationIdRef.current === conversationId
        ) {
          return;
        }
        setNotification(notification);
      }
    );

    responseListener.current = Notifications.addNotificationResponseReceivedListener(
      (response: Notifications.NotificationResponse) => {
        const data = response.notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        const target = getNotificationNavigationTarget(data);
        if (target) {
          router.push(target);
        }
      }
    );

    return () => {
      if (notificationListener.current?.remove) {
        notificationListener.current.remove();
      }
      if (responseListener.current?.remove) {
        responseListener.current.remove();
      }
    };
  }, [isAuthenticated, user, registerToken]);

  return (
    <NotificationContext.Provider
      value={{ devicePushToken, notification, registrationStatus, lastError }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
