import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import useTracking from "./useTracking";

const state = vi.hoisted(() => ({
  order: undefined as Record<string, unknown> | undefined,
  error: undefined as Error | undefined,
  queries: [] as Array<{ operation: string; options: Record<string, unknown> }>,
}));

vi.mock("@apollo/client", async () => {
  const actual = await vi.importActual<typeof import("@apollo/client")>(
    "@apollo/client",
  );
  return {
    ...actual,
    useQuery: (document: { definitions: Array<{ name?: { value: string } }> }, options: Record<string, unknown>) => {
      const operation = document.definitions[0].name?.value || "";
      state.queries.push({ operation, options });
      return operation === "OrderDetails"
        ? {
            data: state.order ? { orderDetails: state.order } : undefined,
            error: state.error,
            loading: false,
            refetch: vi.fn(),
          }
        : { data: undefined };
    },
    useSubscription: () => ({ data: undefined }),
  };
});

describe("multivendor order tracking", () => {
  beforeEach(() => {
    state.queries = [];
    state.error = undefined;
    state.order = undefined;
  });

  it("uses the saved order number for location and refreshes the backend status", () => {
    state.order = {
      _id: "1",
      orderId: "MV-123",
      orderStatus: "OUT_FOR_DELIVERY",
      rider: { _id: "rider" },
    };
    const { result } = renderHook(() => useTracking({ orderId: "1" }));

    expect(result.current.orderTrackingDetails.orderStatus).toBe("ON_ROUTE");
    expect(state.queries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          operation: "OrderDetails",
          options: expect.objectContaining({ pollInterval: 15000 }),
        }),
        expect.objectContaining({
          operation: "OrderTracking",
          options: expect.objectContaining({
            variables: { id: "MV-123" },
            skip: false,
            pollInterval: 15000,
          }),
        }),
      ]),
    );
  });

  it("exposes request failures instead of reporting an endless loading state", () => {
    state.error = new Error("Network unavailable");
    const { result } = renderHook(() => useTracking({ orderId: "1" }));

    expect(result.current.isOrderTrackingDetailsLoading).toBe(false);
    expect(result.current.orderTrackingDetailsError).toBe(state.error);
  });
});
