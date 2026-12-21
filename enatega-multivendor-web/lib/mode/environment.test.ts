import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_MODES } from "./constants";
import { getModeEnvironment } from "./environment";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("mode environment endpoints", () => {
  it("uses the multivendor endpoints as single-vendor defaults when unset", () => {
    vi.stubEnv("NEXT_PUBLIC_SERVER_URL", "http://localhost:8000/");
    vi.stubEnv("NEXT_PUBLIC_WS_SERVER_URL", "ws://localhost:8000/");
    vi.stubEnv("NEXT_PUBLIC_SINGLE_VENDOR_SERVER_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SINGLE_VENDOR_WS_SERVER_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SINGLE_VENDOR_REST_URL", "");

    expect(getModeEnvironment(APP_MODES.SINGLE)).toMatchObject({
      graphqlUrl: "http://localhost:8000/graphql",
      websocketUrl: "ws://localhost:8000/graphql",
      restUrl: "http://localhost:8000/",
    });
  });

  it("keeps explicitly configured single-vendor endpoints isolated", () => {
    vi.stubEnv("NEXT_PUBLIC_SERVER_URL", "http://localhost:8000/");
    vi.stubEnv("NEXT_PUBLIC_WS_SERVER_URL", "ws://localhost:8000/");
    vi.stubEnv(
      "NEXT_PUBLIC_SINGLE_VENDOR_SERVER_URL",
      "https://single.example.com/",
    );
    vi.stubEnv(
      "NEXT_PUBLIC_SINGLE_VENDOR_WS_SERVER_URL",
      "wss://single.example.com/",
    );
    vi.stubEnv(
      "NEXT_PUBLIC_SINGLE_VENDOR_REST_URL",
      "https://media.example.com/",
    );

    expect(getModeEnvironment(APP_MODES.SINGLE)).toMatchObject({
      graphqlUrl: "https://single.example.com/graphql",
      websocketUrl: "wss://single.example.com/graphql",
      restUrl: "https://media.example.com/",
    });
  });
});
