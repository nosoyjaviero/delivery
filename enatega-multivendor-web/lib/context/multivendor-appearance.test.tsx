import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MultiVendorAppearanceProvider, useMultiVendorAppearance } from "./multivendor-appearance";

const state = vi.hoisted(() => ({ single: false }));
vi.mock("@/lib/mode", () => ({
  useAppMode: () => ({ mode: state.single ? "single" : "multi", isSingleVendor: state.single }),
  getModeEnvironment: () => ({ restUrl: "http://localhost:8000/graphql/" }),
}));

function Content() {
  const appearance = useMultiVendorAppearance();
  return <span>{appearance?.name ?? "default"}</span>;
}

describe("multivendor appearance", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    state.single = false;
  });

  it("loads the public multivendor appearance", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ appearance: { name: "Mi marca", logo: "", footerSections: [] } }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<MultiVendorAppearanceProvider><Content /></MultiVendorAppearanceProvider>);
    await waitFor(() => expect(screen.getByText("Mi marca")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/multivendor/appearance", expect.any(Object),
    );
  });

  it("does not fetch or apply multivendor branding in single mode", () => {
    state.single = true;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<MultiVendorAppearanceProvider><Content /></MultiVendorAppearanceProvider>);
    expect(screen.getByText("default")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("removes multivendor branding when switching to single mode", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ appearance: { name: "Mi marca", logo: "", footerSections: [] } }),
    }));
    const view = render(<MultiVendorAppearanceProvider><Content /></MultiVendorAppearanceProvider>);
    await waitFor(() => expect(screen.getByText("Mi marca")).toBeInTheDocument());
    state.single = true;
    view.rerender(<MultiVendorAppearanceProvider><Content /></MultiVendorAppearanceProvider>);
    expect(screen.getByText("default")).toBeInTheDocument();
  });
});
