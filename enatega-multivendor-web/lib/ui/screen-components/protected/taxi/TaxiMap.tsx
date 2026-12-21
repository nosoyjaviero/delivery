"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTranslations } from "next-intl";
import { useTheme } from "@/lib/providers/ThemeProvider";
import { configureMapLibreWorker } from "@/lib/utils/configureMapLibreWorker";
import type { TaxiLatLng, TaxiNearbyDriver } from "@/lib/utils/taxi";

const LIGHT_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";
const MAPS_API_BASE_URL = (
  process.env.NEXT_PUBLIC_MAPS_API_URL ??
  process.env.NEXT_PUBLIC_SERVER_URL ??
  ""
)
  .replace(/\/graphql\/?$/, "")
  .replace(/\/+$/, "");
const ROUTE_SOURCE_ID = "taxi-customer-route";
const ROUTE_LAYER_ID = "taxi-customer-route-line";

interface TaxiMapProps {
  center: TaxiLatLng;
  navigation?: { origin: TaxiLatLng; destination: TaxiLatLng } | null;
  user?: TaxiLatLng | null;
  taxis?: TaxiNearbyDriver[];
  pickup?: TaxiLatLng | null;
  dropoff?: TaxiLatLng | null;
  driver?: TaxiLatLng | null;
  fitPoints?: TaxiLatLng[];
  readOnly?: boolean;
  onMapClick?: (point: TaxiLatLng) => void;
  onPickupChange?: (point: TaxiLatLng) => void;
  onDropoffChange?: (point: TaxiLatLng) => void;
}

const toLngLat = (point: TaxiLatLng): [number, number] => [
  point.lng,
  point.lat,
];

const styleElement = (
  element: HTMLElement,
  styles: Partial<CSSStyleDeclaration>,
) => Object.assign(element.style, styles);

const createUserElement = () => {
  const element = document.createElement("div");
  element.setAttribute("aria-hidden", "true");
  styleElement(element, {
    width: "18px",
    height: "18px",
    borderRadius: "50%",
    background: "#2563eb",
    border: "3px solid #fff",
    boxShadow: "0 0 0 6px rgba(37,99,235,.25)",
  });
  return element;
};

const createPinElement = (color: string, label: string, text: string) => {
  const element = document.createElement("div");
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", label);
  styleElement(element, { width: "30px", height: "30px", cursor: "grab" });
  // MapLibre owns the marker element's transform, so the pin shape is a child.
  const pin = document.createElement("div");
  styleElement(pin, {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "30px",
    height: "30px",
    boxSizing: "border-box",
    borderRadius: "50% 50% 50% 0",
    background: color,
    border: "3px solid #fff",
    boxShadow: "0 2px 8px rgba(0,0,0,.35)",
    transform: "rotate(-45deg)",
  });
  const inner = document.createElement("span");
  inner.textContent = text;
  styleElement(inner, {
    transform: "rotate(45deg)",
    color: "#fff",
    fontSize: "12px",
    fontWeight: "700",
  });
  pin.appendChild(inner);
  element.appendChild(pin);
  return element;
};

const createTaxiElement = (label: string, badge?: number) => {
  const element = document.createElement("button");
  element.type = "button";
  element.setAttribute("aria-label", label);
  styleElement(element, {
    position: "relative",
    width: "38px",
    height: "38px",
    borderRadius: "50%",
    border: "3px solid #fff",
    background: "#facc15",
    boxShadow: "0 2px 8px rgba(0,0,0,.35)",
    fontSize: "18px",
    lineHeight: "1",
    cursor: "pointer",
    padding: "0",
  });
  element.textContent = "🚕";
  if (badge !== undefined) {
    const badgeElement = document.createElement("span");
    badgeElement.textContent = String(badge);
    styleElement(badgeElement, {
      position: "absolute",
      right: "-6px",
      top: "-6px",
      minWidth: "18px",
      height: "18px",
      borderRadius: "9px",
      background: "#16a34a",
      color: "#fff",
      fontSize: "11px",
      fontWeight: "700",
      lineHeight: "18px",
    });
    element.appendChild(badgeElement);
  }
  return element;
};

export default function TaxiMap({
  center,
  navigation = null,
  user = null,
  taxis = [],
  pickup = null,
  dropoff = null,
  driver = null,
  fitPoints,
  readOnly = false,
  onMapClick,
  onPickupChange,
  onDropoffChange,
}: TaxiMapProps) {
  const t = useTranslations("Taxi");
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const pickupMarkerRef = useRef<maplibregl.Marker | null>(null);
  const dropoffMarkerRef = useRef<maplibregl.Marker | null>(null);
  const driverMarkerRef = useRef<maplibregl.Marker | null>(null);
  const taxiMarkersRef = useRef(new Map<string, maplibregl.Marker>());
  const centerRef = useRef(center);
  const themeRef = useRef(theme);
  const appliedThemeRef = useRef(theme);
  const clickRef = useRef(onMapClick);
  const pickupChangeRef = useRef(onPickupChange);
  const dropoffChangeRef = useRef(onDropoffChange);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [routeError, setRouteError] = useState(false);

  centerRef.current = center;
  themeRef.current = theme;
  clickRef.current = onMapClick;
  pickupChangeRef.current = onPickupChange;
  dropoffChangeRef.current = onDropoffChange;

  useEffect(() => {
    if (!containerRef.current) return undefined;
    configureMapLibreWorker();

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: themeRef.current === "dark" ? DARK_STYLE : LIGHT_STYLE,
      center: toLngLat(centerRef.current),
      zoom: 14,
      attributionControl: false,
    });
    mapRef.current = map;
    setMapInstance(map);
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "top-right",
    );
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: "© OpenStreetMap contributors · © OpenMapTiles",
      }),
      "bottom-right",
    );
    map.on("load", () => setIsLoaded(true));
    map.on("error", () => setHasError(true));
    map.on("click", (event) => {
      const target = event.originalEvent.target as HTMLElement | null;
      if (target?.closest(".maplibregl-marker")) return;
      clickRef.current?.({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    });

    const taxiMarkers = taxiMarkersRef.current;
    return () => {
      taxiMarkers.forEach((marker) => marker.remove());
      taxiMarkers.clear();
      [
        userMarkerRef,
        pickupMarkerRef,
        dropoffMarkerRef,
        driverMarkerRef,
      ].forEach((ref) => {
        ref.current?.remove();
        ref.current = null;
      });
      map.remove();
      mapRef.current = null;
      setMapInstance(null);
    };
  }, []);

  useEffect(() => {
    if (!mapInstance || appliedThemeRef.current === theme) return;
    appliedThemeRef.current = theme;
    setIsLoaded(false);
    mapInstance.setStyle(theme === "dark" ? DARK_STYLE : LIGHT_STYLE);
    mapInstance.once("style.load", () => setIsLoaded(true));
  }, [mapInstance, theme]);

  useEffect(() => {
    if (!mapInstance || !isLoaded) return undefined;
    const clearRoute = () => {
      if (mapInstance.getLayer(ROUTE_LAYER_ID)) {
        mapInstance.removeLayer(ROUTE_LAYER_ID);
      }
      if (mapInstance.getSource(ROUTE_SOURCE_ID)) {
        mapInstance.removeSource(ROUTE_SOURCE_ID);
      }
    };
    if (!navigation) {
      clearRoute();
      setRouteError(false);
      return undefined;
    }
    if (!MAPS_API_BASE_URL) {
      clearRoute();
      setRouteError(true);
      return undefined;
    }

    const controller = new AbortController();
    const query = new URLSearchParams({
      startLat: String(navigation.origin.lat),
      startLon: String(navigation.origin.lng),
      endLat: String(navigation.destination.lat),
      endLon: String(navigation.destination.lng),
      vehicleType: "car",
    });
    fetch(`${MAPS_API_BASE_URL}/api/maps/route?${query}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || "No se pudo calcular la ruta.");
        }
        return payload;
      })
      .then((payload) => {
        const coordinates = payload?.coordinates;
        if (
          !Array.isArray(coordinates) ||
          coordinates.length < 2 ||
          !coordinates.every(
            (point) =>
              Array.isArray(point) &&
              point.length >= 2 &&
              Number.isFinite(point[0]) &&
              Number.isFinite(point[1]),
          )
        ) {
          throw new Error("El servicio devolvió una ruta inválida.");
        }
        const data = {
          type: "Feature" as const,
          properties: {},
          geometry: { type: "LineString" as const, coordinates },
        };
        const source = mapInstance.getSource(ROUTE_SOURCE_ID) as
          maplibregl.GeoJSONSource | undefined;
        if (source) {
          source.setData(data);
        } else {
          mapInstance.addSource(ROUTE_SOURCE_ID, { type: "geojson", data });
          mapInstance.addLayer({
            id: ROUTE_LAYER_ID,
            type: "line",
            source: ROUTE_SOURCE_ID,
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": "#2563eb",
              "line-width": 6,
              "line-opacity": 0.9,
            },
          });
        }
        const bounds = new maplibregl.LngLatBounds();
        coordinates.forEach(([longitude, latitude]) =>
          bounds.extend([longitude, latitude]),
        );
        mapInstance.fitBounds(bounds, {
          padding: 70,
          maxZoom: 15,
          duration: 500,
        });
        setRouteError(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        clearRoute();
        console.error("Could not load taxi route:", error);
        setRouteError(true);
      });

    return () => controller.abort();
  }, [
    isLoaded,
    mapInstance,
    navigation?.destination.lat,
    navigation?.destination.lng,
    navigation?.origin.lat,
    navigation?.origin.lng,
  ]);

  useEffect(() => {
    mapInstance?.easeTo({ center: [center.lng, center.lat] });
  }, [mapInstance, center.lat, center.lng]);

  useEffect(() => {
    if (!mapInstance) return;
    if (!user) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }
    if (!userMarkerRef.current) {
      userMarkerRef.current = new maplibregl.Marker({
        element: createUserElement(),
      })
        .setLngLat(toLngLat(user))
        .addTo(mapInstance);
    } else {
      userMarkerRef.current.setLngLat(toLngLat(user));
    }
  }, [mapInstance, user?.lat, user?.lng]);

  useEffect(() => {
    if (!mapInstance) return;
    const markers = taxiMarkersRef.current;
    const currentIds = new Set(taxis.map((taxi) => taxi.id));

    markers.forEach((marker, id) => {
      if (!currentIds.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    });

    taxis.forEach((taxi) => {
      const popupText = `${taxi.vehicleDescription || t("taxi_label")} · ${t("seats_free", { count: taxi.seatsFree })}`;
      const existing = markers.get(taxi.id);
      if (existing) {
        existing.setLngLat([taxi.longitude, taxi.latitude]);
        existing.getPopup()?.setText(popupText);
        existing.getElement().setAttribute("aria-label", popupText);
        const badge = existing.getElement().querySelector("span");
        if (badge) badge.textContent = String(taxi.seatsFree);
        return;
      }
      const element = createTaxiElement(popupText, taxi.seatsFree);
      const marker = new maplibregl.Marker({ element })
        .setLngLat([taxi.longitude, taxi.latitude])
        .setPopup(
          new maplibregl.Popup({ offset: 24, closeButton: false }).setText(
            popupText,
          ),
        )
        .addTo(mapInstance);
      markers.set(taxi.id, marker);
    });
  }, [mapInstance, taxis, t]);

  useEffect(() => {
    if (!mapInstance) return;
    if (!pickup) {
      pickupMarkerRef.current?.remove();
      pickupMarkerRef.current = null;
      return;
    }
    if (!pickupMarkerRef.current) {
      const marker = new maplibregl.Marker({
        element: createPinElement("#16a34a", t("pickup_label"), "A"),
        anchor: "bottom",
        draggable: !readOnly,
      })
        .setLngLat(toLngLat(pickup))
        .addTo(mapInstance);
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLngLat();
        pickupChangeRef.current?.({ lat, lng });
      });
      pickupMarkerRef.current = marker;
    } else {
      pickupMarkerRef.current.setLngLat(toLngLat(pickup));
    }
  }, [mapInstance, pickup?.lat, pickup?.lng, readOnly, t]);

  useEffect(() => {
    if (!mapInstance) return;
    if (!dropoff) {
      dropoffMarkerRef.current?.remove();
      dropoffMarkerRef.current = null;
      return;
    }
    if (!dropoffMarkerRef.current) {
      const marker = new maplibregl.Marker({
        element: createPinElement("#dc2626", t("dropoff_label"), "B"),
        anchor: "bottom",
        draggable: !readOnly,
      })
        .setLngLat(toLngLat(dropoff))
        .addTo(mapInstance);
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLngLat();
        dropoffChangeRef.current?.({ lat, lng });
      });
      dropoffMarkerRef.current = marker;
    } else {
      dropoffMarkerRef.current.setLngLat(toLngLat(dropoff));
    }
  }, [mapInstance, dropoff?.lat, dropoff?.lng, readOnly, t]);

  useEffect(() => {
    if (!mapInstance) return;
    if (!driver) {
      driverMarkerRef.current?.remove();
      driverMarkerRef.current = null;
      return;
    }
    if (!driverMarkerRef.current) {
      driverMarkerRef.current = new maplibregl.Marker({
        element: createTaxiElement(t("your_taxi")),
      })
        .setLngLat(toLngLat(driver))
        .addTo(mapInstance);
    } else {
      driverMarkerRef.current.setLngLat(toLngLat(driver));
    }
  }, [mapInstance, driver?.lat, driver?.lng, t]);

  const fitKey = fitPoints
    ?.map((point) => `${point.lat},${point.lng}`)
    .join("|");
  useEffect(() => {
    if (!mapInstance || !fitPoints || fitPoints.length === 0) return;
    if (fitPoints.length === 1) {
      mapInstance.easeTo({ center: toLngLat(fitPoints[0]) });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    fitPoints.forEach((point) => bounds.extend(toLngLat(point)));
    mapInstance.fitBounds(bounds, { padding: 70, maxZoom: 16, duration: 600 });
  }, [mapInstance, fitKey]);

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full"
        role="application"
        aria-label={t("map_label")}
      />
      {!isLoaded && !hasError && (
        <div className="absolute inset-0 animate-pulse bg-gray-100 dark:bg-gray-800" />
      )}
      {hasError && (
        <p
          role="alert"
          className="absolute left-3 right-3 top-3 z-10 rounded-lg bg-white/95 p-3 text-center text-sm text-red-700 shadow"
        >
          {t("map_error")}
        </p>
      )}
      {routeError && (
        <p
          role="alert"
          className="absolute bottom-3 left-3 right-3 z-10 rounded-lg bg-white/95 p-3 text-center text-sm text-amber-800 shadow"
        >
          {t("route_error")}
        </p>
      )}
    </div>
  );
}
