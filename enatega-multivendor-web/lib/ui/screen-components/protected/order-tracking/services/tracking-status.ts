export const isLiveDeliveryTrackingStatus = (status?: string | null) =>
  status === "PICKED" || status === "ON_ROUTE";

export function normalizeTrackingStatus(status: string, hasRider: boolean) {
  switch (status) {
    case "CONFIRMED":
    case "PREPARING":
    case "READY_FOR_PICKUP":
      return hasRider ? "ASSIGNED" : "ACCEPTED";
    case "OUT_FOR_DELIVERY":
      return "ON_ROUTE";
    default:
      return status;
  }
}
