import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mapEvents = vi.hoisted(() => ({
  handlers: {} as Record<string, () => void>,
}));

vi.mock("maplibre-gl", () => ({
  Map: class {
    on(event: string, handler: () => void) {
      mapEvents.handlers[event] = handler;
    }
    addControl() {}
    setCenter() {}
    remove() {}
  },
  Marker: class {
    setLngLat() {
      return this;
    }
    addTo() {
      return this;
    }
    on() {}
    remove() {}
  },
  AttributionControl: class {},
}));

vi.mock("@/lib/providers/ThemeProvider", () => ({
  useTheme: () => ({ theme: "light" }),
}));

vi.mock("@/lib/utils/configureMapLibreWorker", () => ({
  configureMapLibreWorker: vi.fn(),
}));

import MapLibreLocationPicker from "./index";

describe("MapLibreLocationPicker", () => {
  beforeEach(() => {
    mapEvents.handlers = {};
  });

  it("reports the initial selected location after the map loads", () => {
    const onLocationChange = vi.fn();
    render(
      <MapLibreLocationPicker
        center={{ lat: 8.64, lng: -83.16 }}
        onLocationChange={onLocationChange}
      />,
    );

    act(() => mapEvents.handlers.load());

    expect(onLocationChange).toHaveBeenCalledWith({
      lat: 8.64,
      lng: -83.16,
    });
  });

  it("does not report the default zero coordinates", () => {
    const onLocationChange = vi.fn();
    render(
      <MapLibreLocationPicker
        center={{ lat: 0, lng: 0 }}
        onLocationChange={onLocationChange}
      />,
    );

    act(() => mapEvents.handlers.load());

    expect(onLocationChange).not.toHaveBeenCalled();
  });

  it("does not select a fallback center when initial selection is disabled", () => {
    const onLocationChange = vi.fn();
    render(
      <MapLibreLocationPicker
        center={{ lat: 9.7489, lng: -83.7534 }}
        emitInitialLocation={false}
        onLocationChange={onLocationChange}
      />,
    );
    act(() => mapEvents.handlers.load());
    expect(onLocationChange).not.toHaveBeenCalled();
  });
});
