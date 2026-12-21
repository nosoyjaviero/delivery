"use client";

import { useTranslations } from "next-intl";
import { FiMapPin, FiNavigation } from "react-icons/fi";
import CustomButton from "@/lib/ui/useable-components/button";
import type { TaxiGeolocationStatus } from "@/lib/hooks/taxi/useTaxiGeolocation";
import {
  useTaxiConfiguration,
  useTaxiNearby,
} from "@/lib/hooks/taxi/useTaxiData";
import { formatColones, type TaxiLatLng } from "@/lib/utils/taxi";
import TaxiMap from "./TaxiMap";
import { primaryButtonClass } from "./styles";

interface TaxiMapStepProps {
  center: TaxiLatLng;
  user: TaxiLatLng | null;
  locationStatus: TaxiGeolocationStatus;
  onRetryLocation: () => void;
  onRequest: () => void;
  onHistory?: () => void;
}

const LOCATION_MESSAGE_KEYS: Partial<Record<TaxiGeolocationStatus, string>> = {
  denied: "location_denied",
  insecure: "location_insecure",
  unavailable: "location_unavailable",
};

export default function TaxiMapStep({
  center,
  user,
  locationStatus,
  onRetryLocation,
  onRequest,
  onHistory,
}: TaxiMapStepProps) {
  const t = useTranslations("Taxi");
  const configuration = useTaxiConfiguration();
  const { taxis, hasLoaded, hasError } = useTaxiNearby(center, true, {
    passengers: 1,
    vehicleTypeId: "",
    wheelchairAccessible: false,
    rideMode: "SHARED",
  });
  const locationMessageKey = LOCATION_MESSAGE_KEYS[locationStatus];

  return (
    <section
      aria-labelledby="taxi-map-title"
      className="relative h-[calc(100dvh-72px)] min-h-[560px] w-full"
    >
      <TaxiMap center={center} user={user} taxis={taxis} />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-3 sm:bottom-auto sm:left-6 sm:right-auto sm:top-6 sm:w-[390px] sm:p-0">
        <div className="pointer-events-auto flex flex-col gap-3 rounded-2xl border border-dispatch-line bg-dispatch-surface p-4 shadow-dispatch-float dark:border-gray-700 dark:bg-gray-900">
          <div>
            <h1
              id="taxi-map-title"
              className="text-xl font-bold text-dispatch-ink dark:text-white"
            >
              {t("title")}
            </h1>
            <p className="mt-1 text-sm text-dispatch-muted dark:text-gray-400">
              {t("subtitle")}
            </p>
          </div>

          <div aria-live="polite" className="flex flex-col gap-1">
            {hasLoaded && taxis.length > 0 && (
              <p className="flex items-center gap-2 text-sm font-semibold text-dispatch-ink dark:text-white">
                <span aria-hidden>🚕</span>
                {t("free_nearby", { count: taxis.length })}
              </p>
            )}
            {hasLoaded && taxis.length === 0 && (
              <div className="rounded-xl bg-dispatch-map p-3 dark:bg-gray-800">
                <p className="text-sm font-semibold text-dispatch-ink dark:text-white">
                  {t("none_available")}
                </p>
                <p className="mt-0.5 text-xs text-dispatch-muted dark:text-gray-400">
                  {t("none_available_hint")}
                </p>
              </div>
            )}
            {hasError && (
              <p
                role="alert"
                className="text-xs text-red-600 dark:text-red-300"
              >
                {t("nearby_error")}
              </p>
            )}
          </div>

          {configuration && (
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-dispatch-muted dark:text-gray-400">
              <span>
                {t("price_hint", {
                  price: formatColones(
                    configuration.baseFare,
                    configuration.currency,
                  ),
                  km: configuration.baseRadiusKm,
                })}
              </span>
              <span className="rounded-full bg-primary-light px-2 py-0.5 font-semibold text-primary-dark">
                {t("no_extra_commission")}
              </span>
            </p>
          )}

          {locationStatus === "locating" && (
            <p className="flex items-center gap-2 text-xs text-dispatch-muted dark:text-gray-400">
              <FiNavigation aria-hidden className="h-3.5 w-3.5 animate-pulse" />
              {t("location_locating")}
            </p>
          )}
          {locationMessageKey && (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <p className="flex gap-2">
                <FiMapPin aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{t(locationMessageKey)}</span>
              </p>
              {locationStatus !== "insecure" && (
                <button
                  type="button"
                  onClick={onRetryLocation}
                  className="mt-2 font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-color"
                >
                  {t("use_my_location")}
                </button>
              )}
            </div>
          )}

          <CustomButton
            type="button"
            label={t("request_nearest")}
            onClick={onRequest}
            className={primaryButtonClass}
          />
          {onHistory && (
            <button type="button" onClick={onHistory} className="text-sm font-semibold underline">
              {t("history_title")}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
