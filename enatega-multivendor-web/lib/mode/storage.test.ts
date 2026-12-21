import { beforeEach, describe, expect, it } from "vitest";
import { APP_MODES, APP_MODE_STORAGE_KEY } from "./constants";
import { getModeStorageKey, migrateLegacyMultivendorStorage, modeStorage } from "./storage";

const createLocalStorage = (): Storage => {
  const entries = new Map<string, string>();

  return {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => Array.from(entries.keys())[index] ?? null,
    removeItem: (key) => entries.delete(key),
    setItem: (key, value) => entries.set(key, String(value)),
  };
};

describe("mode storage", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: createLocalStorage(),
    });
  });
  it("isolates customer state", () => {
    modeStorage.set("token", "multi", APP_MODES.MULTI);
    modeStorage.set("token", "single", APP_MODES.SINGLE);
    expect(modeStorage.get("token", APP_MODES.MULTI)).toBe("multi");
    expect(modeStorage.get("token", APP_MODES.SINGLE)).toBe("single");
  });
  it("keeps global preferences shared", () => expect(getModeStorageKey(APP_MODE_STORAGE_KEY, APP_MODES.SINGLE)).toBe(APP_MODE_STORAGE_KEY));
  it("copies legacy state into multi without deleting it", () => {
    window.localStorage.setItem("cartItems", "[]");
    migrateLegacyMultivendorStorage();
    expect(modeStorage.get("cartItems", APP_MODES.MULTI)).toBe("[]");
    expect(window.localStorage.getItem("cartItems")).toBe("[]");
  });
});
