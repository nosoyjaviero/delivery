"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTheme } from "@/lib/providers/ThemeProvider";
import { configureMapLibreWorker } from "@/lib/utils/configureMapLibreWorker";

const LIGHT_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";

interface MapLibreLocationPickerProps {
  center: { lat: number; lng: number };
  height?: string;
  interactive?: boolean;
  emitInitialLocation?: boolean;
  onLocationChange?: (location: { lat: number; lng: number }) => void;
}

export default function MapLibreLocationPicker({
  center,
  height = "35vh",
  interactive = true,
  emitInitialLocation = true,
  onLocationChange,
}: MapLibreLocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const centerRef = useRef(center);
  const callbackRef = useRef(onLocationChange);
  const emitInitialRef = useRef(emitInitialLocation);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const { theme } = useTheme();
  centerRef.current = center;
  callbackRef.current = onLocationChange;

  useEffect(() => {
    if (!containerRef.current) return undefined;
    configureMapLibreWorker();
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: theme === "dark" ? DARK_STYLE : LIGHT_STYLE,
      center: [centerRef.current.lng, centerRef.current.lat],
      zoom: 14,
      attributionControl: false,
      dragPan: interactive,
      scrollZoom: interactive,
    });
    const markerElement = document.createElement("div");
    Object.assign(markerElement.style, {
      width: "26px",
      height: "26px",
      borderRadius: "50% 50% 50% 0",
      background: "#f4511e",
      border: "3px solid #fff",
      boxShadow: "0 2px 8px rgba(0,0,0,.35)",
      transform: "rotate(-45deg)",
      cursor: interactive ? "grab" : "default",
    });
    const marker = new maplibregl.Marker({
      element: markerElement,
      anchor: "bottom",
      draggable: interactive,
    })
      .setLngLat([centerRef.current.lng, centerRef.current.lat])
      .addTo(map);
    mapRef.current = map;
    markerRef.current = marker;

    marker.on("dragend", () => {
      const position = marker.getLngLat();
      callbackRef.current?.({ lat: position.lat, lng: position.lng });
    });
    map.on("click", (event) => {
      if (!interactive) return;
      const location = { lat: event.lngLat.lat, lng: event.lngLat.lng };
      marker.setLngLat([location.lng, location.lat]);
      callbackRef.current?.(location);
    });
    map.on("load", () => {
      setMapReady(true);
      const initialCenter = centerRef.current;
      if (
        interactive &&
        emitInitialRef.current &&
        Number.isFinite(initialCenter.lat) &&
        Number.isFinite(initialCenter.lng) &&
        (initialCenter.lat !== 0 || initialCenter.lng !== 0)
      ) {
        callbackRef.current?.(initialCenter);
      }
    });
    map.on("error", () => setMapError(true));
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: "© OpenStreetMap contributors · © OpenMapTiles",
      }),
      "bottom-right",
    );

    return () => {
      marker.remove();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      setMapReady(false);
    };
  }, [interactive, theme]);

  useEffect(() => {
    markerRef.current?.setLngLat([center.lng, center.lat]);
    mapRef.current?.setCenter([center.lng, center.lat]);
  }, [center.lat, center.lng]);

  return (
    <div className="relative w-full overflow-hidden rounded-xl" style={{ height }}>
      <div ref={containerRef} className="h-full w-full" />
      {!mapReady && !mapError && (
        <div className="absolute inset-0 animate-pulse bg-gray-100 dark:bg-gray-800" />
      )}
      {mapError && (
        <div className="absolute bottom-10 left-3 right-3 rounded bg-white/90 p-2 text-center text-xs text-red-800">
          The map could not be loaded. Check your internet connection.
        </div>
      )}
    </div>
  );
}
