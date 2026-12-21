/* global jest, beforeEach, expect */
import { act, create } from "react-test-renderer";
import React from "react";
import useRiderAvailability from "./useRiderAvailability";

const mockShare = jest.fn();
const mockToggle = jest.fn();
const mockMessage = jest.fn();

jest.mock("@apollo/client", () => ({
  useMutation: () => [mockToggle],
}));
jest.mock("@/lib/apollo/mutations/rider.mutation", () => ({
  UPDATE_AVAILABILITY: {},
}));
jest.mock("@/lib/apollo/queries", () => ({ RIDER_PROFILE: {} }));
jest.mock("@/lib/context/global/location.context", () => ({
  useLocationContext: () => ({ shareLocationNow: mockShare }),
}));
jest.mock("@/lib/context/global/user.context", () => ({
  useUserContext: () => ({
    dataProfile: { _id: "rider", available: false },
    loadingProfile: false,
  }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (value) => value }),
}));
jest.mock("react-native-flash-message", () => ({
  showMessage: (...args) => mockMessage(...args),
}));

let availability;
function TestHook() {
  availability = useRiderAvailability();
  return null;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockToggle.mockResolvedValue({});
});

it.each(["permission", "unavailable"])(
  "does not go available when location is %s",
  async (result) => {
    mockShare.mockResolvedValue(result);
    let renderer;
    await act(async () => {
      renderer = create(<TestHook />);
    });
    await act(async () => {
      await availability.toggle();
    });
    expect(mockToggle).not.toHaveBeenCalled();
    expect(mockMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          result === "permission"
            ? "Location permission needed"
            : "Location update failed",
      }),
    );
    await act(async () => {
      renderer.unmount();
    });
  },
);

it("shares the location before enabling availability", async () => {
  mockShare.mockResolvedValue("shared");
  let renderer;
  await act(async () => {
    renderer = create(<TestHook />);
  });
  await act(async () => {
    await availability.toggle();
  });
  expect(mockToggle).toHaveBeenCalledWith(
    expect.objectContaining({ variables: { id: "rider" } }),
  );
  expect(mockShare.mock.invocationCallOrder[0]).toBeLessThan(
    mockToggle.mock.invocationCallOrder[0],
  );
  await act(async () => {
    renderer.unmount();
  });
});
