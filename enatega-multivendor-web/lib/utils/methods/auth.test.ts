import { beforeEach, describe, expect, it } from "vitest";
import { APP_MODES } from "@/lib/mode/constants";
import { modeStorage } from "@/lib/mode/storage";
import { hasValidAuthToken, setAuthTokens } from "./auth";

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

describe("customer auth token", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: createLocalStorage(),
    });
  });

  it("accepts a token that has not expired", () => {
    setAuthTokens(
      { token: "valid-token", tokenExpiration: Date.now() + 60_000 },
      APP_MODES.MULTI,
    );

    expect(hasValidAuthToken(APP_MODES.MULTI)).toBe(true);
  });

  it("rejects an expired token even if it is still stored", () => {
    setAuthTokens(
      { token: "expired-token", tokenExpiration: Date.now() - 60_000 },
      APP_MODES.MULTI,
    );

    expect(hasValidAuthToken(APP_MODES.MULTI)).toBe(false);
    expect(modeStorage.get("token", APP_MODES.MULTI)).toBe("expired-token");
  });
});
