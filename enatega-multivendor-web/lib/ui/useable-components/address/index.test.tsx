import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  setUserAddress: vi.fn(),
  getAddress: vi.fn(),
  select: vi.fn(),
  save: vi.fn(),
  fetchProfile: vi.fn(),
  showToast: vi.fn(),
  getCurrentLocation: vi.fn(),
  onSetUserLocation: vi.fn(),
}));

vi.mock("@apollo/client", () => ({
  useMutation: (operation: string, options?: { onCompleted: (data: object) => void }) =>
    operation === "select"
      ? [mocks.select, { loading: false }]
      : [async (args: object) => {
          mocks.save(args);
          options?.onCompleted({
            [operation === "edit" ? "editAddress" : "createAddress"]: {
              savedAddress: {
                _id: "new",
                label: "House",
                deliveryAddress: "Nueva dirección",
                location: { coordinates: [-83.2, 8.7] },
              },
            },
          });
        }, { loading: false }],
}));
vi.mock("@/lib/api/graphql", () => ({
  CREATE_ADDRESS: "create", EDIT_ADDRESS: "edit", SELECT_ADDRESS: "select",
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("primereact/dialog", () => ({
  Dialog: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
    visible ? <div>{children}</div> : null,
}));
vi.mock("primereact/autocomplete", () => ({
  AutoComplete: ({ value, onChange }: { value: string; onChange: (event: { value: string }) => void }) =>
    <input aria-label="address-input" value={value} onChange={(event) => onChange({ value: event.target.value })} />,
}));
vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  motion: { div: ({ children }: { children: React.ReactNode }) => <div>{children}</div> },
}));
vi.mock("../maplibre-location-picker", () => ({
  default: ({ onLocationChange }: { onLocationChange: (location: { lat: number; lng: number }) => void }) =>
    <div>
      <button onClick={() => onLocationChange({ lat: 8.7, lng: -83.2 })}>map-one</button>
      <button onClick={() => onLocationChange({ lat: 8.8, lng: -83.3 })}>map-two</button>
    </div>,
}));
vi.mock("../custom-dropdown", () => ({ default: () => null }));
vi.mock("@/lib/hooks/useUser", () => ({
  default: () => ({
    profile: { addresses: [] }, loadingProfile: false, fetchProfile: mocks.fetchProfile,
  }),
}));
vi.mock("@/lib/hooks/useLocation", () => ({ default: () => ({ getCurrentLocation: mocks.getCurrentLocation }) }));
vi.mock("@/lib/hooks/useGeocoding", () => ({ default: () => ({ getAddress: mocks.getAddress }) }));
vi.mock("@/lib/hooks/useToast", () => ({ default: () => ({ showToast: mocks.showToast }) }));
vi.mock("@/lib/hooks/useSetUserCurrentLocation", () => ({
  default: () => ({ isLocationFetching: false, onSetUserLocation: mocks.onSetUserLocation }),
}));
vi.mock("@/lib/context/address/address.context", () => ({
  useUserAddress: () => ({
    userAddress: { _id: "old", label: "Home", deliveryAddress: "Anterior", location: { coordinates: [-83.1, 8.6] } },
    setUserAddress: mocks.setUserAddress,
  }),
}));
vi.mock("@/lib/context/Location/Location.context", () => ({ useLocationContext: () => ({ cities: [] }) }));

import UserAddressComponent from "./index";

describe("delivery address selection", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mocks.fetchProfile.mockResolvedValue({});
  });

  it("keeps the pin as a draft and selects the newly saved address only after confirmation", async () => {
    mocks.getAddress.mockResolvedValue({ formattedAddress: "Nueva dirección" });
    let finishSelection!: (value: object) => void;
    mocks.select.mockReturnValue(new Promise((resolve) => { finishSelection = resolve; }));
    const onHide = vi.fn();
    const onConfirm = vi.fn();
    render(<UserAddressComponent visible onHide={onHide} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText("add_new_address_button"));
    fireEvent.click(screen.getByText("map-one"));
    await waitFor(() => expect(screen.getByLabelText("address-input")).toHaveValue("Nueva dirección"));
    expect(mocks.setUserAddress).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Save_address"));
    await waitFor(() => expect(mocks.select).toHaveBeenCalledWith({ variables: { id: "new" } }));
    expect(mocks.setUserAddress).not.toHaveBeenCalled();
    expect(onHide).not.toHaveBeenCalled();
    await act(async () => finishSelection({ data: { selectAddress: {} } }));
    expect(mocks.setUserAddress).toHaveBeenCalledWith(expect.objectContaining({ _id: "new" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onHide).toHaveBeenCalledOnce();
  });

  it("does not let an older reverse lookup overwrite a newer pin", async () => {
    let first!: (value: object) => void;
    let second!: (value: object) => void;
    mocks.getAddress
      .mockReturnValueOnce(new Promise((resolve) => { first = resolve; }))
      .mockReturnValueOnce(new Promise((resolve) => { second = resolve; }));
    render(<UserAddressComponent visible onHide={vi.fn()} />);
    fireEvent.click(screen.getByText("add_new_address_button"));
    fireEvent.click(screen.getByText("map-one"));
    fireEvent.click(screen.getByText("map-two"));
    await act(async () => second({ formattedAddress: "Más reciente" }));
    await act(async () => first({ formattedAddress: "Antigua" }));
    expect(screen.getByLabelText("address-input")).toHaveValue("Más reciente");
    expect(mocks.setUserAddress).not.toHaveBeenCalled();
  });

  it("saves the moved pin when editing an existing address", async () => {
    mocks.getAddress.mockResolvedValue({ formattedAddress: "Nueva dirección" });
    mocks.select.mockResolvedValue({ data: { selectAddress: {} } });
    render(
      <UserAddressComponent
        visible
        onHide={vi.fn()}
        editAddress={{ _id: "old", label: "House", deliveryAddress: "Anterior", location: { coordinates: [-83.1, 8.6] } }}
      />,
    );
    fireEvent.click(await screen.findByText("map-one"));
    await waitFor(() => expect(screen.getByLabelText("address-input")).toHaveValue("Nueva dirección"));
    fireEvent.click(screen.getByText("Save_address"));
    expect(mocks.save).toHaveBeenCalledWith({
      variables: {
        addressInput: expect.objectContaining({ _id: "old", longitude: "-83.2", latitude: "8.7" }),
      },
    });
  });

  it("only confirms current location after it was successfully set", async () => {
    mocks.getCurrentLocation.mockImplementation((callback) => callback(null, { latitude: 8.7, longitude: -83.2 }));
    mocks.onSetUserLocation.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const onHide = vi.fn();
    const onConfirm = vi.fn();
    render(<UserAddressComponent visible onHide={onHide} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText("LoginForSavedAddresses.currentlocation"));
    await waitFor(() => expect(mocks.onSetUserLocation).toHaveBeenCalledTimes(1));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onHide).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText("LoginForSavedAddresses.currentlocation").closest("button")).not.toBeDisabled());
    fireEvent.click(screen.getByText("LoginForSavedAddresses.currentlocation"));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledOnce());
    expect(onHide).toHaveBeenCalledOnce();
  });
});
