import { describe, expect, it } from "vitest";
import { FALLBACK_IMAGE_SRC, resolveImageSource, shouldBypassOptimization } from "./index";

describe("resolveImageSource", () => {
  it("uses the fallback for missing or empty image sources", () => {
    expect(resolveImageSource(undefined, "https://api.example.com")).toBe(
      FALLBACK_IMAGE_SRC,
    );
    expect(resolveImageSource("", "https://api.example.com")).toBe(
      FALLBACK_IMAGE_SRC,
    );
    expect(resolveImageSource("  ", "https://api.example.com")).toBe(
      FALLBACK_IMAGE_SRC,
    );
  });

  describe("editor media", () => {
    it("loads uploaded backend images directly without bypassing optimization for unrelated URLs", () => {
      expect(shouldBypassOptimization(
        "http://127.0.0.1:8000/media/visual-editor/image.png",
        "http://127.0.0.1:8000/",
      )).toBe(true);
      expect(shouldBypassOptimization(
        "https://other.example/media/visual-editor/image.png",
        "http://127.0.0.1:8000/",
      )).toBe(false);
    });
  });

  it("normalizes valid API media sources", () => {
    expect(
      resolveImageSource(
        "public-media/restaurant.jpg",
        "https://api.example.com/",
      ),
    ).toBe("https://api.example.com/media/restaurant.jpg");
  });
});
