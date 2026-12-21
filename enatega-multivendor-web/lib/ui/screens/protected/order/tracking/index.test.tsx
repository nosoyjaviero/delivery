import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OrderTrackingScreen from "./index";

const state = vi.hoisted(() => ({
  error: undefined as Error | undefined,
}));

vi.mock("@/lib/ui/screen-components/protected/order-tracking/services/useTracking", () => ({
  default: () => ({
    orderTrackingDetails: undefined,
    isOrderTrackingDetailsLoading: false,
    orderTrackingDetailsError: state.error,
    refetchOrderDetails: vi.fn(),
  }),
}));
vi.mock("@apollo/client", () => ({
  useQuery: () => ({}),
  useMutation: () => [vi.fn()],
}));
vi.mock("@/lib/api/graphql", () => ({
  GET_USER_PROFILE: {},
  ADD_REVIEW_ORDER: {},
}));
vi.mock("@/lib/hooks/useReviews", () => ({
  default: () => ({ refetch: vi.fn() }),
}));
vi.mock("@/lib/hooks/useToast", () => ({
  default: () => ({ showToast: vi.fn() }),
}));
vi.mock("next-intl", () => ({ useLocale: () => "es" }));
vi.mock("@/lib/ui/useable-components/containers", () => ({
  PaddingContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/ui/screen-components/protected/order-tracking/components/gm-tracking-comp", () => ({ default: () => null }));
vi.mock("../../../../screen-components/protected/order-tracking/components/tracking-order-details", () => ({ default: () => null }));
vi.mock("../../../../screen-components/protected/order-tracking/components/tracking-help-card", () => ({ default: () => null }));
vi.mock("@/lib/ui/screen-components/protected/order-tracking/components/tracking-status-card", () => ({ default: () => null }));
vi.mock("../../../../screen-components/protected/order-tracking/components/tracking-order-details-dummy", () => ({ default: () => null }));
vi.mock("@/lib/ui/screen-components/protected/profile", () => ({ RatingModal: () => null }));
vi.mock("@/lib/ui/screen-components/protected/order-tracking/components/ChatRider", () => ({ default: () => null }));
vi.mock("react-confetti", () => ({ default: () => null }));

describe("order tracking error state", () => {
  afterEach(() => {
    cleanup();
    state.error = undefined;
  });

  it("offers a retry instead of displaying a permanent loading message", () => {
    state.error = new Error("Network error");
    render(<OrderTrackingScreen orderId="1" />);

    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo cargar el pedido");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver mis pedidos" })).toHaveAttribute(
      "href",
      "/profile/order-history",
    );
  });

  it("distinguishes a missing order from a request error", () => {
    render(<OrderTrackingScreen orderId="missing" />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No encontramos este pedido en tu cuenta",
    );
  });
});
