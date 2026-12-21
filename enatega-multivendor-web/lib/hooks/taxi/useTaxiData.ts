"use client";

import { useEffect, useMemo } from "react";
import { useQuery } from "@apollo/client";
import {
  MY_TAXI_TRIP,
  TAXI_CONFIGURATION,
  TAXI_NEARBY,
  TAXI_PLACES,
  TAXI_QUOTE,
  TAXI_TRIP,
} from "@/lib/api/graphql/queries/taxi";
import {
  getTaxiErrorInfo,
  isActiveTripStatus,
  TAXI_DEBOUNCE_MS,
  TAXI_NEARBY_POLL_MS,
  TAXI_TRIP_POLL_MS,
  type TaxiConfiguration,
  type TaxiLatLng,
  type TaxiNearbyDriver,
  type TaxiPlace,
  type TaxiQuote,
  type TaxiTrip,
} from "@/lib/utils/taxi";
import { useDebouncedValue } from "./useTimers";

export function useTaxiConfiguration() {
  const { data } = useQuery<{ taxiConfiguration: TaxiConfiguration }>(
    TAXI_CONFIGURATION,
  );
  return data?.taxiConfiguration ?? null;
}

export function useTaxiPlaces() {
  const { data } = useQuery<{ taxiPlaces: TaxiPlace[] }>(TAXI_PLACES);
  return useMemo(
    () => (data?.taxiPlaces ?? []).filter((place) => place.isActive),
    [data],
  );
}

interface NearbyOptions {
  passengers: number;
  vehicleTypeId: string;
  wheelchairAccessible: boolean;
  rideMode: "SHARED" | "PRIVATE";
}

export function useTaxiNearby(center: TaxiLatLng, enabled: boolean, options?: NearbyOptions) {
  const { data, error, loading } = useQuery<{
    taxiNearby: TaxiNearbyDriver[];
  }>(TAXI_NEARBY, {
    variables: {
      latitude: center.lat,
      longitude: center.lng,
      ...(options && {
        passengers: options.passengers,
        vehicleTypeId: options.vehicleTypeId || null,
        wheelchairAccessible: options.wheelchairAccessible,
        rideMode: options.rideMode,
      }),
    },
    skip: !enabled,
    pollInterval: TAXI_NEARBY_POLL_MS,
    fetchPolicy: "network-only",
  });

  return {
    taxis: !loading && !error ? (data?.taxiNearby ?? []) : [],
    hasLoaded: !loading && !error && Boolean(data),
    hasError: Boolean(error),
  };
}

interface QuoteInput {
  pickup: TaxiLatLng;
  dropoff: TaxiLatLng | null;
  passengers: number;
}

export function useTaxiQuote({ pickup, dropoff, passengers }: QuoteInput) {
  const variables = useMemo(
    () =>
      dropoff
        ? {
            pickupLatitude: pickup.lat,
            pickupLongitude: pickup.lng,
            dropoffLatitude: dropoff.lat,
            dropoffLongitude: dropoff.lng,
            passengers,
          }
        : null,
    [pickup.lat, pickup.lng, dropoff?.lat, dropoff?.lng, passengers],
  );
  const debouncedVariables = useDebouncedValue(variables, TAXI_DEBOUNCE_MS);

  const { data, error, loading } = useQuery<{ taxiQuote: TaxiQuote }>(
    TAXI_QUOTE,
    {
      variables: debouncedVariables ?? undefined,
      skip: !debouncedVariables,
      fetchPolicy: "network-only",
    },
  );

  const isStale = variables !== debouncedVariables;
  return {
    quote: !isStale && debouncedVariables ? (data?.taxiQuote ?? null) : null,
    loading: Boolean(variables) && (isStale || loading),
    error:
      !isStale && debouncedVariables && error ? getTaxiErrorInfo(error) : null,
  };
}

export function useMyTaxiTrip(enabled: boolean) {
  const { data, loading } = useQuery<{ myTaxiTrip: TaxiTrip | null }>(
    MY_TAXI_TRIP,
    { skip: !enabled, fetchPolicy: "network-only" },
  );
  return { trip: data?.myTaxiTrip ?? null, loading };
}

export function useTaxiTripTracking(tripId: string, seed: TaxiTrip | null) {
  const { data, previousData, error, stopPolling, refetch } = useQuery<{
    taxiTrip: TaxiTrip;
  }>(TAXI_TRIP, {
    variables: { id: tripId },
    pollInterval: TAXI_TRIP_POLL_MS,
    fetchPolicy: "network-only",
  });

  const trip = data?.taxiTrip ?? previousData?.taxiTrip ?? seed;

  useEffect(() => {
    if (trip && !isActiveTripStatus(trip.status)) stopPolling();
  }, [trip?.status, stopPolling]);

  return { trip, error: error ? getTaxiErrorInfo(error) : null, refetch };
}
