"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { useTranslations } from "next-intl";
import { FiPhone } from "react-icons/fi";
import {
  CANCEL_TAXI_TRIP,
  RESPOND_TAXI_CANCELLATION,
} from "@/lib/api/graphql/mutations/taxi";
import { TAXI_ALTERNATIVES } from "@/lib/api/graphql/queries/taxi";
import CustomButton from "@/lib/ui/useable-components/button";
import { useNow } from "@/lib/hooks/taxi/useTimers";
import { useTaxiTripTracking } from "@/lib/hooks/taxi/useTaxiData";
import { useTaxiMotion } from "@/lib/hooks/taxi/useTaxiMotion";
import {
  estimateEtaMinutes,
  formatColones,
  formatCountdown,
  formatDistance,
  formatEta,
  getDriverProgress,
  getTaxiErrorInfo,
  haversineKm,
  secondsUntil,
  TAXI_AVERAGE_SPEED_KMH,
  TAXI_LOCATION_MAX_AGE_MS,
  type TaxiLatLng,
  type TaxiTrip,
} from "@/lib/utils/taxi";
import TaxiMap from "./TaxiMap";
import {
  cardClass,
  mutedTextClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./styles";

interface TaxiTripStepProps {
  tripId: string;
  seed: TaxiTrip | null;
  onNewTrip: () => void;
  onRetry: (trip: TaxiTrip) => void;
  onAlternative: (
    trip: TaxiTrip,
    typeId: string | null,
    mode: "SHARED" | "PRIVATE",
  ) => void;
}

const hasPosition = (
  driver: TaxiTrip["driver"],
): driver is NonNullable<TaxiTrip["driver"]> & {
  latitude: number;
  longitude: number;
} => Boolean(driver && driver.latitude !== null && driver.longitude !== null);

export default function TaxiTripStep({
  tripId,
  seed,
  onNewTrip,
  onRetry,
  onAlternative,
}: TaxiTripStepProps) {
  const t = useTranslations("Taxi");
  const {
    trip,
    error: trackingError,
    refetch,
  } = useTaxiTripTracking(tripId, seed);
  const [cancelTrip, { loading: isCancelling }] = useMutation<{
    cancelTaxiTrip: TaxiTrip;
  }>(CANCEL_TAXI_TRIP);
  const [respondCancellation, { loading: isResponding }] = useMutation(
    RESPOND_TAXI_CANCELLATION,
  );
  const [cancelError, setCancelError] = useState<string | null>(null);
  const isSearching = trip?.status === "SEARCHING";
  const isTracking =
    trip?.status === "ACCEPTED" || trip?.status === "PICKED_UP";
  const motion = useTaxiMotion(trip);
  const {
    data: alternatives,
    loading: alternativesLoading,
    error: alternativesError,
  } = useQuery<{
    taxiAlternatives: {
      vehicleTypeId: string | null;
      vehicleTypeName: string | null;
      rideMode: "SHARED" | "PRIVATE";
    }[];
  }>(TAXI_ALTERNATIVES, {
    variables: { id: tripId },
    skip: trip?.status !== "NO_DRIVERS",
    fetchPolicy: "network-only",
  });
  const now = useNow(1000, isSearching || isTracking);

  const driverPoint: TaxiLatLng | null =
    trip && hasPosition(trip.driver)
      ? { lat: trip.driver.latitude, lng: trip.driver.longitude }
      : null;
  const pickupPoint = trip
    ? { lat: trip.pickupLatitude, lng: trip.pickupLongitude }
    : null;
  const dropoffPoint = trip
    ? { lat: trip.dropoffLatitude, lng: trip.dropoffLongitude }
    : null;

  // Refit only when the stage changes, so the map does not fight the user while the taxi moves.
  const fitPoints = useMemo(() => {
    if (!pickupPoint || !dropoffPoint) return undefined;
    return driverPoint
      ? [driverPoint, pickupPoint, dropoffPoint]
      : [pickupPoint, dropoffPoint];
  }, [trip?.status, driverPoint !== null]);

  if (!trip || !pickupPoint || !dropoffPoint) {
    return (
      <div
        role="status"
        className="flex min-h-[60vh] items-center justify-center text-sm text-dispatch-muted"
      >
        {trackingError?.message || t("loading_trip")}
      </div>
    );
  }

  const locationTime = trip.driver?.locationUpdatedAt
    ? Date.parse(trip.driver.locationUpdatedAt)
    : NaN;
  const locationAge = now - locationTime;
  const locationFresh =
    Number.isFinite(locationTime) &&
    locationAge >= -60_000 &&
    locationAge <= TAXI_LOCATION_MAX_AGE_MS;
  const motionFresh =
    motion &&
    now - motion.timestamp >= -60_000 &&
    now - motion.timestamp <= TAXI_LOCATION_MAX_AGE_MS;
  const measuredSpeed = motionFresh ? motion.speedKmh : null;
  const slow = measuredSpeed === 0;
  const speedKmh =
    measuredSpeed && measuredSpeed > 0 ? measuredSpeed : TAXI_AVERAGE_SPEED_KMH;
  const progress =
    locationFresh && !slow ? getDriverProgress(trip, speedKmh) : null;
  const estimatedRideMinutes =
    progress && trip.status === "ACCEPTED"
      ? estimateEtaMinutes(haversineKm(pickupPoint, dropoffPoint), speedKmh)
      : null;
  const offerSeconds = secondsUntil(trip.offerExpiresAt, now);
  const canCancel =
    (trip.status === "SEARCHING" ||
      trip.status === "ACCEPTED" ||
      trip.status === "PICKED_UP") &&
    !trip.cancellationRequestedBy;
  const startedAt = trip.pickedUpAt ? Date.parse(trip.pickedUpAt) : NaN;
  const finishedAt = trip.finishedAt ? Date.parse(trip.finishedAt) : NaN;
  const duration =
    Number.isFinite(startedAt) &&
    Number.isFinite(finishedAt) &&
    finishedAt >= startedAt
      ? Math.max(1, Math.ceil((finishedAt - startedAt) / 60_000))
      : null;

  const handleCancel = async () => {
    setCancelError(null);
    try {
      await cancelTrip({ variables: { id: trip.id } });
      await refetch();
    } catch (error) {
      const { message } = getTaxiErrorInfo(error);
      setCancelError(message || t("cancel_error"));
    }
  };

  const handleCancellationResponse = async (accept: boolean) => {
    setCancelError(null);
    try {
      await respondCancellation({ variables: { id: trip.id, accept } });
      await refetch();
    } catch (error) {
      const { message } = getTaxiErrorInfo(error);
      setCancelError(message || t("cancel_error"));
    }
  };

  const destinationName =
    trip.dropoffAddress || trip.destinationPlace || t("dropoff_label");
  const showDriver =
    trip.driver &&
    (trip.status === "ACCEPTED" ||
      trip.status === "PICKED_UP" ||
      trip.status === "COMPLETED");

  return (
    <section
      aria-labelledby="taxi-trip-title"
      className="flex w-full flex-col md:h-[calc(100dvh-72px)] md:min-h-[620px] md:flex-row"
    >
      <div className="h-[38vh] min-h-[260px] w-full md:h-auto md:flex-1">
        <TaxiMap
          center={pickupPoint}
          navigation={{ origin: pickupPoint, destination: dropoffPoint }}
          pickup={pickupPoint}
          dropoff={dropoffPoint}
          driver={trip.status === "COMPLETED" ? null : driverPoint}
          fitPoints={fitPoints}
          readOnly
        />
      </div>

      <div className="w-full overflow-y-auto border-t border-dispatch-line bg-dispatch-ground p-4 dark:border-gray-800 dark:bg-gray-950 md:w-[440px] md:border-l md:border-t-0">
        <div
          className="mx-auto flex max-w-xl flex-col gap-4 pb-6"
          aria-live="polite"
        >
          {trackingError?.code === "NETWORK" && (
            <p
              role="status"
              className="text-xs text-amber-700 dark:text-amber-300"
            >
              {t("reconnecting")}
            </p>
          )}

          {trip.status === "SEARCHING" && (
            <div
              className={`${cardClass} flex flex-col items-center gap-3 text-center`}
            >
              <span
                className="relative flex h-14 w-14 items-center justify-center"
                aria-hidden
              >
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-color opacity-50" />
                <span className="relative text-3xl">🚕</span>
              </span>
              <h1
                id="taxi-trip-title"
                className="text-lg font-bold text-dispatch-ink dark:text-white"
              >
                {t("trip_searching")}
              </h1>
              <p className={`text-sm ${mutedTextClass}`}>
                {t("trip_searching_hint")}
              </p>
              <p className="text-sm font-semibold text-dispatch-ink dark:text-white">
                {offerSeconds !== null && offerSeconds > 0
                  ? t("trip_offer_countdown", {
                      time: formatCountdown(offerSeconds),
                    })
                  : t("trip_offer_next")}
              </p>
            </div>
          )}

          {trip.status === "ACCEPTED" && (
            <div className={cardClass}>
              <h1
                id="taxi-trip-title"
                className="text-lg font-bold text-dispatch-ink dark:text-white"
              >
                {t("trip_accepted")}
              </h1>
              <p className={`mt-1 text-sm ${mutedTextClass}`}>
                {trip.arrivedAt
                  ? t("driver_arrived")
                  : progress
                    ? t("driver_eta", {
                        distance: formatDistance(progress.distanceKm),
                        eta: formatEta(progress.etaMinutes),
                      })
                    : !driverPoint
                      ? t("driver_waiting_location")
                      : !locationFresh
                        ? t("driver_location_stale")
                        : t("driver_moving_slowly")}
              </p>
              {trip.pickupPin && (
                <p className="mt-3 rounded-lg bg-primary-light p-3 text-dispatch-ink">
                  {t("pickup_pin")}:{" "}
                  <strong className="text-xl tracking-widest">
                    {trip.pickupPin}
                  </strong>
                  <span className="block text-xs">{t("pickup_pin_hint")}</span>
                </p>
              )}
              {estimatedRideMinutes !== null && (
                <p className="mt-1 text-sm text-dispatch-ink dark:text-white">
                  {t("estimated_trip_duration", {
                    eta: formatEta(estimatedRideMinutes),
                  })}
                </p>
              )}
            </div>
          )}

          {trip.status === "PICKED_UP" && (
            <div className={cardClass}>
              <h1
                id="taxi-trip-title"
                className="text-lg font-bold text-dispatch-ink dark:text-white"
              >
                {t("trip_picked_up")}
              </h1>
              <p className={`mt-1 text-sm ${mutedTextClass}`}>
                {t("trip_picked_up_hint", { destination: destinationName })}
              </p>
              {progress && (
                <p className="mt-1 text-sm font-medium text-dispatch-ink dark:text-white">
                  {t("trip_remaining", {
                    distance: formatDistance(progress.distanceKm),
                    eta: formatEta(progress.etaMinutes),
                  })}
                </p>
              )}
              {!progress && (
                <p className={`mt-1 text-sm ${mutedTextClass}`}>
                  {!driverPoint
                    ? t("driver_waiting_location")
                    : !locationFresh
                      ? t("driver_location_stale")
                      : t("driver_moving_slowly")}
                </p>
              )}
            </div>
          )}

          {isTracking && progress && (
            <p className={`text-xs ${mutedTextClass}`} role="note">
              {measuredSpeed !== null
                ? t("eta_measured_speed", { speed: Math.round(measuredSpeed) })
                : t("eta_average_speed", {
                    speed: TAXI_AVERAGE_SPEED_KMH,
                  })}{" "}
              {t("eta_straight_line")}
            </p>
          )}

          {trip.status === "COMPLETED" && (
            <div className={cardClass}>
              <h1
                id="taxi-trip-title"
                className="text-lg font-bold text-dispatch-ink dark:text-white"
              >
                {t("trip_completed")}
              </h1>
              <h2 className="mt-3 text-sm font-semibold text-dispatch-ink dark:text-white">
                {t("receipt_title")}
              </h2>
              <p className={`mt-2 text-sm ${mutedTextClass}`}>
                {t("receipt_pickup")}:{" "}
                {trip.pickupAddress ||
                  trip.originPlace ||
                  `${trip.pickupLatitude}, ${trip.pickupLongitude}`}
              </p>
              <p className={`text-sm ${mutedTextClass}`}>
                {t("receipt_destination")}:{" "}
                {trip.dropoffAddress ||
                  trip.destinationPlace ||
                  `${trip.dropoffLatitude}, ${trip.dropoffLongitude}`}
              </p>
              {duration !== null && (
                <p className={`text-sm ${mutedTextClass}`}>
                  {t("receipt_duration", { minutes: duration })}
                </p>
              )}
              {trip.finishedAt && (
                <p className={`text-sm ${mutedTextClass}`}>
                  {new Date(trip.finishedAt).toLocaleString()}
                </p>
              )}
              <p className="mt-1 text-base font-bold text-dispatch-ink dark:text-white">
                {t("receipt_pay", {
                  amount: formatColones(trip.totalFare, trip.currency),
                })}
              </p>
              <p className={`text-xs ${mutedTextClass}`}>
                {t("receipt_per_passenger", {
                  amount: formatColones(trip.farePerPassenger, trip.currency),
                  count: trip.passengers,
                })}
              </p>
              {trip.commission === 0 && (
                <span className="mt-2 inline-block rounded-full bg-primary-light px-2.5 py-1 text-xs font-semibold text-primary-dark">
                  {t("no_extra_commission")}
                </span>
              )}
            </div>
          )}

          {trip.status === "NO_DRIVERS" && (
            <div className={`${cardClass} text-center`}>
              <h1
                id="taxi-trip-title"
                className="text-lg font-bold text-dispatch-ink dark:text-white"
              >
                {t("trip_no_drivers")}
              </h1>
              <p className={`mt-1 text-sm ${mutedTextClass}`}>
                {t("trip_no_drivers_hint")}
              </p>
            </div>
          )}

          {trip.status === "CANCELLED" && (
            <div className={`${cardClass} text-center`}>
              <h1
                id="taxi-trip-title"
                className="text-lg font-bold text-dispatch-ink dark:text-white"
              >
                {t("trip_cancelled")}
              </h1>
              <p className={`mt-1 text-sm ${mutedTextClass}`}>
                {t("trip_cancelled_hint")}
              </p>
            </div>
          )}

          {showDriver && trip.driver && (
            <div className={`${cardClass} flex items-center gap-3`}>
              <span
                aria-hidden
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-light text-xl"
              >
                🚕
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-xs font-medium uppercase ${mutedTextClass}`}
                >
                  {t("driver_label")}
                </p>
                <p className="truncate text-sm font-semibold text-dispatch-ink dark:text-white">
                  {trip.driver.name || t("driver_unknown")}
                </p>
                <p className={`truncate text-xs ${mutedTextClass}`}>
                  {[
                    trip.driver.vehicleDescription,
                    trip.driver.vehiclePlate
                      ? t("driver_plate", { plate: trip.driver.vehiclePlate })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {trip.driver.phone && trip.status !== "COMPLETED" && (
                <a
                  href={`tel:${trip.driver.phone}`}
                  aria-label={t("call_driver")}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-color text-dispatch-ink hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-focus"
                >
                  <FiPhone aria-hidden className="h-5 w-5" />
                </a>
              )}
            </div>
          )}

          <div className={`${cardClass} flex flex-col gap-3 text-sm`}>
            <div>
              <p className={`text-xs font-medium uppercase ${mutedTextClass}`}>
                {t("trip_from")}
              </p>
              <p className="text-dispatch-ink dark:text-white">
                {trip.pickupAddress || trip.originPlace || t("address_unknown")}
              </p>
            </div>
            <div>
              <p className={`text-xs font-medium uppercase ${mutedTextClass}`}>
                {t("trip_to")}
              </p>
              <p className="text-dispatch-ink dark:text-white">
                {destinationName}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dispatch-line pt-3 dark:border-gray-700">
              <span className={mutedTextClass}>
                {t("passengers_count", { count: trip.passengers })}
              </span>
              <span className="font-bold text-dispatch-ink dark:text-white">
                {formatColones(trip.totalFare, trip.currency)}
              </span>
            </div>
            {trip.isEstimated && trip.status !== "COMPLETED" && (
              <p
                role="note"
                className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
              >
                {t("quote_estimated")}
              </p>
            )}
          </div>

          {cancelError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-300">
              {cancelError}
            </p>
          )}
          {trip.status === "PICKED_UP" && trip.cancellationRequestedBy && (
            <div className={cardClass} role="status">
              <p>
                {t(
                  trip.cancellationRequestedBy === "DRIVER"
                    ? "driver_cancellation_request"
                    : "waiting_cancellation_approval",
                )}
              </p>
              {trip.cancellationReason && (
                <p className="mt-1 text-sm">{trip.cancellationReason}</p>
              )}
              {trip.cancellationRequestedBy === "DRIVER" && (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={isResponding}
                    onClick={() => void handleCancellationResponse(true)}
                    className={secondaryButtonClass}
                  >
                    {t("accept_cancellation")}
                  </button>
                  <button
                    type="button"
                    disabled={isResponding}
                    onClick={() => void handleCancellationResponse(false)}
                    className={secondaryButtonClass}
                  >
                    {t("continue_trip")}
                  </button>
                </div>
              )}
            </div>
          )}

          {canCancel && (
            <CustomButton
              type="button"
              label={
                isCancelling
                  ? t("cancelling")
                  : t(
                      trip.status === "PICKED_UP"
                        ? "request_cancellation"
                        : "cancel_trip",
                    )
              }
              loading={isCancelling}
              onClick={() => void handleCancel()}
              className={secondaryButtonClass}
            />
          )}
          {trip.status === "NO_DRIVERS" && (
            <CustomButton
              type="button"
              label={t("try_again")}
              onClick={() => onRetry(trip)}
              className={primaryButtonClass}
            />
          )}
          {trip.status === "NO_DRIVERS" && (
            <div className={`${cardClass} space-y-2`}>
              <h2 className="font-semibold dark:text-white">
                {t("alternatives_title")}
              </h2>
              <p className={`text-xs ${mutedTextClass}`}>
                {t("alternatives_explanation")}
              </p>
              {alternativesLoading && (
                <p role="status">{t("alternatives_loading")}</p>
              )}
              {alternativesError && (
                <p role="alert" className="text-red-600">
                  {t("alternatives_error")}
                </p>
              )}
              {alternatives?.taxiAlternatives.length === 0 && (
                <p className={mutedTextClass}>{t("alternatives_empty")}</p>
              )}
              {alternatives?.taxiAlternatives.map((alternative) => (
                <button
                  type="button"
                  key={`${alternative.vehicleTypeId ?? "any"}-${alternative.rideMode}`}
                  onClick={() =>
                    onAlternative(
                      trip,
                      alternative.vehicleTypeId,
                      alternative.rideMode,
                    )
                  }
                  className="block w-full rounded-lg border p-3 text-left dark:text-white"
                >
                  {alternative.vehicleTypeName ?? t("vehicle_any")} ·{" "}
                  {t(
                    alternative.rideMode === "PRIVATE"
                      ? "ride_private"
                      : "ride_shared",
                  )}
                </button>
              ))}
            </div>
          )}
          {(trip.status === "COMPLETED" ||
            trip.status === "CANCELLED" ||
            trip.status === "NO_DRIVERS") && (
            <CustomButton
              type="button"
              label={t("new_trip")}
              onClick={onNewTrip}
              className={
                trip.status === "NO_DRIVERS"
                  ? secondaryButtonClass
                  : primaryButtonClass
              }
            />
          )}
        </div>
      </div>
    </section>
  );
}
