import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import MultiVendorActiveOrderCard from "./multi-vendor-active-order-card";

const state = vi.hoisted(() => ({
  token: "customer-token",
  data: undefined as unknown,
  loading: false,
  error: undefined as Error | undefined,
  refetch: vi.fn(),
  useQuery: vi.fn(),
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: (...args: unknown[]) => {
      state.useQuery(...args);
      return state;
    },
  };
});
vi.mock("@/lib/context/auth/auth.context", () => ({
  useAuth: () => ({ authToken: state.token }),
}));
vi.mock("@/lib/hooks/useUser", () => ({ default: () => ({}) }));
vi.mock("@/lib/hooks/useCurrencyFormatter", () => ({
  default: () => ({ formatCurrency: (amount: number) => `$${amount.toFixed(2)}` }),
}));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

const order = {
  _id: "internal-id",
  orderId: "MV-1042",
  orderStatus: "PREPARING",
  orderAmount: 24.5,
  restaurant: { name: "Market" },
  deliveryAddress: { deliveryAddress: "Main Street" },
  items: [{ quantity: 2 }],
};

describe("MultiVendorActiveOrderCard", () => {
  beforeEach(() => {
    state.token = "customer-token";
    state.data = { getUsersActiveOrders: [order] };
    state.loading = false;
    state.error = undefined;
    state.refetch.mockReset();
    state.useQuery.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it("shows the latest order with its public tracking link and refreshes it", () => {
    render(<MultiVendorActiveOrderCard />);

    expect(screen.getByRole("link")).toHaveAttribute("href", "/order/MV-1042/tracking");
    expect(screen.getByText("Market")).toBeInTheDocument();
    expect(screen.getByText("$24.50")).toBeInTheDocument();
    expect(screen.getByText("Main Street")).toBeInTheDocument();
    expect(state.useQuery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        variables: { page: 1, limit: 1 },
        pollInterval: 15000,
        fetchPolicy: "cache-and-network",
      }),
    );
  });

  it("updates the progress and removes the card when no active orders remain", () => {
    const { container, rerender } = render(<MultiVendorActiveOrderCard />);
    expect(container.querySelectorAll(".bg-primary-color")).toHaveLength(2);
    state.data = { getUsersActiveOrders: [{ ...order, orderStatus: "OUT_FOR_DELIVERY" }] };
    rerender(<MultiVendorActiveOrderCard />);
    expect(container.querySelectorAll(".bg-primary-color")).toHaveLength(4);
    state.data = { getUsersActiveOrders: [] };
    rerender(<MultiVendorActiveOrderCard />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("does not fetch or show orders when signed out", () => {
    state.token = "";
    render(<MultiVendorActiveOrderCard />);
    expect(state.useQuery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ skip: true }),
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("offers a retry when orders cannot be loaded", () => {
    state.data = undefined;
    state.error = new Error("Network error");
    render(<MultiVendorActiveOrderCard />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "try_again_button" }));
    expect(state.refetch).toHaveBeenCalledOnce();
  });

  it("shows the technical query error in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    state.data = undefined;
    state.error = new Error("Customer authentication required");

    render(<MultiVendorActiveOrderCard />);

    expect(screen.getByText("Customer authentication required")).toBeInTheDocument();
  });
});
