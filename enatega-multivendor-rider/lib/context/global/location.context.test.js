/* global jest, beforeEach, expect */
import React from "react";
import { act, create } from "react-test-renderer";
import { AuthContext } from "./auth.context";
import { LocationProvider } from "./location.context";

const mockWatch = jest.fn();
const mockRemove = jest.fn();
const mockWebWatch = jest.fn();
const mockClearWatch = jest.fn();
const mockPlatform = { OS: "web" };
const mockClient = { mutate: jest.fn(async () => ({})) };
const mockProfile = { _id: "rider", available: true };
const mockOrders = [];
let mockTrips = [];
let mockAppStateListener;
const mockAppState = {
  currentState: "active",
  addEventListener: (_event, listener) => {
    mockAppStateListener = listener;
    return { remove: () => {} };
  },
};

jest.mock("@apollo/client", () => ({
  useApolloClient: () => mockClient,
}));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  get AppState() { return mockAppState; },
  get Platform() { return mockPlatform; },
}));
jest.mock("expo-location", () => ({
  Accuracy: { High: 6, Balanced: 3 },
  getForegroundPermissionsAsync: async () => ({ status: "granted" }),
  getCurrentPositionAsync: async () => ({
    coords: { latitude: 8.63, longitude: -83.16 },
    timestamp: Date.now(),
  }),
  watchPositionAsync: (...args) => mockWatch(...args),
}));
jest.mock("@/lib/context/global/auth.context", () => ({
  AuthContext: jest.requireActual("react").createContext({}),
}));
jest.mock("@/lib/context/global/rider-mode.context", () => ({
  useRiderMode: () => ({ tokenKey: "token", mode: "MULTI" }),
}));
jest.mock("@/lib/context/global/user.context", () => ({
  useUserContext: () => ({ assignedOrders: mockOrders, dataProfile: mockProfile }),
}));
jest.mock("@/lib/context/global/taxi-driver.context", () => ({
  useTaxiDriver: () => ({ state: { activeTrips: mockTrips } }),
}));
jest.mock("@/lib/services/secure-storage", () => ({
  getSecureItem: async () => "token",
}));
jest.mock("@/lib/services/background-location", () => ({
  startBackgroundLocation: jest.fn(),
  stopBackgroundLocation: jest.fn(async () => {}),
}));
jest.mock("@/environment", () => ({ __esModule: true, default: () => ({}) }));
jest.mock("@/lib/services/public-access-token.service", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/apollo/mutations/rider.mutation", () => ({
  UPDATE_LOCATION: {},
  UPDATE_LOCATION_MULTI_VENDOR: {},
}));
jest.mock("@/lib/mode/rider-mode", () => ({ RIDER_SERVER_MODES: { MULTI: "MULTI" } }));

beforeEach(() => {
  jest.clearAllMocks();
  mockTrips = [];
  mockOrders.length = 0;
  mockProfile.available = true;
  mockAppState.currentState = "active";
  mockPlatform.OS = "web";
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { geolocation: { watchPosition: mockWebWatch, clearWatch: mockClearWatch } },
  });
  mockWebWatch.mockReturnValue(27);
  mockWatch.mockResolvedValue({ remove: mockRemove });
});

it("starts foreground tracking for an accepted taxi trip and stops it when the trip ends", async () => {
  mockTrips = [{ id: "trip", status: "ACCEPTED" }];
  let renderer;
  await act(async () => {
    renderer = create(
      <AuthContext.Provider value={{ token: "token" }}>
        <LocationProvider>{null}</LocationProvider>
      </AuthContext.Provider>,
    );
  });
  expect(mockWebWatch).toHaveBeenCalledTimes(1);
  expect(mockWatch).not.toHaveBeenCalled();
  await act(async () => {
    mockAppState.currentState = "background";
    mockAppStateListener("background");
  });
  expect(mockClearWatch).toHaveBeenCalledWith(27);
  await act(async () => {
    mockAppState.currentState = "active";
    mockAppStateListener("active");
  });
  expect(mockWebWatch).toHaveBeenCalledTimes(2);
  mockTrips = [{ id: "trip", status: "COMPLETED" }];
  await act(async () => {
    renderer.update(
      <AuthContext.Provider value={{ token: "token" }}>
        <LocationProvider>{null}</LocationProvider>
      </AuthContext.Provider>,
    );
  });
  expect(mockClearWatch).toHaveBeenCalledTimes(2);
  await act(async () => { renderer.unmount(); });
});

it("keeps taxi positions publishing while the driver is unavailable for new work", async () => {
  mockProfile.available = false;
  mockTrips = [{ id: "trip", status: "PICKED_UP" }];
  let renderer;
  await act(async () => {
    renderer = create(
      <AuthContext.Provider value={{ token: "token" }}>
        <LocationProvider>{null}</LocationProvider>
      </AuthContext.Provider>,
    );
  });
  expect(mockClient.mutate).toHaveBeenCalled();
  await act(async () => { renderer.unmount(); });
});

it("preserves active delivery watching when the app is backgrounded", async () => {
  mockAppState.currentState = "background";
  mockOrders.push({ _id: "order", orderStatus: "ASSIGNED", rider: { _id: "rider" } });
  let renderer;
  await act(async () => {
    renderer = create(
      <AuthContext.Provider value={{ token: "token" }}>
        <LocationProvider>{null}</LocationProvider>
      </AuthContext.Provider>,
    );
  });
  expect(mockWebWatch).toHaveBeenCalledTimes(1);
  await act(async () => { renderer.unmount(); });
});

it("publishes browser location updates and clears the browser watch on unmount", async () => {
  mockTrips = [{ id: "trip", status: "ACCEPTED" }];
  let renderer;
  await act(async () => {
    renderer = create(
      <AuthContext.Provider value={{ token: "token" }}>
        <LocationProvider>{null}</LocationProvider>
      </AuthContext.Provider>,
    );
  });
  mockClient.mutate.mockClear();
  await act(async () => {
    await mockWebWatch.mock.calls[0][0]({
      coords: { latitude: 8.63, longitude: -83.16, accuracy: 10 },
      timestamp: Date.now(),
    });
  });
  expect(mockClient.mutate).toHaveBeenCalledWith(expect.objectContaining({
    variables: expect.objectContaining({ latitude: "8.63", longitude: "-83.16" }),
  }));
  await act(async () => { renderer.unmount(); });
  expect(mockClearWatch).toHaveBeenCalledWith(27);
  mockClient.mutate.mockClear();
  await act(async () => {
    await mockWebWatch.mock.calls[0][0]({
      coords: { latitude: 8.64, longitude: -83.16, accuracy: 10 },
      timestamp: Date.now() + 10_000,
    });
  });
  expect(mockClient.mutate).not.toHaveBeenCalled();
});

it("uses the Expo watcher on native and removes it when tracking stops", async () => {
  mockPlatform.OS = "ios";
  mockTrips = [{ id: "trip", status: "ACCEPTED" }];
  let renderer;
  await act(async () => {
    renderer = create(
      <AuthContext.Provider value={{ token: "token" }}>
        <LocationProvider>{null}</LocationProvider>
      </AuthContext.Provider>,
    );
  });
  expect(mockWatch).toHaveBeenCalledTimes(1);
  expect(mockWebWatch).not.toHaveBeenCalled();
  await act(async () => { renderer.unmount(); });
  expect(mockRemove).toHaveBeenCalledTimes(1);
});
