"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { useTranslations } from "next-intl";
import { FiArrowLeft, FiMinus, FiPlus } from "react-icons/fi";
import { REQUEST_TAXI } from "@/lib/api/graphql/mutations/taxi";
import { TAXI_VEHICLE_TYPES } from "@/lib/api/graphql/queries/taxi";
import CustomButton from "@/lib/ui/useable-components/button";
import type { IMapSearchResult } from "@/lib/api/maps";
import type { TaxiAddressPoint } from "@/lib/hooks/taxi/useTaxiAddressPoint";
import {
  useTaxiConfiguration,
  useTaxiNearby,
  useTaxiPlaces,
  useTaxiQuote,
} from "@/lib/hooks/taxi/useTaxiData";
import {
  buildQuoteDisplay,
  clampPassengers,
  getTaxiErrorInfo,
  type TaxiLatLng,
  type TaxiTrip,
} from "@/lib/utils/taxi";
import TaxiMap from "./TaxiMap";
import TaxiPlaceSearch from "./TaxiPlaceSearch";
import {
  cardClass,
  inputClass,
  mutedTextClass,
  primaryButtonClass,
} from "./styles";

type EditTarget = "dropoff" | "pickup";

interface TaxiDestinationStepProps {
  pickup: TaxiAddressPoint;
  dropoff: TaxiAddressPoint | null;
  passengers: number;
  vehicleTypeId: string;
  wheelchairAccessible: boolean;
  rideMode: "SHARED" | "PRIVATE";
  onVehicleTypeChange: (id: string) => void;
  onWheelchairChange: (value: boolean) => void;
  onRideModeChange: (value: "SHARED" | "PRIVATE") => void;
  userPosition: TaxiLatLng | null;
  onPickupChange: (point: TaxiLatLng, label?: string | null) => void;
  onDropoffChange: (point: TaxiLatLng, label?: string | null) => void;
  onPassengersChange: (passengers: number) => void;
  onBack: () => void;
  onRequested: (trip: TaxiTrip) => void;
  onTripInProgress: () => void;
  onAuthRequired: () => void;
}

const NOTES_MAX_LENGTH = 200;

export default function TaxiDestinationStep({
  pickup,
  dropoff,
  passengers,
  vehicleTypeId,
  wheelchairAccessible,
  rideMode,
  onVehicleTypeChange,
  onWheelchairChange,
  onRideModeChange,
  userPosition,
  onPickupChange,
  onDropoffChange,
  onPassengersChange,
  onBack,
  onRequested,
  onTripInProgress,
  onAuthRequired,
}: TaxiDestinationStepProps) {
  const t = useTranslations("Taxi");
  const configuration = useTaxiConfiguration();
  const { data: vehicleData, error: vehicleError } = useQuery<{
    taxiVehicleTypes: { id: string; name: string }[];
  }>(TAXI_VEHICLE_TYPES);
  const places = useTaxiPlaces();
  const {
    taxis,
    hasLoaded: taxisLoaded,
    hasError: taxisError,
  } = useTaxiNearby(pickup.point, true, {
    passengers,
    vehicleTypeId,
    wheelchairAccessible,
    rideMode,
  });
  const [target, setTarget] = useState<EditTarget>("dropoff");
  const [notes, setNotes] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [focusPoints, setFocusPoints] = useState<TaxiLatLng[] | undefined>();
  const [requestTaxi, { loading: isSubmitting }] = useMutation<{
    requestTaxi: TaxiTrip;
  }>(REQUEST_TAXI);

  const maxPassengers = configuration?.maxPassengers ?? 4;
  const {
    quote,
    loading: isQuoting,
    error: quoteError,
  } = useTaxiQuote({
    pickup: pickup.point,
    dropoff: dropoff?.point ?? null,
    passengers,
  });
  const display = useMemo(
    () => (quote ? buildQuoteDisplay(quote) : null),
    [quote],
  );

  const describePoint = (value: TaxiAddressPoint | null) => {
    if (!value) return "";
    if (value.label === null) return t("resolving_address");
    return value.label || t("address_unknown");
  };

  const errorText = (code: string | null, message: string) => {
    if (message) return message;
    return code === "NETWORK" ? t("network_error") : "";
  };

  const handleMapClick = (point: TaxiLatLng) => {
    if (target === "dropoff") onDropoffChange(point);
    else onPickupChange(point);
  };

  const handleSearchSelect = (result: IMapSearchResult) => {
    const point = { lat: result.latitude, lng: result.longitude };
    onDropoffChange(point, result.label);
    setFocusPoints([pickup.point, point]);
  };

  const handlePlaceSelect = (placeId: string) => {
    const place = places.find((candidate) => candidate.id === placeId);
    if (!place) return;
    const point = { lat: place.latitude, lng: place.longitude };
    onDropoffChange(point, place.name);
    setFocusPoints([pickup.point, point]);
  };

  const handleSubmit = async () => {
    if (!dropoff || !quote || quoteError || isQuoting) return;
    setSubmitError(null);
    try {
      const { data } = await requestTaxi({
        variables: {
          pickupLatitude: pickup.point.lat,
          pickupLongitude: pickup.point.lng,
          pickupAddress: pickup.label || null,
          dropoffLatitude: dropoff.point.lat,
          dropoffLongitude: dropoff.point.lng,
          dropoffAddress: dropoff.label || null,
          passengers,
          vehicleTypeId: vehicleTypeId || null,
          wheelchairAccessible,
          rideMode,
          paymentMethod: "CASH",
          notes: notes.trim() || null,
        },
      });
      if (data?.requestTaxi) onRequested(data.requestTaxi);
    } catch (error) {
      const { code, message } = getTaxiErrorInfo(error);
      if (code === "TRIP_IN_PROGRESS") {
        onTripInProgress();
        return;
      }
      if (code === "UNAUTHENTICATED") {
        onAuthRequired();
        setSubmitError(t("login_required"));
        return;
      }
      setSubmitError(errorText(code, message) || t("request_error"));
    }
  };

  const targetOptions: { value: EditTarget; label: string }[] = [
    { value: "dropoff", label: t("target_dropoff") },
    { value: "pickup", label: t("target_pickup") },
  ];
  const hasMovedPickup =
    userPosition !== null &&
    (userPosition.lat !== pickup.point.lat ||
      userPosition.lng !== pickup.point.lng);

  return (
    <section
      aria-labelledby="taxi-destination-title"
      className="flex w-full flex-col md:h-[calc(100dvh-72px)] md:min-h-[620px] md:flex-row"
    >
      <div className="h-[38vh] min-h-[260px] w-full md:h-auto md:flex-1">
        <TaxiMap
          center={pickup.point}
          navigation={
            dropoff
              ? { origin: pickup.point, destination: dropoff.point }
              : null
          }
          user={userPosition}
          taxis={taxis}
          pickup={pickup.point}
          dropoff={dropoff?.point ?? null}
          fitPoints={focusPoints}
          onMapClick={handleMapClick}
          onPickupChange={(point) => onPickupChange(point)}
          onDropoffChange={(point) => onDropoffChange(point)}
        />
      </div>

      <div className="w-full overflow-y-auto border-t border-dispatch-line bg-dispatch-ground p-4 dark:border-gray-800 dark:bg-gray-950 md:w-[440px] md:border-l md:border-t-0">
        <div className="mx-auto flex max-w-xl flex-col gap-4 pb-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              aria-label={t("back")}
              className="flex h-10 w-10 items-center justify-center rounded-full text-dispatch-ink hover:bg-dispatch-map focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-color dark:text-white dark:hover:bg-gray-800"
            >
              <FiArrowLeft aria-hidden className="h-5 w-5" />
            </button>
            <h1
              id="taxi-destination-title"
              className="text-xl font-bold text-dispatch-ink dark:text-white"
            >
              {t("destination_title")}
            </h1>
          </div>

          <div
            role="radiogroup"
            aria-label={t("tap_mode_label")}
            className="grid grid-cols-2 gap-1 rounded-xl bg-dispatch-map p-1 dark:bg-gray-800"
          >
            {targetOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={target === option.value}
                onClick={() => setTarget(option.value)}
                className={`min-h-10 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-color ${target === option.value ? "bg-dispatch-surface text-dispatch-ink shadow-sm dark:bg-gray-900 dark:text-white" : `${mutedTextClass} hover:text-dispatch-ink`}`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className={`-mt-2 text-xs ${mutedTextClass}`}>
            {t("tap_hint", {
              target:
                target === "dropoff" ? t("dropoff_label") : t("pickup_label"),
            })}
          </p>

          <div className={`${cardClass} flex flex-col gap-3`}>
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-green-600 text-xs font-bold text-white">
                A
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-xs font-medium uppercase ${mutedTextClass}`}
                >
                  {t("pickup_label")}
                </p>
                <p className="text-sm text-dispatch-ink dark:text-white">
                  {describePoint(pickup)}
                </p>
                {hasMovedPickup && (
                  <button
                    type="button"
                    onClick={() => userPosition && onPickupChange(userPosition)}
                    className="mt-1 text-xs font-semibold text-primary-dark underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-color dark:text-primary-color"
                  >
                    {t("use_my_location")}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white">
                B
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-xs font-medium uppercase ${mutedTextClass}`}
                >
                  {t("dropoff_label")}
                </p>
                <p className="text-sm text-dispatch-ink dark:text-white">
                  {dropoff ? describePoint(dropoff) : t("dropoff_empty")}
                </p>
              </div>
            </div>
            <TaxiPlaceSearch onSelect={handleSearchSelect} />
            {places.length > 0 && (
              <div>
                <p className={`mb-2 text-xs font-medium ${mutedTextClass}`}>
                  {t("frequent_places")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {places.map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => handlePlaceSelect(place.id)}
                      className="min-h-9 rounded-full border border-dispatch-line bg-dispatch-surface px-3 text-sm text-dispatch-ink transition-colors hover:border-primary-color hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-color dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                    >
                      {place.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div
            className={`${cardClass} flex items-center justify-between gap-3`}
          >
            <span
              id="taxi-passengers-label"
              className="text-sm font-medium text-dispatch-ink dark:text-white"
            >
              {t("passengers_label")}
            </span>
            <div
              role="group"
              aria-labelledby="taxi-passengers-label"
              className="flex items-center gap-3"
            >
              <button
                type="button"
                aria-label={t("passengers_decrease")}
                disabled={passengers <= 1}
                onClick={() =>
                  onPassengersChange(
                    clampPassengers(passengers - 1, maxPassengers),
                  )
                }
                className="flex h-10 w-10 items-center justify-center rounded-full border border-dispatch-line text-dispatch-ink hover:bg-dispatch-map focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-color disabled:opacity-40 dark:border-gray-700 dark:text-white dark:hover:bg-gray-800"
              >
                <FiMinus aria-hidden />
              </button>
              <output
                aria-live="polite"
                className="w-6 text-center text-lg font-bold text-dispatch-ink dark:text-white"
              >
                {passengers}
              </output>
              <button
                type="button"
                aria-label={t("passengers_increase")}
                disabled={passengers >= maxPassengers}
                onClick={() =>
                  onPassengersChange(
                    clampPassengers(passengers + 1, maxPassengers),
                  )
                }
                className="flex h-10 w-10 items-center justify-center rounded-full border border-dispatch-line text-dispatch-ink hover:bg-dispatch-map focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-color disabled:opacity-40 dark:border-gray-700 dark:text-white dark:hover:bg-gray-800"
              >
                <FiPlus aria-hidden />
              </button>
            </div>
          </div>

          <fieldset className={`${cardClass} flex flex-col gap-3`}>
            <legend className="px-1 text-sm font-semibold text-dispatch-ink dark:text-white">
              {t("vehicle_preferences")}
            </legend>
            <label className="text-sm text-dispatch-ink dark:text-white">
              {t("vehicle_size")}
              <select
                className={`${inputClass} mt-1`}
                value={vehicleTypeId}
                onChange={(event) => onVehicleTypeChange(event.target.value)}
              >
                <option value="">{t("vehicle_any")}</option>
                {vehicleData?.taxiVehicleTypes.map((type) => (
                  <option value={type.id} key={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </label>
            {vehicleError && (
              <p role="alert" className="text-sm text-red-600">
                {t("vehicle_load_error")}
              </p>
            )}
            <label className="flex items-center gap-2 text-sm text-dispatch-ink dark:text-white">
              <input
                type="checkbox"
                checked={wheelchairAccessible}
                onChange={(event) => onWheelchairChange(event.target.checked)}
              />
              {t("vehicle_wheelchair")}
            </label>
            <label className="text-sm text-dispatch-ink dark:text-white">
              {t("ride_mode")}
              <select
                className={`${inputClass} mt-1`}
                value={rideMode}
                onChange={(event) =>
                  onRideModeChange(
                    event.target.value === "PRIVATE" ? "PRIVATE" : "SHARED",
                  )
                }
              >
                <option value="SHARED">{t("ride_shared")}</option>
                <option value="PRIVATE">{t("ride_private")}</option>
              </select>
            </label>
            <p className={`text-xs ${mutedTextClass}`}>
              {t("alternative_hint")}
            </p>
            {taxisError ? (
              <p role="status" className={`text-xs ${mutedTextClass}`}>
                {t("nearby_error")}
              </p>
            ) : taxisLoaded ? (
              <p role="status" className={`text-xs ${mutedTextClass}`}>
                {t("matching_taxis", { count: taxis.length })}
              </p>
            ) : null}
          </fieldset>

          <div className={cardClass} aria-live="polite">
            <h2 className="text-sm font-semibold text-dispatch-ink dark:text-white">
              {t("quote_title")}
            </h2>
            {!dropoff && (
              <p className={`mt-1 text-sm ${mutedTextClass}`}>
                {t("quote_choose_destination")}
              </p>
            )}
            {dropoff && isQuoting && !display && (
              <p className={`mt-1 text-sm ${mutedTextClass}`}>
                {t("quote_loading")}
              </p>
            )}
            {quoteError && (
              <p
                role="alert"
                className="mt-1 text-sm text-red-600 dark:text-red-300"
              >
                {errorText(quoteError.code, quoteError.message) ||
                  t("quote_error_generic")}
              </p>
            )}
            {display && !quoteError && (
              <div className="mt-2 flex flex-col gap-2">
                {display.route && (
                  <p className="text-sm font-medium text-dispatch-ink dark:text-white">
                    {display.route}
                  </p>
                )}
                <dl className="grid grid-cols-2 gap-y-1 text-sm">
                  <dt className={mutedTextClass}>{t("quote_per_passenger")}</dt>
                  <dd className="text-right font-semibold text-dispatch-ink dark:text-white">
                    {display.perPassenger}
                  </dd>
                  <dt className={mutedTextClass}>
                    {t("quote_total", { count: display.passengers })}
                  </dt>
                  <dd className="text-right text-lg font-bold text-dispatch-ink dark:text-white">
                    {display.total}
                  </dd>
                </dl>
                {display.distance && (
                  <p className={`text-xs ${mutedTextClass}`}>
                    {t("quote_distance", { distance: display.distance })}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {display.noCommission && (
                    <span className="rounded-full bg-primary-light px-2.5 py-1 text-xs font-semibold text-primary-dark">
                      {t("no_extra_commission")}
                    </span>
                  )}
                </div>
                {display.isEstimated && (
                  <p
                    role="note"
                    className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
                  >
                    {t("quote_estimated")}
                  </p>
                )}
              </div>
            )}
          </div>

          <fieldset className={cardClass}>
            <legend className="px-1 text-sm font-semibold text-dispatch-ink dark:text-white">
              {t("payment_label")}
            </legend>
            <div className="mt-1 flex flex-col gap-2">
              <label className="flex items-start gap-3 text-sm text-dispatch-ink dark:text-white">
                <input
                  type="radio"
                  name="taxi-payment"
                  value="CASH"
                  checked
                  readOnly
                  className="mt-1 accent-primary-color"
                />
                <span>
                  <span className="font-medium">{t("payment_cash")}</span>
                  <span className={`block text-xs ${mutedTextClass}`}>
                    {t("payment_cash_hint")}
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-3 text-sm opacity-60">
                <input
                  type="radio"
                  name="taxi-payment"
                  value="ONLINE"
                  disabled
                  className="mt-1"
                />
                <span className="text-dispatch-ink dark:text-white">
                  <span className="font-medium">{t("payment_online")}</span>
                  <span className={`block text-xs ${mutedTextClass}`}>
                    {t("payment_soon")}
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <div>
            <label
              htmlFor="taxi-notes"
              className="mb-1 block text-sm font-medium text-dispatch-ink dark:text-white"
            >
              {t("notes_label")}
            </label>
            <textarea
              id="taxi-notes"
              rows={2}
              maxLength={NOTES_MAX_LENGTH}
              value={notes}
              placeholder={t("notes_placeholder")}
              onChange={(event) => setNotes(event.target.value)}
              className={inputClass}
            />
          </div>

          {submitError && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
            >
              {submitError}
            </p>
          )}

          <CustomButton
            type="button"
            label={isSubmitting ? t("requesting") : t("request_taxi")}
            loading={isSubmitting}
            disabled={
              !dropoff ||
              !quote ||
              Boolean(quoteError) ||
              isQuoting ||
              isSubmitting
            }
            onClick={() => void handleSubmit()}
            className={primaryButtonClass}
          />
        </div>
      </div>
    </section>
  );
}
