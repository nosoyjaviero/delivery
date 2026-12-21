import { ApolloError } from "@apollo/client";
import type { TaxiLatLng, TaxiQuote, TaxiTrip, TaxiTripStatus } from "./types";

export * from "./types";

export const TAXI_DEFAULT_CENTER: TaxiLatLng = { lat: 8.6397, lng: -83.1655 };
export const TAXI_AVERAGE_SPEED_KMH = 25;
export const TAXI_NEARBY_POLL_MS = 8000;
export const TAXI_TRIP_POLL_MS = 3000;
export const TAXI_DEBOUNCE_MS = 500;
export const TAXI_LOCATION_MAX_AGE_MS = 90_000;

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export const haversineKm = (a: TaxiLatLng, b: TaxiLatLng): number => {
  const deltaLat = toRadians(b.lat - a.lat);
  const deltaLng = toRadians(b.lng - a.lng);
  const h =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) *
      Math.cos(toRadians(b.lat)) *
      Math.sin(deltaLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
};

export interface TaxiLocationSample {
  position: TaxiLatLng;
  timestamp: number;
}

export const measureTaxiSpeedKmh = (
  previous: TaxiLocationSample,
  current: TaxiLocationSample,
): number | null => {
  const seconds = (current.timestamp - previous.timestamp) / 1000;
  if (!Number.isFinite(seconds) || seconds < 8 || seconds > 180) return null;
  const distance = haversineKm(previous.position, current.position);
  if (!Number.isFinite(distance)) return null;
  if (distance < 0.02) return seconds >= 30 ? 0 : null;
  const speed = (distance * 3600) / seconds;
  if (speed > 120) return null;
  return speed < 3 ? 0 : speed;
};

export const estimateEtaMinutes = (
  distanceKm: number,
  speedKmh = TAXI_AVERAGE_SPEED_KMH,
): number => Math.max(1, Math.ceil((distanceKm / speedKmh) * 60));

export const formatDistance = (distanceKm: number): string => {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return "";
  if (distanceKm < 1) return `${Math.round(distanceKm * 100) * 10} m`;
  return `${distanceKm.toFixed(1).replace(".", ",")} km`;
};

export const formatEta = (minutes: number): string => {
  if (!Number.isFinite(minutes) || minutes < 0) return "";
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${rounded} min`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

export const secondsUntil = (
  isoDate: string | null | undefined,
  nowMs: number = Date.now(),
): number | null => {
  if (!isoDate) return null;
  const target = Date.parse(isoDate);
  if (Number.isNaN(target)) return null;
  return Math.max(0, Math.ceil((target - nowMs) / 1000));
};

export const formatCountdown = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = String(safe % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
};

export const formatColones = (amount: number, currency = "CRC"): string => {
  const digits = new Intl.NumberFormat("es-CR", {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  return currency === "CRC" ? `₡${digits}` : `${currency} ${digits}`;
};

export interface TaxiQuoteDisplay {
  perPassenger: string;
  total: string;
  passengers: number;
  route: string | null;
  distance: string | null;
  isEstimated: boolean;
  noCommission: boolean;
}

export const buildQuoteDisplay = (quote: TaxiQuote): TaxiQuoteDisplay => ({
  perPassenger: formatColones(quote.farePerPassenger, quote.currency),
  total: formatColones(quote.totalFare, quote.currency),
  passengers: quote.passengers,
  route:
    quote.originPlace && quote.destinationPlace
      ? `${quote.originPlace} → ${quote.destinationPlace}`
      : null,
  distance: quote.distanceKm ? formatDistance(quote.distanceKm) : null,
  isEstimated: quote.isEstimated,
  noCommission: quote.commission === 0,
});

export interface TaxiErrorInfo {
  code: string | null;
  message: string;
}

export const getTaxiErrorInfo = (error: unknown): TaxiErrorInfo => {
  if (error instanceof ApolloError) {
    const graphQLError = error.graphQLErrors[0];
    if (graphQLError) {
      const code = graphQLError.extensions?.code;
      return {
        code: typeof code === "string" ? code : null,
        message: graphQLError.message,
      };
    }
    if (error.networkError) return { code: "NETWORK", message: "" };
  }
  return { code: null, message: error instanceof Error ? error.message : "" };
};

const ACTIVE_STATUSES: TaxiTripStatus[] = [
  "SEARCHING",
  "ACCEPTED",
  "PICKED_UP",
];

export const isActiveTripStatus = (status: TaxiTripStatus): boolean =>
  ACTIVE_STATUSES.includes(status);

export interface TaxiDriverProgress {
  distanceKm: number;
  etaMinutes: number;
  target: "pickup" | "dropoff";
}

// Straight-line estimate toward the pickup (ACCEPTED) or destination (PICKED_UP).
export const getDriverProgress = (
  trip: TaxiTrip,
  speedKmh = TAXI_AVERAGE_SPEED_KMH,
): TaxiDriverProgress | null => {
  const driver = trip.driver;
  if (
    !driver ||
    driver.latitude === null ||
    driver.longitude === null ||
    (trip.status !== "ACCEPTED" && trip.status !== "PICKED_UP")
  ) {
    return null;
  }
  const target = trip.status === "ACCEPTED" ? "pickup" : "dropoff";
  const destination =
    target === "pickup"
      ? { lat: trip.pickupLatitude, lng: trip.pickupLongitude }
      : { lat: trip.dropoffLatitude, lng: trip.dropoffLongitude };
  const distanceKm = haversineKm(
    { lat: driver.latitude, lng: driver.longitude },
    destination,
  );
  return {
    distanceKm,
    etaMinutes: estimateEtaMinutes(distanceKm, speedKmh),
    target,
  };
};

export const clampPassengers = (value: number, max: number): number =>
  Math.min(Math.max(1, Math.floor(value) || 1), Math.max(1, max));
