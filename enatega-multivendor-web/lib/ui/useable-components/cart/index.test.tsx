import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/hooks/useUser", () => ({
  default: function useTestUser() {
    const [quantity, setQuantity] = React.useState(1);
    return {
      cart: [{ key: "line", _id: "food", image: "", foodTitle: "Falafel", price: "5343.24", quantity }],
      cartCount: quantity,
      restaurant: "restaurant",
      clearCart: vi.fn(),
      updateItemQuantity: (_key: string, change: number) => setQuantity((current) => current + change),
      calculateSubtotal: () => (5343.24 * quantity).toFixed(2),
    };
  },
}));
vi.mock("@/lib/hooks/useRestaurant", () => ({ default: () => ({ data: { restaurant: { categories: [] } } }) }));
vi.mock("@/lib/context/configuration/configuration.context", () => ({ useConfig: () => ({ CURRENCY_SYMBOL: "₡" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/lib/ui/useable-components/safe-image", () => ({ default: () => null }));
vi.mock("primereact/dialog", () => ({ Dialog: () => null }));
vi.mock("../item-detail", () => ({ default: () => null }));

import Cart from "./index";

afterEach(cleanup);

it("updates both the product amount and subtotal when quantity increases", () => {
  const { container } = render(<Cart />);
  expect(screen.getAllByText(/5343\.24/).length).toBeGreaterThan(0);
  const plus = container.querySelector('svg[data-icon="plus"]')?.closest("button");
  expect(plus).not.toBeNull();
  fireEvent.click(plus!);
  expect(screen.getAllByText(/10686\.48/)).toHaveLength(2);
  expect(screen.getByText(/2 ×/)).toHaveTextContent("5343.24");
});
