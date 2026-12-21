import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TaxiMapStep from "./TaxiMapStep";

const nearby = vi.hoisted(() =>
  vi.fn(() => ({ taxis: [], hasLoaded: true, hasError: false })),
);

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/lib/hooks/taxi/useTaxiData", () => ({
  useTaxiConfiguration: () => null,
  useTaxiNearby: nearby,
}));
vi.mock("./TaxiMap", () => ({ default: () => null }));
vi.mock("@/lib/ui/useable-components/button", () => ({
  default: () => null,
}));

afterEach(() => {
  cleanup();
  nearby.mockClear();
});

it("shows only taxis matching the default shared-ride request", () => {
  render(
    <TaxiMapStep
      center={{ lat: 8.63, lng: -83.16 }}
      user={null}
      locationStatus="granted"
      onRetryLocation={vi.fn()}
      onRequest={vi.fn()}
    />,
  );

  expect(nearby).toHaveBeenCalledWith(
    { lat: 8.63, lng: -83.16 },
    true,
    {
      passengers: 1,
      vehicleTypeId: "",
      wheelchairAccessible: false,
      rideMode: "SHARED",
    },
  );
});
