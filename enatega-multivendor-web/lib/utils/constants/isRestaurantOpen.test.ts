import { afterEach, describe, expect, it, vi } from "vitest";
import { isRestaurantOpen } from "./isRestaurantOpen";

afterEach(() => vi.useRealTimers());

describe("isRestaurantOpen", () => {
  it("uses Costa Rica time and recognizes full weekday names", () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-12-18T15:00:00Z"));
    const openingTimes = [
      { day: "Friday", times: [{ startTime: ["09", "00"], endTime: ["21", "00"] }] },
    ];
    expect(isRestaurantOpen({ openingTimes, isAvailable: true })).toBe(true);
    expect(isRestaurantOpen({ openingTimes, isAvailable: false })).toBe(false);
    expect(isRestaurantOpen({ openingTimes, isActive: false })).toBe(false);
  });

  it("handles overnight hours and closes at the end time", () => {
    const openingTimes = [
      { day: "THU", times: [{ startTime: ["22", "00"], endTime: ["02", "00"] }] },
    ];
    vi.useFakeTimers().setSystemTime(new Date("2026-12-18T07:30:00Z"));
    expect(isRestaurantOpen({ openingTimes })).toBe(true);
    vi.setSystemTime(new Date("2026-12-18T08:00:00Z"));
    expect(isRestaurantOpen({ openingTimes })).toBe(false);
  });

  it("treats missing or invalid hours as closed", () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-12-18T15:00:00Z"));
    expect(isRestaurantOpen({ openingTimes: [] })).toBe(false);
    expect(isRestaurantOpen({
      openingTimes: [{ day: "FRI", times: [{ startTime: ["", "00"], endTime: ["25", "00"] }] }],
    })).toBe(false);
  });

  it("uses a manual override until it expires without opening inactive restaurants", () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-12-18T15:00:00Z"));
    const state = { openingTimes: [], openingOverride: true, openingOverrideUntil: "2026-12-18T15:05:00Z" };
    expect(isRestaurantOpen(state)).toBe(true);
    expect(isRestaurantOpen({ ...state, isActive: false })).toBe(false);
    vi.setSystemTime(new Date("2026-12-18T15:05:00Z"));
    expect(isRestaurantOpen(state)).toBe(false);
    expect(isRestaurantOpen({ openingTimes: [], openingOverride: true })).toBe(true);
  });
});
