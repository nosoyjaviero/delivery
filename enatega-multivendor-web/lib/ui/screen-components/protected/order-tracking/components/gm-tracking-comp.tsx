"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type {
  IOrderEta,
  IRiderTrackingLocation,
} from "@/lib/utils/interfaces/orders.interface";
import {
  decodePolyline,
  trimPolylineToRider,
} from "@/lib/utils/methods/order-eta";
import { useTheme } from "@/lib/providers/ThemeProvider";
import { configureMapLibreWorker } from "@/lib/utils/configureMapLibreWorker";

interface MapTrackingProps {
  destination: { lat: number; lng: number };
  destinationLabel?: string | null;
  origin?: { lat: number; lng: number } | null;
  routeRoadNames?: string[];
  routeCoordinates?: { lat: number; lng: number }[] | null;
  height?: string;
  eta?: IOrderEta | null;
  riderLocation?: IRiderTrackingLocation | null;
  requireBackendRoute?: boolean;
}

const LIGHT_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";
const EMPTY_ROAD_NAMES: string[] = [];
const MAPS_API_BASE_URL = (
  process.env.NEXT_PUBLIC_MAPS_API_URL ??
  process.env.NEXT_PUBLIC_SERVER_URL ??
  ""
)
  .replace(/\/graphql\/?$/, "")
  .replace(/\/+$/, "");

function MapTrackingComponent({
  destination,
  destinationLabel,
  origin,
  routeRoadNames = EMPTY_ROAD_NAMES,
  routeCoordinates,
  height = "400px",
  eta,
  riderLocation,
  requireBackendRoute = false,
}: MapTrackingProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [fetchedRoadNames, setFetchedRoadNames] = useState<string[]>([]);
  const { theme } = useTheme();

  const riderCoordinate = useMemo(() => {
    if (!riderLocation) return null;
    const lat = Number(riderLocation.latitude);
    const lng = Number(riderLocation.longitude);
    return Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180 &&
      !(lat === 0 && lng === 0)
      ? { lat, lng }
      : null;
  }, [riderLocation]);
  const validOrigin = useMemo(() => {
    if (!origin) return null;
    return Number.isFinite(origin.lat) &&
      Number.isFinite(origin.lng) &&
      Math.abs(origin.lat) <= 90 &&
      Math.abs(origin.lng) <= 180 &&
      !(origin.lat === 0 && origin.lng === 0)
      ? origin
      : null;
  }, [origin]);
  const validDestination = useMemo(() => {
    return (
      Number.isFinite(destination.lat) &&
      Number.isFinite(destination.lng) &&
      Math.abs(destination.lat) <= 90 &&
      Math.abs(destination.lng) <= 180 &&
      !(destination.lat === 0 && destination.lng === 0)
    );
  }, [destination]);
  const routeOrigin = useMemo(() => {
    const etaOrigin = eta?.origin
      ? { lat: eta.origin.latitude, lng: eta.origin.longitude }
      : null;
    return (
      riderCoordinate ??
      validOrigin ??
      (etaOrigin &&
      Number.isFinite(etaOrigin.lat) &&
      Number.isFinite(etaOrigin.lng) &&
      Math.abs(etaOrigin.lat) <= 90 &&
      Math.abs(etaOrigin.lng) <= 180 &&
      !(etaOrigin.lat === 0 && etaOrigin.lng === 0)
        ? etaOrigin
        : null)
    );
  }, [eta?.origin, riderCoordinate, validOrigin]);

  useEffect(() => {
    if (
      routeRoadNames.length > 0 ||
      !MAPS_API_BASE_URL ||
      !validDestination ||
      !routeOrigin
    ) {
      setFetchedRoadNames((existing) => (existing.length > 0 ? [] : existing));
      return undefined;
    }

    const controller = new AbortController();
    const query = new URLSearchParams({
      startLat: String(routeOrigin.lat),
      startLon: String(routeOrigin.lng),
      endLat: String(destination.lat),
      endLon: String(destination.lng),
      vehicleType: "motorbike",
    });
    fetch(`${MAPS_API_BASE_URL}/api/maps/route?${query}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || "Route service request failed.");
        }
        return payload;
      })
      .then((payload) => {
        setFetchedRoadNames(
          Array.isArray(payload?.roadNames)
            ? payload.roadNames.filter(
                (name: unknown): name is string =>
                  typeof name === "string" && name.trim().length > 0,
              )
            : [],
        );
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error("Could not load route road names:", error);
          setFetchedRoadNames([]);
        }
      });

    return () => controller.abort();
  }, [destination, routeOrigin, routeRoadNames, validDestination]);
  const displayedRoadNames = routeRoadNames.length
    ? routeRoadNames
    : fetchedRoadNames;

  const route = useMemo(() => {
    if (!validDestination) return [];
    if (routeCoordinates) return routeCoordinates;
    const decoded = decodePolyline(eta?.encodedPolyline);
    const trimmed = trimPolylineToRider(decoded, riderLocation);
    if (trimmed.length > 1) return trimmed;
    if (requireBackendRoute) return [];
    if (riderCoordinate) return [riderCoordinate, destination];
    return validOrigin ? [validOrigin, destination] : [];
  }, [
    destination,
    eta?.encodedPolyline,
    validDestination,
    validOrigin,
    routeCoordinates,
    requireBackendRoute,
    riderCoordinate,
    riderLocation,
  ]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current || !validDestination) {
      return undefined;
    }
    configureMapLibreWorker();
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: theme === "dark" ? DARK_STYLE : LIGHT_STYLE,
      center: [destination.lng, destination.lat],
      zoom: 13,
      attributionControl: false,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: "© OpenStreetMap contributors · © OpenMapTiles",
      }),
      "bottom-right",
    );
    map.on("load", () => setMapReady(true));
    map.on("error", () => setMapError(true));

    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [theme, validDestination]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];

    const locations = [
      {
        point: destination,
        label: destinationLabel || "Delivery location",
        color: "#f4511e",
      },
      ...(validOrigin
        ? [{ point: validOrigin, label: "Store", color: "#2563eb" }]
        : []),
      ...(riderCoordinate
        ? [{ point: riderCoordinate, label: "Rider", color: "#16a34a" }]
        : []),
    ];
    locations.forEach(({ point, label, color }) => {
      const element = document.createElement("div");
      element.title = label;
      Object.assign(element.style, {
        width: "28px",
        height: "28px",
        borderRadius: "50% 50% 50% 0",
        background: color,
        border: "3px solid #fff",
        boxShadow: "0 2px 8px rgba(0,0,0,.35)",
        transform: "rotate(-45deg)",
      });
      markersRef.current.push(
        new maplibregl.Marker({ element, anchor: "bottom" })
          .setLngLat([point.lng, point.lat])
          .addTo(map),
      );
    });

    if (route.length > 1) {
      const sourceData = {
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "LineString" as const,
          coordinates: route.map((point) => [point.lng, point.lat]),
        },
      };
      if (map.getSource("delivery-route")) {
        (map.getSource("delivery-route") as maplibregl.GeoJSONSource).setData(
          sourceData,
        );
      } else {
        map.addSource("delivery-route", { type: "geojson", data: sourceData });
        map.addLayer({
          id: "delivery-route-line",
          type: "line",
          source: "delivery-route",
          paint: {
            "line-color": "#5AC12F",
            "line-opacity": 0.9,
            "line-width": 5,
          },
        });
      }
    } else {
      if (map.getLayer("delivery-route-line")) {
        map.removeLayer("delivery-route-line");
      }
      if (map.getSource("delivery-route")) {
        map.removeSource("delivery-route");
      }
    }

    const bounds = new maplibregl.LngLatBounds();
    route.forEach((point) => bounds.extend([point.lng, point.lat]));
    if (!route.length) {
      bounds.extend([destination.lng, destination.lat]);
      if (validOrigin) bounds.extend([validOrigin.lng, validOrigin.lat]);
      if (riderCoordinate) {
        bounds.extend([riderCoordinate.lng, riderCoordinate.lat]);
      }
    }
    map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 500 });
  }, [
    destination,
    destinationLabel,
    mapReady,
    validDestination,
    validOrigin,
    riderCoordinate,
    route,
  ]);

  if (!validDestination) {
    return (
      <div
        className="flex items-center justify-center rounded-b-2xl bg-gray-100 px-6 text-center dark:bg-gray-900"
        style={{ height }}
      >
        <p className="text-sm text-gray-600 dark:text-gray-300">
          The customer location is unavailable for this order.
        </p>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-b-2xl">
      <div ref={containerRef} className="w-full" style={{ height }} />
      {destinationLabel ? (
        <div className="absolute left-3 right-14 top-3 rounded-lg bg-white/95 p-3 text-xs text-gray-800 shadow dark:bg-gray-900/95 dark:text-gray-100">
          <p className="font-semibold">Dirección del cliente</p>
          <p className="mt-1 line-clamp-2">{destinationLabel}</p>
          {displayedRoadNames.length ? (
            <p className="mt-1 line-clamp-2 text-gray-600 dark:text-gray-300">
              Vías: {displayedRoadNames.join(" · ")}
            </p>
          ) : null}
        </div>
      ) : null}
      {!mapReady && (
        <div
          className="absolute inset-0 flex items-center justify-center bg-gray-100/80 dark:bg-gray-900/80"
          aria-live="polite"
        >
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-primary-color" />
        </div>
      )}
      {mapError && (
        <div className="absolute bottom-12 left-3 right-3 rounded bg-white/90 p-2 text-center text-xs text-red-800">
          The map could not be loaded. Check your internet connection.
        </div>
      )}
    </div>
  );
}

export default MapTrackingComponent;
