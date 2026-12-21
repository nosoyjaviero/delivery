import { getNotificationToken } from "./permission";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { FlashMessageComponent } from "@/lib/ui/useable-components";

jest.mock("react-native", () => ({ Platform: { OS: "web" } }));
jest.mock("expo-device", () => ({ isDevice: true }));
jest.mock("expo-constants", () => ({ expoConfig: { extra: { eas: {} } } }));
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
}));
jest.mock("@/lib/ui/useable-components", () => ({
  FlashMessageComponent: jest.fn(),
}));

it("does not request an Expo push token or notification permission on the web", async () => {
  await expect(getNotificationToken()).resolves.toBeNull();
  expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled();
  expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
});

it("allows login to continue if native push registration fails", async () => {
  const originalOS = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  jest.mocked(Notifications.getPermissionsAsync).mockRejectedValueOnce(new Error("unavailable"));
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await expect(getNotificationToken()).resolves.toBeNull();
    expect(FlashMessageComponent).toHaveBeenCalled();
  } finally {
    Object.defineProperty(Platform, "OS", { value: originalOS, configurable: true });
    warn.mockRestore();
  }
});
