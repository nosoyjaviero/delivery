import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import useSafeKeepAwake from "./useSafeKeepAwake";

const mockActivateKeepAwakeAsync = jest.fn();
const mockDeactivateKeepAwake = jest.fn();

jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: (...args: unknown[]) =>
    mockActivateKeepAwakeAsync(...args),
  deactivateKeepAwake: (...args: unknown[]) => mockDeactivateKeepAwake(...args),
}));

function KeepAwakeScreen() {
  useSafeKeepAwake();
  return null;
}

describe("useSafeKeepAwake", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeactivateKeepAwake.mockResolvedValue(undefined);
  });

  it("keeps the screen usable when the native wake lock fails", async () => {
    const error = new Error("Unable to activate keep awake");
    mockActivateKeepAwakeAsync.mockRejectedValue(error);
    const warning = jest.spyOn(console, "warn").mockImplementation(() => {});
    let renderer: TestRenderer.ReactTestRenderer;

    await act(async () => {
      renderer = TestRenderer.create(<KeepAwakeScreen />);
      await Promise.resolve();
    });

    expect(warning).toHaveBeenCalledWith(
      "Could not keep the screen awake; the app remains usable.",
      error,
    );
    expect(mockDeactivateKeepAwake).not.toHaveBeenCalled();

    act(() => renderer!.unmount());
    warning.mockRestore();
  });

  it("releases the wake lock when the screen unmounts", async () => {
    mockActivateKeepAwakeAsync.mockResolvedValue(undefined);
    let renderer: TestRenderer.ReactTestRenderer;

    await act(async () => {
      renderer = TestRenderer.create(<KeepAwakeScreen />);
      await Promise.resolve();
    });

    const tag = mockActivateKeepAwakeAsync.mock.calls[0][0];
    act(() => renderer!.unmount());
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockDeactivateKeepAwake).toHaveBeenCalledWith(tag);
  });
});
