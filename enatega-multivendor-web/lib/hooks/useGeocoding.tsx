import { useCallback } from "react";
import { useLocale } from "next-intl";
import { reverseGeocode } from "../api/maps";
import { useAppMode } from "@/lib/mode";

interface GeocodingResult {
  formattedAddress: string;
  city: string | null;
}

const useGeocoding = () => {
  const { mode } = useAppMode();
  const locale = useLocale();

  const getAddress = useCallback(
    async (latitude: number, longitude: number): Promise<GeocodingResult> => {
      const data = await reverseGeocode({
        mode,
        latitude,
        longitude,
        language: locale,
      });

      if (data.status !== "OK" || !data.formattedAddress) {
        throw new Error(data.errorMessage || "No address found for these coordinates.");
      }

      return {
        formattedAddress: data.formattedAddress,
        city: data.city,
      };
    },
    [locale, mode],
  );

  return { getAddress };
};

export default useGeocoding;
