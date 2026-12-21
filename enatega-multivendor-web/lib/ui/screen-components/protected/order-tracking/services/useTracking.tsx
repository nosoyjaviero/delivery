"use client";
import { useMemo } from "react";
import { useQuery, useSubscription } from "@apollo/client";
import {
  ORDER_LIVE_TRACKING,
  ORDER_TRACKING,
} from "@/lib/api/graphql/queries/order-tracking";
import {
  SUBSCRIPTION_ORDER,
  SUBSCRIPTION_ORDER_TRACKING,
} from "@/lib/api/graphql/subscription";
import {
  isLiveDeliveryTrackingStatus,
  normalizeTrackingStatus,
} from "./tracking-status";

function useTracking({ orderId }: { orderId: string }) {
  const { data: orderTrackingDetails, loading, error, refetch } = useQuery(ORDER_TRACKING, {
    fetchPolicy: "cache-and-network",
    pollInterval: 15000,
    // Keep the last-known data on screen while a background refetch is in
    // flight instead of dropping back to a loading state on every update.
    notifyOnNetworkStatusChange: false,
    variables: {
      orderDetailsId: orderId,
    },
  });

  const { data: subscriptionData } = useSubscription(SUBSCRIPTION_ORDER, {
    variables: { id: orderId },
  });

  const rawDetails = orderTrackingDetails?.orderDetails;
  const trackingId = rawDetails?.orderId || orderId;
  const rawStatus =
    subscriptionData?.subscriptionOrder?.orderStatus ||
    rawDetails?.orderStatus;
  const currentStatus = rawStatus
    ? normalizeTrackingStatus(
        rawStatus,
        Boolean(subscriptionData?.subscriptionOrder?.rider || rawDetails?.rider),
      )
    : undefined;
  const trackingEnabled =
    Boolean(orderId) &&
    isLiveDeliveryTrackingStatus(currentStatus);

  const { data: initialTrackingData } = useQuery(ORDER_LIVE_TRACKING, {
    variables: { id: trackingId },
    skip: !trackingEnabled,
    fetchPolicy: "network-only",
    pollInterval: 15000,
  });
  const { data: liveTrackingData } = useSubscription(
    SUBSCRIPTION_ORDER_TRACKING,
    {
      variables: { id: trackingId },
      skip: !trackingEnabled,
    },
  );

  const trackingData = useMemo(
    () =>
      liveTrackingData?.subscriptionOrderTracking ||
      initialTrackingData?.orderTracking ||
      null,
    [initialTrackingData, liveTrackingData],
  );

  return {
    orderTrackingDetails: rawDetails
      ? { ...rawDetails, orderStatus: currentStatus }
      : rawDetails,
    // Only surface the loading state on the very first fetch (before we have
    // any data). Background refetches keep the previous data visible so the
    // screen updates in place instead of flashing a full reload.
    isOrderTrackingDetailsLoading:
      loading && !rawDetails,
    orderTrackingDetailsError: error,
    refetchOrderDetails: refetch,
    subscriptionData: subscriptionData?.subscriptionOrder
      ? { ...subscriptionData.subscriptionOrder, orderStatus: currentStatus }
      : undefined,
    trackingData,
  };
}

export default useTracking;
