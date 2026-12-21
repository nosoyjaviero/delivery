import {
  canDeliverOrderForMode,
  canPickupOrderForMode,
  isNewOrderForMode,
  isProcessingOrderForMode,
} from "@/lib/utils/order-state";
import type { IOrder } from "@/lib/utils/interfaces/order.interface";

const offeredOrder = {
  orderStatus: "ASSIGNED",
  orderState: "CONFIRMED",
  assignmentStatus: "OFFERED",
  isPickedUp: false,
  rider: { _id: "rider-1" },
} as IOrder;

describe("rider assignment order states", () => {
  it("shows a pending offer as new, not as processing", () => {
    expect(isNewOrderForMode(offeredOrder, "MULTI")).toBe(true);
    expect(isProcessingOrderForMode(offeredOrder, "MULTI")).toBe(false);
  });

  it("allows pickup only after the business marks the order ready", () => {
    const assignedOrder = {
      ...offeredOrder,
      assignmentStatus: "ASSIGNED",
    };

    expect(canPickupOrderForMode(assignedOrder, "MULTI")).toBe(false);
    expect(
      canPickupOrderForMode(
        { ...assignedOrder, orderState: "READY_FOR_PICKUP" },
        "MULTI",
      ),
    ).toBe(true);
    expect(
      canDeliverOrderForMode(
        { ...assignedOrder, orderState: "OUT_FOR_DELIVERY" },
        "MULTI",
      ),
    ).toBe(true);
  });
});
