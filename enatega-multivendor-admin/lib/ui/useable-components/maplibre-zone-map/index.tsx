"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTheme } from "next-themes";

export interface ZoneMapPoint {
  lat: number;
  lng: number;
}

interface MapLibreZoneMapProps {
  center: ZoneMapPoint;
  zoom?: number;
  height?: string;
  path?: ZoneMapPoint[];
  linePath?: ZoneMapPoint[];
  zones?: ZoneMapPoint[][];
  marker?: ZoneMapPoint | null;
  zoneType?: string;
  radiusMeters?: number;
  editEnabled?: boolean;
  onMapClick?: (point: ZoneMapPoint) => void;
  onMarkerChange?: (point: ZoneMapPoint) => void;
  onMarkerClear?: () => void;
  onPathChange?: (path: ZoneMapPoint[]) => void;
  onLinePathChange?: (path: ZoneMapPoint[]) => void;
}

const LIGHT_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";

const makePolygonFeatureCollection = (paths: ZoneMapPoint[][]) => ({
  type: "FeatureCollection" as const,
  features: paths
    .filter((path) => path.length >= 3)
    .map((path) => ({
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "Polygon" as const,
        coordinates: [
          [...path, path[0]].map((point) => [point.lng, point.lat]),
        ],
      },
    })),
});

const getRadiusPath = (center: ZoneMapPoint, radiusMeters: number) => {
  const earthRadius = 6_371_008.8;
  const angularDistance = radiusMeters / earthRadius;
  const latitude = (center.lat * Math.PI) / 180;
  const longitude = (center.lng * Math.PI) / 180;
  const path: ZoneMapPoint[] = [];

  for (let bearing = 0; bearing <= 360; bearing += 6) {
    const angle = (bearing * Math.PI) / 180;
    const pointLatitude = Math.asin(
      Math.sin(latitude) * Math.cos(angularDistance) +
        Math.cos(latitude) * Math.sin(angularDistance) * Math.cos(angle),
    );
    const pointLongitude =
      longitude +
      Math.atan2(
        Math.sin(angle) * Math.sin(angularDistance) * Math.cos(latitude),
        Math.cos(angularDistance) - Math.sin(latitude) * Math.sin(pointLatitude),
      );
    path.push({
      lat: (pointLatitude * 180) / Math.PI,
      lng: (pointLongitude * 180) / Math.PI,
    });
  }
  return path;
};

const setPolygonLayer = (
  map: maplibregl.Map,
  sourceId: string,
  fillId: string,
  lineId: string,
  paths: ZoneMapPoint[][],
  fillColor: string,
  fillOpacity: number,
  lineColor: string,
) => {
  const data = makePolygonFeatureCollection(paths);
  const source = map.getSource(sourceId);
  if (source instanceof maplibregl.GeoJSONSource) {
    source.setData(data);
    return;
  }

  map.addSource(sourceId, { type: "geojson", data });
  map.addLayer({
    id: fillId,
    type: "fill",
    source: sourceId,
    paint: { "fill-color": fillColor, "fill-opacity": fillOpacity },
  });
  map.addLayer({
    id: lineId,
    type: "line",
    source: sourceId,
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": lineColor, "line-width": 2 },
  });
};

export default function MapLibreZoneMap({
  center,
  zoom = 14,
  height = "600px",
  path = [],
  linePath = [],
  zones = [],
  marker = null,
  zoneType = "polygon",
  radiusMeters = 0,
  editEnabled = true,
  onMapClick,
  onMarkerChange,
  onMarkerClear,
  onPathChange,
  onLinePathChange,
}: MapLibreZoneMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const vertexMarkersRef = useRef<maplibregl.Marker[]>([]);
  const stateRef = useRef({
    center,
    zoom,
    marker,
    onMapClick,
    onMarkerChange,
    onMarkerClear,
  });
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const { resolvedTheme } = useTheme();
  stateRef.current = {
    center,
    zoom,
    marker,
    onMapClick,
    onMarkerChange,
    onMarkerClear,
  };

  useEffect(() => {
    if (!containerRef.current) return undefined;
    maplibregl.setWorkerUrl(new URL("/api/maplibre-worker", window.location.origin).href);
    const initial = stateRef.current;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: resolvedTheme === "dark" ? DARK_STYLE : LIGHT_STYLE,
      center: [initial.center.lng, initial.center.lat],
      zoom: initial.zoom,
      attributionControl: false,
      dragPan: editEnabled,
      scrollZoom: editEnabled,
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

    map.on("load", () => {
      setMapError(false);
      setMapReady(true);
    });
    map.on("error", () => setMapError(true));
    map.on("click", (event) => {
      stateRef.current.onMapClick?.({
        lat: event.lngLat.lat,
        lng: event.lngLat.lng,
      });
    });

    return () => {
      vertexMarkersRef.current.forEach((pointMarker) => pointMarker.remove());
      vertexMarkersRef.current = [];
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [editEnabled, resolvedTheme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const zonePaths = zones.filter((zone) => zone.length >= 3);
    setPolygonLayer(
      map,
      "delivery-zones",
      "delivery-zones-fill",
      "delivery-zones-line",
      zonePaths,
      "#60a5fa",
      0.18,
      "#2563eb",
    );

    const visiblePath =
      zoneType === "radius" && radiusMeters > 0
        ? getRadiusPath(center, radiusMeters)
        : path;
    setPolygonLayer(
      map,
      "delivery-zone",
      "delivery-zone-fill",
      "delivery-zone-line",
      [visiblePath],
      "#1f2937",
      0.25,
      "#111827",
    );
    const lineData = {
      type: "FeatureCollection" as const,
      features: linePath.length < 2 ? [] : [{
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "LineString" as const,
          coordinates: linePath.map((point) => [point.lng, point.lat]),
        },
      }],
    };
    const lineSource = map.getSource("taxi-road-line");
    if (lineSource instanceof maplibregl.GeoJSONSource) {
      lineSource.setData(lineData);
    } else {
      map.addSource("taxi-road-line", { type: "geojson", data: lineData });
      map.addLayer({
        id: "taxi-road-line-layer",
        type: "line",
        source: "taxi-road-line",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#dc2626", "line-width": 4 },
      });
    }

    vertexMarkersRef.current.forEach((pointMarker) => pointMarker.remove());
    vertexMarkersRef.current = [];
    if (editEnabled && zoneType !== "radius" && onPathChange) {
      path.forEach((point, index) => {
        const element = document.createElement("div");
        Object.assign(element.style, {
          width: "12px",
          height: "12px",
          borderRadius: "50%",
          background: "#111827",
          border: "2px solid white",
          cursor: "move",
        });
        const pointMarker = new maplibregl.Marker({
          element,
          draggable: true,
        }).setLngLat([point.lng, point.lat]);
        pointMarker.on("dragend", () => {
          const position = pointMarker.getLngLat();
          const nextPath = [...path];
          nextPath[index] = { lat: position.lat, lng: position.lng };
          onPathChange(nextPath);
        });
        pointMarker.addTo(map);
        vertexMarkersRef.current.push(pointMarker);
      });
    }
    if (editEnabled && onLinePathChange) {
      linePath.forEach((point, index) => {
        const element = document.createElement("div");
        Object.assign(element.style, {
          width: "14px",
          height: "14px",
          borderRadius: "50%",
          background: index === 0 ? "#16a34a" : "#dc2626",
          border: "2px solid white",
          cursor: "move",
        });
        const pointMarker = new maplibregl.Marker({ element, draggable: true })
          .setLngLat([point.lng, point.lat]);
        pointMarker.on("dragend", () => {
          const position = pointMarker.getLngLat();
          const nextPath = [...linePath];
          nextPath[index] = { lat: position.lat, lng: position.lng };
          onLinePathChange(nextPath);
        });
        pointMarker.addTo(map);
        vertexMarkersRef.current.push(pointMarker);
      });
    }

    const activeMarker = marker ?? (zoneType === "radius" ? center : null);
    if (activeMarker) {
      if (!markerRef.current) {
        const element = document.createElement("div");
        element.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          stateRef.current.onMarkerClear?.();
        });
        Object.assign(element.style, {
          width: "28px",
          height: "28px",
          borderRadius: "50% 50% 50% 0",
          background: "#f4511e",
          border: "3px solid white",
          boxShadow: "0 2px 8px rgba(0,0,0,.35)",
          transform: "rotate(-45deg)",
          cursor: editEnabled ? "grab" : "default",
        });
        markerRef.current = new maplibregl.Marker({
          element,
          anchor: "bottom",
          draggable: editEnabled,
        }).addTo(map);
        markerRef.current.on("dragend", () => {
          const position = markerRef.current?.getLngLat();
          if (position) {
            stateRef.current.onMarkerChange?.({
              lat: position.lat,
              lng: position.lng,
            });
          }
        });
      }
      markerRef.current.setLngLat([activeMarker.lng, activeMarker.lat]);
    } else {
      markerRef.current?.remove();
      markerRef.current = null;
    }
  }, [
    center,
    editEnabled,
    mapReady,
    marker,
    linePath,
    onLinePathChange,
    onPathChange,
    path,
    radiusMeters,
    zoneType,
    zones,
  ]);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setCenter([center.lng, center.lat]);
    mapRef.current.setZoom(zoom);
  }, [center, zoom]);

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
