import * as Device from "expo-device";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { FlashMessageComponent } from "@/lib/ui/useable-components";
import { Platform } from "react-native";
import i18next from "i18next";

export const getNotificationPermissions = async () => {
  const settings = await Notifications.getPermissionsAsync();

  if (
    settings?.status === "granted" ||
    settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
  ) {
    return settings;
  }

  return Notifications.requestPermissionsAsync({
    ios: {
      allowProvisional: true,
      allowAlert: true,
      allowBadge: true,
      allowSound: true,
    },
  });
};

export const getNotificationToken = async (): Promise<string | null> => {
  if (Platform.OS === "web") return null;

  try {
    const permissions = await getNotificationPermissions();

    if (
      (permissions?.status === "granted" ||
        permissions.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) &&
      Device.isDevice
    ) {
      const token = await Notifications.getExpoPushTokenAsync({
        projectId: Constants.expoConfig?.extra?.eas.projectId,
      });
      return token.data;
    }

    return null;
  } catch (error) {
    console.warn("Unable to register for push notifications:", error);
    FlashMessageComponent({
      message: i18next.t("Push notifications could not be enabled. You can still sign in."),
    });
    return null;
  }
};
