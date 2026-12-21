import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import TaxiDestinationStep from "./TaxiDestinationStep";

const request = vi.hoisted(() => vi.fn());
const nearby = vi.hoisted(() => vi.fn(() => ({ taxis: [], hasLoaded: true, hasError: false })));
const quoteState = vi.hoisted(() => ({
  error: null as null | { code: string; message: string },
}));
vi.mock("@apollo/client", async (original) => ({
  ...await original<typeof import("@apollo/client")>(),
  useMutation: () => [request, { loading: false }],
  useQuery: () => ({ data: { taxiVehicleTypes: [{ id: "2", name: "Carro amplio" }] } }),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/lib/hooks/taxi/useTaxiData", () => ({
  useTaxiConfiguration: () => ({ maxPassengers: 4 }),
  useTaxiPlaces: () => [],
  useTaxiNearby: nearby,
  useTaxiQuote: () => ({
    quote: { farePerPassenger: 1000, totalFare: 1000, passengers: 1, currency: "CRC", commission: 0 },
    loading: false,
    error: quoteState.error,
  }),
}));
vi.mock("./TaxiMap", () => ({ default: () => null }));
vi.mock("./TaxiPlaceSearch", () => ({ default: () => null }));
vi.mock("@/lib/ui/useable-components/button", () => ({
  default: ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) => (
    <button onClick={onClick} disabled={disabled}>{label}</button>
  ),
}));

afterEach(() => {
  cleanup();
  request.mockReset();
  quoteState.error = null;
});

it("blocks a request when overlapping segments require fare confirmation", () => {
  quoteState.error = { code: "FARE_CONFIRMATION_REQUIRED", message: "Contacta al negocio para confirmar la tarifa." };
  render(<TaxiDestinationStep
    pickup={{ point: { lat: 8.63, lng: -83.16 }, label: "A" }}
    dropoff={{ point: { lat: 8.64, lng: -83.16 }, label: "B" }}
    passengers={1} userPosition={null} vehicleTypeId="" onVehicleTypeChange={vi.fn()}
    wheelchairAccessible={false} onWheelchairChange={vi.fn()} rideMode="SHARED" onRideModeChange={vi.fn()}
    onPickupChange={vi.fn()} onDropoffChange={vi.fn()} onPassengersChange={vi.fn()}
    onBack={vi.fn()} onRequested={vi.fn()} onTripInProgress={vi.fn()} onAuthRequired={vi.fn()}
  />);
  expect(screen.getByRole("alert").textContent).toContain("confirmar la tarifa");
  expect((screen.getByRole("button", { name: "request_taxi" }) as HTMLButtonElement).disabled).toBe(true);
});

it("sends the selected car, accessibility and private mode when requesting a trip", async () => {
  request.mockResolvedValue({ data: { requestTaxi: { id: "trip" } } });
  const onRequested = vi.fn();
  function Form() {
    const [type, setType] = useState("");
    const [wheelchair, setWheelchair] = useState(false);
    const [mode, setMode] = useState<"SHARED" | "PRIVATE">("SHARED");
    return <TaxiDestinationStep
      pickup={{ point: { lat: 8.63, lng: -83.16 }, label: "A" }}
      dropoff={{ point: { lat: 8.64, lng: -83.16 }, label: "B" }}
      passengers={1} userPosition={null}
      vehicleTypeId={type} onVehicleTypeChange={setType}
      wheelchairAccessible={wheelchair} onWheelchairChange={setWheelchair}
      rideMode={mode} onRideModeChange={setMode}
      onPickupChange={vi.fn()} onDropoffChange={vi.fn()} onPassengersChange={vi.fn()}
      onBack={vi.fn()} onRequested={onRequested} onTripInProgress={vi.fn()} onAuthRequired={vi.fn()}
    />;
  }
  render(<Form />);
  fireEvent.change(screen.getByLabelText("vehicle_size"), { target: { value: "2" } });
  fireEvent.click(screen.getByLabelText("vehicle_wheelchair"));
  fireEvent.change(screen.getByLabelText("ride_mode"), { target: { value: "PRIVATE" } });
  expect(nearby).toHaveBeenLastCalledWith(
    { lat: 8.63, lng: -83.16 },
    true,
    { passengers: 1, vehicleTypeId: "2", wheelchairAccessible: true, rideMode: "PRIVATE" },
  );
  expect(screen.getByText("matching_taxis").getAttribute("role")).toBe("status");
  fireEvent.click(screen.getByRole("button", { name: "request_taxi" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith(expect.objectContaining({
    variables: expect.objectContaining({ vehicleTypeId: "2", wheelchairAccessible: true, rideMode: "PRIVATE" }),
  })));
  expect(onRequested).toHaveBeenCalledWith({ id: "trip" });
});
