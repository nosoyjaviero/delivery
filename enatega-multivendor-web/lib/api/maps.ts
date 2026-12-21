import type { AppMode } from "@/lib/mode";

interface IReverseGeocodeResponse {
  success: boolean;
  error: { code: string; message: string } | null;
  data: {
    status: string;
    errorMessage: string | null;
    formattedAddress: string | null;
    city: string | null;
  } | null;
}

export interface IMapSearchResult {
  label: string;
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

export async function searchPlaces(
  query: string,
  signal?: AbortSignal,
): Promise<IMapSearchResult[]> {
  const baseUrl = getMapsApiBaseUrl();
  if (!baseUrl) throw new Error("Maps API is not configured.");

  const response = await fetch(
    `${baseUrl}/api/maps/search?q=${encodeURIComponent(query)}`,
    { signal },
  );
  const payload = (await response.json()) as {
    results?: IMapSearchResult[];
    error?: string;
  };
  if (!response.ok) throw new Error(payload.error || "Place search failed.");
  return payload.results ?? [];
}

export async function reverseGeocode({
  mode,
  latitude,
  longitude,
  language = "en",
}: {
  mode: AppMode;
  latitude: number;
  longitude: number;
  language?: string;
}) {
  const params = new URLSearchParams({
    mode,
    latitude: String(latitude),
    longitude: String(longitude),
    language,
  });
  const response = await fetch(`/api/maps/reverse-geocode?${params}`, {
    signal: AbortSignal.timeout(10000),
  });
  const payload = (await response.json()) as IReverseGeocodeResponse;

  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(payload.error?.message || "Unable to fetch address.");
  }

  return payload.data;
}
