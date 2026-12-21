import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { TaxiTrip } from "@/lib/utils/taxi";
import TaxiTripStep from "./TaxiTripStep";

const state = vi.hoisted(() => ({
  trip: null as TaxiTrip | null,
  motion: null as { speedKmh: number; timestamp: number } | null,
  now: Date.parse("2026-01-01T10:00:00Z"),
}));
const mutate = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@apollo/client", async (original) => ({
  ...await original<typeof import("@apollo/client")>(),
  useMutation: () => [mutate, { loading: false }],
  useQuery: () => ({}),
}));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    `${key}${values ? ` ${JSON.stringify(values)}` : ""}`,
}));
vi.mock("@/lib/hooks/taxi/useTaxiData", () => ({
  useTaxiTripTracking: () => ({ trip: state.trip, refetch: vi.fn() }),
}));
vi.mock("@/lib/hooks/taxi/useTaxiMotion", () => ({ useTaxiMotion: () => state.motion }));
vi.mock("@/lib/hooks/taxi/useTimers", () => ({ useNow: () => state.now }));
vi.mock("./TaxiMap", () => ({ default: () => null }));
vi.mock("@/lib/ui/useable-components/button", () => ({
  default: ({ label, onClick }: { label: string; onClick: () => void }) =>
    <button onClick={onClick}>{label}</button>,
}));

const trip: TaxiTrip = {
  id: "trip", status: "ACCEPTED", passengers: 1, vehicleTypeId: null,
  wheelchairAccessible: false, rideMode: "SHARED", pickupLatitude: 8.63,
  pickupLongitude: -83.16, pickupAddress: null, dropoffLatitude: 8.64,
  dropoffLongitude: -83.16, dropoffAddress: null, originPlace: null,
  destinationPlace: null, distanceKm: null, farePerPassenger: 1000, totalFare: 1000,
  fareSource: "BASE", isEstimated: false, paymentMethod: "CASH", commission: 0,
  currency: "CRC", notes: null, createdAt: null, acceptedAt: null,
  offerExpiresAt: null,
  driver: { name: "Taxi", phone: null, vehiclePlate: null, vehicleDescription: null,
    latitude: 8.62, longitude: -83.16, locationUpdatedAt: "2026-01-01T10:00:00Z" },
};

function showTrip() {
  render(<TaxiTripStep tripId="trip" seed={null} onNewTrip={vi.fn()} onRetry={vi.fn()} onAlternative={vi.fn()} />);
}

afterEach(() => {
  cleanup();
  state.motion = null;
  mutate.mockClear();
});

it("shows arrival and lets the customer respond to a driver's cancellation request", async () => {
  state.trip = { ...trip, arrivedAt: "2026-01-01T10:00:00Z" };
  showTrip();
  expect(screen.getByText("driver_arrived")).toBeTruthy();
  expect(screen.queryByText(/^driver_eta/)).toBeNull();
  cleanup();
  state.trip = { ...trip, status: "PICKED_UP", cancellationRequestedBy: "DRIVER", cancellationReason: "Motivo" };
  showTrip();
  expect(screen.getByText("driver_cancellation_request")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "accept_cancellation" }));
  await waitFor(() => expect(mutate).toHaveBeenCalledWith({ variables: { id: "trip", accept: true } }));
  cleanup();
  state.trip = { ...trip, status: "PICKED_UP", cancellationRequestedBy: "CUSTOMER" };
  showTrip();
  expect(screen.getByText("waiting_cancellation_approval")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "accept_cancellation" })).toBeNull();
});

it("shows pickup and ride estimates and identifies whether speed is measured", () => {
  state.trip = trip;
  showTrip();
  expect(screen.getByText(/^driver_eta/)).toBeTruthy();
  expect(screen.getByText(/^estimated_trip_duration/)).toBeTruthy();
  expect(screen.getByText(/eta_average_speed/)).toBeTruthy();
  cleanup();
  state.motion = { speedKmh: 40, timestamp: state.now };
  showTrip();
  expect(screen.getByText(/eta_measured_speed.*40/)).toBeTruthy();
});

it("suppresses estimates when location is stale or the taxi is stopped", () => {
  state.trip = { ...trip, driver: { ...trip.driver!, locationUpdatedAt: "2026-01-01T09:58:00Z" } };
  showTrip();
  expect(screen.getByText("driver_location_stale")).toBeTruthy();
  expect(screen.queryByText(/^driver_eta/)).toBeNull();
  cleanup();
  state.trip = { ...trip, status: "PICKED_UP" };
  state.motion = { speedKmh: 0, timestamp: state.now };
  showTrip();
  expect(screen.getByText("driver_moving_slowly")).toBeTruthy();
  expect(screen.queryByText(/^trip_remaining/)).toBeNull();
});

it("shows the passenger PIN only before pickup and the receipt after completion", () => {
  state.trip = { ...trip, pickupPin: "001234" };
  showTrip();
  expect(screen.getByText("001234")).toBeTruthy();
  cleanup();
  state.trip = {
    ...trip, status: "COMPLETED", pickupPin: null, pickupAddress: "Mercado",
    dropoffAddress: "Parque", pickedUpAt: "2026-01-01T10:00:00Z",
    finishedAt: "2026-01-01T10:12:00Z",
  };
  showTrip();
  expect(screen.queryByText("001234")).toBeNull();
  expect(screen.getByText(/receipt_pickup: Mercado/)).toBeTruthy();
  expect(screen.getByText(/receipt_destination: Parque/)).toBeTruthy();
  expect(screen.getByText(/receipt_duration.*12/)).toBeTruthy();
});
