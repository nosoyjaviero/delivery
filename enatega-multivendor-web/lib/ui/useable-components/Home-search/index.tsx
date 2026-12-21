import React, { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";

// Hook
import useDebounce from "@/lib/hooks/useDebounce";
import { useUserAddress } from "@/lib/context/address/address.context";
import { USER_CURRENT_LOCATION_LS_KEY } from "@/lib/utils/constants";
import { onUseLocalStorage } from "@/lib/utils/methods/local-storage";
import { useTranslations } from "next-intl";
import { FiMapPin } from "react-icons/fi";

interface MapSearchResult {
  label: string;
  latitude: number;
  longitude: number;
}

const MAPS_API_BASE_URL = (
  process.env.NEXT_PUBLIC_MAPS_API_URL ??
  process.env.NEXT_PUBLIC_SERVER_URL ??
  ""
)
  .replace(/\/graphql\/?$/, "")
  .replace(/\/+$/, "");

const CitySearch: React.FC = () => {
  // Ref
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null); // Added containerRef

  // Hook
  const router = useRouter();
  const { setUserAddress } = useUserAddress();

  // States
  const [cityName, setCityName] = useState<string>("");
  const [suggestions, setSuggestions] = useState<MapSearchResult[]>([]);
  const [searchError, setSearchError] = useState("");
  const debouncedCityName = useDebounce(cityName, 500);

  // Handlers
  const handleSelect = (place: MapSearchResult) => {
    const coordinates: [number, number] = [place.longitude, place.latitude];
    const location = {
      coordinates,
    };
    onUseLocalStorage(
      "save",
      USER_CURRENT_LOCATION_LS_KEY,
      JSON.stringify({
        label: t("Address"),
        location,
        _id: "",
        deliveryAddress: place.label,
      }),
    );

    setUserAddress({
      _id: "",
      label: t("Address"),
      location,
      deliveryAddress: place.label,
      details: place.label,
    });

    router.push("/discovery");
    setCityName("");
    setSuggestions([]);
  };

  const t = useTranslations();

  // USe Effects
  useEffect(() => {
    if (debouncedCityName.length < 3) {
      setSuggestions([]);
      setSearchError("");
      return;
    }
    if (!MAPS_API_BASE_URL) {
      setSuggestions([]);
      setSearchError("Map search is not configured for this app.");
      return;
    }

    const controller = new AbortController();
    const searchPlaces = async () => {
      try {
        setSearchError("");
        const response = await fetch(
          `${MAPS_API_BASE_URL}/api/maps/search?q=${encodeURIComponent(debouncedCityName)}`,
          { signal: controller.signal },
        );
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || "Place search failed.");
        }
        setSuggestions(payload.results ?? []);
      } catch (error) {
        if (controller.signal.aborted) return;
        setSuggestions([]);
        setSearchError(
          error instanceof Error ? error.message : "Place search failed.",
        );
      }
    };

    void searchPlaces();
    return () => controller.abort();
  }, [debouncedCityName]);

  // Added effect for outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setSuggestions([]);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="flex min-h-14 items-center gap-3 rounded-xl border border-dispatch-line bg-dispatch-surface px-4 transition-colors focus-within:border-primary-color focus-within:ring-2 focus-within:ring-primary-focus">
        <FiMapPin aria-hidden className="h-5 w-5 shrink-0 text-dispatch-ink" />
        <input
          ref={inputRef}
          type="text"
          placeholder={t("searchCity")}
          value={cityName}
          onChange={(e) => setCityName(e.target.value)}
          className="min-w-0 flex-1 border-0 bg-transparent py-3 text-sm text-dispatch-ink outline-none placeholder:text-dispatch-muted focus:ring-0"
        />
      </div>
      {(suggestions.length > 0 || searchError) && (
        <ul className="absolute inset-x-0 top-[calc(100%+8px)] z-30 max-h-72 overflow-y-auto rounded-xl border border-dispatch-line bg-dispatch-surface p-2 shadow-dispatch-overlay">
          {searchError && (
            <li className="px-3 py-2 text-sm text-red-600" role="status">
              {searchError}
            </li>
          )}
          {suggestions.map((suggestion) => (
            <li
              key={`${suggestion.latitude}:${suggestion.longitude}`}
              className="border-b border-dispatch-line last:border-b-0"
            >
              <button
                type="button"
                onClick={() => handleSelect(suggestion)}
                className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm text-dispatch-ink transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-color"
              >
                <FiMapPin
                  aria-hidden
                  className="h-4 w-4 shrink-0 text-primary-dark"
                />
                <span>{suggestion.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default CitySearch;
