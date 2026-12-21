jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  removeItem: jest.fn(),
  setItem: jest.fn(),
}));

jest.mock("expo-secure-store", () => ({
  deleteItemAsync: jest.fn(),
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));

jest.mock("react-native", () => ({
  Platform: { OS: "web" },
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import {
  getStoreIdKey,
  getStoreTokenKey,
  migrateLegacyStoreSession,
  STORE_SERVER_MODES,
} from "@/lib/mode/store-mode";
import { STORE_ID, STORE_TOKEN } from "@/lib/utils/constants";
import {
  deleteSecureItem,
  getSecureItem,
  setSecureItem,
} from "./secure-storage";

describe("secure storage in browser", () => {
  const values = new Map<string, string>();
  const sessionStorage = {
    getItem: jest.fn((key: string) => values.get(key) ?? null),
    setItem: jest.fn((key: string, value: string) => values.set(key, value)),
    removeItem: jest.fn((key: string) => values.delete(key)),
  };

  beforeAll(() => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { sessionStorage },
    });
  });

  beforeEach(() => {
    values.clear();
    jest.clearAllMocks();
    jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
  });

  it("uses tab-scoped storage without calling the native SecureStore module", async () => {
    await setSecureItem("store-token", "token-value");

    await expect(getSecureItem("store-token")).resolves.toBe("token-value");
    await deleteSecureItem("store-token");
    await expect(getSecureItem("store-token")).resolves.toBeNull();

    expect(sessionStorage.setItem).toHaveBeenCalledWith(
      "@enatega/store/session/store-token",
      "token-value",
    );
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it("migrates a legacy store session in browser storage", async () => {
    values.set("@enatega/store/session/" + STORE_TOKEN, "legacy-token");
    values.set("@enatega/store/session/" + STORE_ID, "legacy-store");

    await migrateLegacyStoreSession();

    expect(
      values.get(
        "@enatega/store/session/" +
          getStoreTokenKey(STORE_SERVER_MODES.MULTI),
      ),
    ).toBe("legacy-token");
    expect(
      values.get(
        "@enatega/store/session/" + getStoreIdKey(STORE_SERVER_MODES.MULTI),
      ),
    ).toBe("legacy-store");
    expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });
});
