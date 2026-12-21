import { useEffect, useState } from "react";
import { IPlaceSelectedOption } from "@/lib/utils/interfaces";

export interface MapSearchPlace extends IPlaceSelectedOption {
  latitude: number;
  longitude: number;
}

const getMapsApiBaseUrl = () =>
  (
    process.env.NEXT_PUBLIC_MAPS_API_URL ??
    process.env.NEXT_PUBLIC_SERVER_URL ??
    ""
  )
    .replace(/\/graphql\/?$/, "")
    .replace(/\/+$/, "");

export default function useMapPlaceSearch(
  query: string,
  selectedPlace: MapSearchPlace | null,
) {
  const [options, setOptions] = useState<MapSearchPlace[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const searchText = query.trim();
    if (searchText.length < 3) {
      setOptions(selectedPlace ? [selectedPlace] : []);
      setError("");
      return;
    }

    const baseUrl = getMapsApiBaseUrl();
    if (!baseUrl) {
      setOptions([]);
      setError("Map search is not configured for this admin app.");
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await window.fetch(
          `${baseUrl}/api/maps/search?q=${encodeURIComponent(searchText)}`,
          { signal: controller.signal },
        );
        const payload = await response.json();
        if (!response.ok || !Array.isArray(payload?.results)) {
          throw new Error(payload?.error || "Place search failed.");
        }

        const results: MapSearchPlace[] = payload.results
          .filter(
            (place: { label?: unknown; latitude?: unknown; longitude?: unknown }) =>
              typeof place.label === "string" &&
              typeof place.latitude === "number" &&
              Number.isFinite(place.latitude) &&
              typeof place.longitude === "number" &&
              Number.isFinite(place.longitude),
          )
          .map(
            (place: {
              label: string;
              latitude: number;
              longitude: number;
            }) => ({
              place_id: `${place.latitude},${place.longitude}`,
              description: place.label,
              latitude: place.latitude,
              longitude: place.longitude,
              matched_substrings: [],
              structured_formatting: {
                main_text: place.label,
                main_text_matched_substrings: [],
                secondary_text: "",
              },
              terms: [],
              types: [],
              reference: `${place.latitude},${place.longitude}`,
            }),
          );
        setOptions(
          selectedPlace
            ? [
                selectedPlace,
                ...results.filter(
                  (place) => place.place_id !== selectedPlace.place_id,
                ),
              ]
            : results,
        );
        setError("");
      } catch (requestError) {
        if (controller.signal.aborted) return;
        console.error("Map place search failed:", requestError);
        setOptions([]);
        setError("Unable to search places. Check the map service.");
      }
    }, 350);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query, selectedPlace]);

  return { options, error };
}
