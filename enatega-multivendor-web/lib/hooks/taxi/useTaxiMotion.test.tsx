import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useTaxiMotion } from "./useTaxiMotion";
import type { TaxiTrip } from "@/lib/utils/taxi";

it("updates speed only for new location samples and resets for another trip", () => {
  const trip = {
    id: "one",
    driver: { latitude: 8.63, longitude: -83.16, locationUpdatedAt: "2026-01-01T10:00:00Z" },
  } as TaxiTrip;
  const { result, rerender } = renderHook(({ value }) => useTaxiMotion(value), {
    initialProps: { value: trip },
  });
  expect(result.current).toBeNull();
  rerender({ value: {
    ...trip, driver: { ...trip.driver!, latitude: 8.631, locationUpdatedAt: "2026-01-01T10:00:10Z" },
  } });
  expect(result.current?.speedKmh).toBeGreaterThan(39);
  expect(result.current?.speedKmh).toBeLessThan(41);
  rerender({ value: {
    ...trip, driver: { ...trip.driver!, latitude: 8.631, locationUpdatedAt: "2026-01-01T10:01:10Z" },
  } });
  expect(result.current?.speedKmh).toBe(0);
  rerender({ value: { ...trip, id: "two" } });
  expect(result.current).toBeNull();
});
