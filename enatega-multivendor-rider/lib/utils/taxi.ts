import type { TaxiTripAction, TaxiTripStatus } from "@/lib/utils/interfaces/taxi.interface";

export const TAXI_POLL_INTERVAL_MS = 4000;

export const formatColones = (amount: number | null | undefined): string => {
  const value = Number(amount);
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `₡${safe.toLocaleString("es-CR", { maximumFractionDigits: 0 })}`;
};

export const formatDistanceKm = (km: number | null | undefined): string => {
  const value = Number(km);
  if (km === null || km === undefined || !Number.isFinite(value)) return "";
  if (value < 1) return `${Math.max(1, Math.round(value * 10) * 100)} m`;
  return `${value.toFixed(1).replace(".", ",")} km`;
};

export const getFirstName = (name: string | null | undefined): string =>
  (name ?? "").trim().split(/\s+/)[0] ?? "";

// secondsLeft is computed by the server, so it is preferred over expiresAt
// to stay correct when the phone clock is off.
export const resolveOfferDeadline = (
  expiresAt: string | null | undefined,
  secondsLeft: number | null | undefined,
  receivedAt: number,
): number => {
  if (typeof secondsLeft === "number" && Number.isFinite(secondsLeft)) {
    return receivedAt + Math.max(0, secondsLeft) * 1000;
  }
  const parsed = expiresAt ? Date.parse(expiresAt) : NaN;
  return Number.isFinite(parsed) ? parsed : receivedAt;
};

export const getSecondsRemaining = (deadline: number, now: number): number =>
  Math.max(0, Math.ceil((deadline - now) / 1000));

export const formatCountdown = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
};

export const getTripActions = (status: TaxiTripStatus): TaxiTripAction[] => {
  switch (status) {
    case "ACCEPTED":
      return ["markPickedUp", "navigatePickup", "release"];
    case "PICKED_UP":
      return ["navigateDestination", "complete", "release"];
    default:
      return [];
  }
};

export const clampSeats = (seats: number, total: number): number =>
  Math.min(Math.max(0, Math.floor(seats)), Math.max(0, Math.floor(total)));

export const getTaxiErrorInfo = (
  error: unknown,
): { code: string | null; message: string | null } => {
  const graphQLErrors = (
    error as {
      graphQLErrors?: ReadonlyArray<{
        message?: string;
        extensions?: { code?: unknown };
      }>;
    } | null
  )?.graphQLErrors;
  const first = graphQLErrors?.[0];
  return {
    code: typeof first?.extensions?.code === "string" ? first.extensions.code : null,
    message: first?.message ?? null,
  };
};

export const TAXI_REFRESH_ERROR_CODES = [
  "OFFER_EXPIRED",
  "OFFER_NOT_FOUND",
  "NO_SEATS",
  "TRIP_UNAVAILABLE",
  "INVALID_STATUS",
  "NOT_FOUND",
];
