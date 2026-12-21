import { ApolloError } from "@apollo/client";
import { GraphQLError } from "graphql";
import { describe, expect, it } from "vitest";
import {
  buildQuoteDisplay,
  clampPassengers,
  estimateEtaMinutes,
  formatColones,
  formatCountdown,
  formatDistance,
  formatEta,
  getDriverProgress,
  getTaxiErrorInfo,
  haversineKm,
  measureTaxiSpeedKmh,
  secondsUntil,
  type TaxiQuote,
  type TaxiTrip,
} from "./index";

const quote: TaxiQuote = {
  farePerPassenger: 1500,
  totalFare: 3000,
  passengers: 2,
  source: "ROUTE",
  isEstimated: false,
  originPlace: "Centro de Golfito",
  destinationPlace: "La Mona",
  distanceKm: 7.26,
  currency: "CRC",
  commission: 0,
};

describe("taxi geo helpers", () => {
  it("measures movement between timestamped positions and rejects unreliable samples", () => {
    const first = { position: { lat: 8.63, lng: -83.16 }, timestamp: 0 };
    const second = { position: { lat: 8.631, lng: -83.16 }, timestamp: 10_000 };
    expect(measureTaxiSpeedKmh(first, second)).toBeGreaterThan(39);
    expect(measureTaxiSpeedKmh(first, second)).toBeLessThan(41);
    expect(measureTaxiSpeedKmh(first, { ...second, timestamp: 5_000 })).toBeNull();
    expect(measureTaxiSpeedKmh(first, { ...second, timestamp: 181_000 })).toBeNull();
    expect(measureTaxiSpeedKmh(first, { position: { lat: 9, lng: -83.16 }, timestamp: 10_000 })).toBeNull();
    expect(measureTaxiSpeedKmh(first, { position: first.position, timestamp: 60_000 })).toBe(0);
  });
  it("computes the haversine distance between two points", () => {
    const distance = haversineKm(
      { lat: 8.6397, lng: -83.1655 },
      { lat: 8.6397, lng: -83.0755 },
    );
    expect(distance).toBeGreaterThan(9.8);
    expect(distance).toBeLessThan(10.2);
    expect(haversineKm({ lat: 1, lng: 1 }, { lat: 1, lng: 1 })).toBe(0);
  });

  it("estimates ETA at 25 km/h with a one minute floor", () => {
    expect(estimateEtaMinutes(5)).toBe(12);
    expect(estimateEtaMinutes(0.01)).toBe(1);
  });

  it("formats distances and durations", () => {
    expect(formatDistance(0.35)).toBe("350 m");
    expect(formatDistance(2.34)).toBe("2,3 km");
    expect(formatEta(12)).toBe("12 min");
    expect(formatEta(75)).toBe("1 h 15 min");
    expect(formatEta(120)).toBe("2 h");
  });
});

describe("taxi countdown", () => {
  it("returns remaining seconds and never goes negative", () => {
    const now = Date.parse("2026-01-01T10:00:00Z");
    expect(secondsUntil("2026-01-01T10:00:29.200Z", now)).toBe(30);
    expect(secondsUntil("2026-01-01T09:59:00Z", now)).toBe(0);
    expect(secondsUntil(null, now)).toBeNull();
    expect(secondsUntil("not a date", now)).toBeNull();
  });

  it("formats m:ss", () => {
    expect(formatCountdown(27)).toBe("0:27");
    expect(formatCountdown(65)).toBe("1:05");
    expect(formatCountdown(-3)).toBe("0:00");
  });
});

describe("taxi money and quote display", () => {
  it("formats colones without decimals", () => {
    expect(formatColones(1000)).toMatch(/^₡1\D?000$/);
    expect(formatColones(1499.6)).toMatch(/^₡1\D?500$/);
    expect(formatColones(5, "USD")).toBe("USD 5");
  });

  it("maps a quote to display values", () => {
    const display = buildQuoteDisplay(quote);
    expect(display.route).toBe("Centro de Golfito → La Mona");
    expect(display.total).toMatch(/^₡3\D?000$/);
    expect(display.noCommission).toBe(true);
    expect(display.distance).toBe("7,3 km");
  });

  it("omits the route unless both places are known and flags estimates", () => {
    const display = buildQuoteDisplay({
      ...quote,
      originPlace: null,
      source: "FAR",
      isEstimated: true,
    });
    expect(display.route).toBeNull();
    expect(display.isEstimated).toBe(true);
  });

  it("clamps passengers to the allowed range", () => {
    expect(clampPassengers(0, 4)).toBe(1);
    expect(clampPassengers(9, 4)).toBe(4);
    expect(clampPassengers(Number.NaN, 4)).toBe(1);
  });
});

describe("taxi errors", () => {
  it("extracts the backend code and Spanish message", () => {
    const error = new ApolloError({
      graphQLErrors: [
        new GraphQLError("Fuera de la zona de servicio.", {
          extensions: { code: "OUT_OF_SERVICE" },
        }),
      ],
    });
    expect(getTaxiErrorInfo(error)).toEqual({
      code: "OUT_OF_SERVICE",
      message: "Fuera de la zona de servicio.",
    });
  });

  it("flags network failures without a message", () => {
    const error = new ApolloError({ networkError: new Error("Failed") });
    expect(getTaxiErrorInfo(error)).toEqual({ code: "NETWORK", message: "" });
  });
});

describe("driver progress", () => {
  const trip = {
    status: "ACCEPTED",
    pickupLatitude: 8.64,
    pickupLongitude: -83.16,
    dropoffLatitude: 8.7,
    dropoffLongitude: -83.2,
    driver: {
      latitude: 8.64,
      longitude: -83.115,
    },
  } as TaxiTrip;

  it("measures the driver against the pickup while ACCEPTED", () => {
    const progress = getDriverProgress(trip);
    expect(progress?.target).toBe("pickup");
    expect(progress?.distanceKm).toBeGreaterThan(4.9);
    expect(progress?.etaMinutes).toBeGreaterThanOrEqual(11);
  });

  it("targets the destination once picked up and ignores missing positions", () => {
    expect(getDriverProgress({ ...trip, status: "PICKED_UP" })?.target).toBe(
      "dropoff",
    );
    expect(
      getDriverProgress({
        ...trip,
        driver: { ...trip.driver!, latitude: null },
      }),
    ).toBeNull();
    expect(getDriverProgress({ ...trip, status: "SEARCHING" })).toBeNull();
  });
});
