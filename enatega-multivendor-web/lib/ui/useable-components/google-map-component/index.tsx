"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import styles from "./google-map-component.module.css";
import { IGoogleMapComponentProps } from "@/lib/utils/interfaces";
import { useTheme } from "@/lib/providers/ThemeProvider";
import { configureMapLibreWorker } from "@/lib/utils/configureMapLibreWorker";

const LIGHT_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";

const circleFeature = (
  center: { lat: number; lng: number },
  radius: number,
) => {
  const earthRadius = 6371008.8;
  const angularDistance = radius / earthRadius;
  const latitude = (center.lat * Math.PI) / 180;
  const longitude = (center.lng * Math.PI) / 180;
  const coordinates: [number, number][] = [];

  for (let bearing = 0; bearing <= 360; bearing += 10) {
    const bearingRadians = (bearing * Math.PI) / 180;
    const pointLatitude = Math.asin(
      Math.sin(latitude) * Math.cos(angularDistance) +
        Math.cos(latitude) * Math.sin(angularDistance) * Math.cos(bearingRadians),
    );
    const pointLongitude =
      longitude +
      Math.atan2(
        Math.sin(bearingRadians) *
          Math.sin(angularDistance) *
          Math.cos(latitude),
        Math.cos(angularDistance) - Math.sin(latitude) * Math.sin(pointLatitude),
      );
    coordinates.push([
      (pointLongitude * 180) / Math.PI,
      (pointLatitude * 180) / Math.PI,
    ]);
  }

  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "Polygon" as const,
      coordinates: [coordinates],
    },
  };
};

const GoogleMapComponent = ({
  center,
  circleRadius = 300,
  visible,
}: IGoogleMapComponentProps) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const { theme } = useTheme();
  const centerRef = useRef(center);
  const radiusRef = useRef(circleRadius);
  const themeRef = useRef(theme);
  centerRef.current = center;
  radiusRef.current = circleRadius;
  themeRef.current = theme;
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const [zoom, setZoom] = useState(15);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    if (!visible || !mapContainerRef.current || mapRef.current) return;

    configureMapLibreWorker();
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: themeRef.current === "dark" ? DARK_STYLE : LIGHT_STYLE,
      center: [centerRef.current.lng, centerRef.current.lat],
      zoom,
      attributionControl: false,
    });
    mapRef.current = map;
    setMapInstance(map);
    map.addControl(
      new maplibregl.NavigationControl({ showZoom: false }),
      "top-right",
    );
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: "© OpenStreetMap contributors · © OpenMapTiles",
      }),
      "bottom-right",
    );

    const markerElement = document.createElement("div");
    Object.assign(markerElement.style, {
      width: "24px",
      height: "24px",
      borderRadius: "50% 50% 50% 0",
      background: "#f4511e",
      border: "3px solid #fff",
      boxShadow: "0 2px 8px rgba(0,0,0,.35)",
      transform: "rotate(-45deg)",
    });
    markerRef.current = new maplibregl.Marker({
      element: markerElement,
      anchor: "bottom",
    })
      .setLngLat([centerRef.current.lng, centerRef.current.lat])
      .addTo(map);

    const addCircle = () => {
      const feature = circleFeature(centerRef.current, radiusRef.current);
      if (map.getSource("delivery-radius")) {
        (map.getSource("delivery-radius") as maplibregl.GeoJSONSource).setData(
          feature,
        );
        return;
      }
      map.addSource("delivery-radius", { type: "geojson", data: feature });
      map.addLayer({
        id: "delivery-radius-fill",
        type: "fill",
        source: "delivery-radius",
        paint: {
          "fill-color": "#f4511e",
          "fill-opacity": 0.1,
          "fill-outline-color": "#333",
        },
      });
    };

    map.on("load", addCircle);
    map.on("style.load", addCircle);
    map.on("zoomend", () => setZoom(map.getZoom()));
    map.on("error", () => setMapError(true));

    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapInstance(null);
    };
  }, [visible]);

  useEffect(() => {
    if (!mapInstance) return;
    markerRef.current?.setLngLat([center.lng, center.lat]);
    const source = mapInstance.getSource(
      "delivery-radius",
    ) as maplibregl.GeoJSONSource | undefined;
    source?.setData(circleFeature(center, circleRadius));
    mapInstance.setCenter([center.lng, center.lat]);
  }, [mapInstance, center.lat, center.lng, circleRadius]);

  useEffect(() => {
    if (mapInstance) {
      mapInstance.setStyle(theme === "dark" ? DARK_STYLE : LIGHT_STYLE);
    }
  }, [mapInstance, theme]);

  const handleZoomIn = useCallback(() => {
    if (mapInstance) {
      const nextZoom = Math.min(mapInstance.getZoom() + 1, 20);
      mapInstance.setZoom(nextZoom);
      setZoom(nextZoom);
    }
  }, [mapInstance]);

  const handleZoomOut = useCallback(() => {
    if (mapInstance) {
      const nextZoom = Math.max(mapInstance.getZoom() - 1, 1);
      mapInstance.setZoom(nextZoom);
      setZoom(nextZoom);
    }
  }, [mapInstance]);

  if (!visible) return null;

  return (
    <div className="map-container" style={{ position: "relative" }}>
      <div
        ref={mapContainerRef}
        style={{ width: "100%", height: 360, borderRadius: 8 }}
      />
      {mapError && (
        <div className="absolute bottom-12 left-3 right-3 rounded bg-white/90 p-2 text-center text-xs text-red-800">
          No se pudo cargar el mapa. Verifica tu conexión a internet.
        </div>
      )}
      <div className={styles.zoomControls}>
        <button
          className={styles.zoomButton}
          onClick={handleZoomIn}
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          className={styles.zoomButton}
          onClick={handleZoomOut}
          aria-label="Zoom out"
        >
          −
        </button>
      </div>
    </div>
  );
};

export default GoogleMapComponent;
