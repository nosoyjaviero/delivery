"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useRouter } from "next/navigation";
import { useTheme } from "@/lib/providers/ThemeProvider";
import { configureMapLibreWorker } from "@/lib/utils/configureMapLibreWorker";
import Loader from "./Loader";
import DisplayError from "./DisplayError";
import "./map.css";

interface MapItem {
  _id: string;
  name: string;
  slug: string;
  shopType?: string;
  location?: { coordinates?: [number, number] };
  image?: string;
}

interface MapProps {
  data: MapItem[];
  center: { lat: number; lng: number } | null;
}

const LIGHT_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";
const DEFAULT_CENTER = { lat: 33.6844, lng: 73.0479 };

const Map = ({ data, center }: MapProps) => {
  const router = useRouter();
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const dataRef = useRef(data);
  const centerRef = useRef(center);
  const themeRef = useRef(theme);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [mapError, setMapError] = useState(false);

  dataRef.current = data;
  centerRef.current = center;
  themeRef.current = theme;

  useEffect(() => {
    if (!containerRef.current) return;

    configureMapLibreWorker();
    const firstItem = dataRef.current.find(
      (item) => item.location?.coordinates?.length === 2,
    );
    const [longitude, latitude] = firstItem?.location?.coordinates ?? [
      DEFAULT_CENTER.lng,
      DEFAULT_CENTER.lat,
    ];
    const initialCenter = centerRef.current ?? {
      lat: Number(latitude),
      lng: Number(longitude),
    };

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: themeRef.current === "dark" ? DARK_STYLE : LIGHT_STYLE,
      center: [initialCenter.lng, initialCenter.lat],
      zoom: 12,
      attributionControl: false,
    });
    mapRef.current = map;
    setMapInstance(map);
    map.addControl(new maplibregl.NavigationControl({ showZoom: false }), "top-right");
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: "© OpenStreetMap contributors · © OpenMapTiles",
      }),
      "bottom-right",
    );
    map.on("load", () => setIsLoaded(true));
    map.on("error", (event) => {
      console.error("Unable to load the OpenStreetMap view.", event.error);
      setMapError(true);
    });

    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setMapInstance(null);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapInstance) return;

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = data.flatMap((item) => {
      const coordinates = item.location?.coordinates;
      if (
        !coordinates ||
        coordinates.length !== 2 ||
        !coordinates.every((value) => Number.isFinite(Number(value)))
      ) {
        console.warn(`Invalid coordinates for map item: ${item.name}`);
        return [];
      }

      const markerElement = document.createElement("button");
      markerElement.type = "button";
      markerElement.setAttribute("aria-label", item.name);
      markerElement.title = item.name;
      Object.assign(markerElement.style, {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        border: "0",
        background: "transparent",
        cursor: "pointer",
      });

      if (item.image) {
        const image = document.createElement("img");
        image.src = item.image;
        image.alt = "";
        Object.assign(image.style, {
          width: "50px",
          height: "50px",
          border: "2px solid white",
          borderRadius: "50%",
          objectFit: "cover",
          boxShadow: "0 1px 5px rgba(0,0,0,.35)",
        });
        markerElement.appendChild(image);
      } else {
        const pin = document.createElement("span");
        Object.assign(pin.style, {
          width: "24px",
          height: "24px",
          borderRadius: "50% 50% 50% 0",
          background: "#f4511e",
          border: "3px solid white",
          boxShadow: "0 2px 8px rgba(0,0,0,.35)",
          transform: "rotate(-45deg)",
        });
        markerElement.appendChild(pin);
      }

      const label = document.createElement("span");
      label.className = "map-view-marker-label";
      label.textContent = item.name;
      markerElement.appendChild(label);

      markerElement.addEventListener("click", () => {
        const type = item.shopType === "restaurant" ? "restaurant" : "store";
        router.push(`/${type}/${item.slug}/${item._id}`);
      });

      return [
        new maplibregl.Marker({ element: markerElement, anchor: "bottom" })
          .setLngLat([Number(coordinates[0]), Number(coordinates[1])])
          .addTo(map),
      ];
    });
  }, [data, mapInstance, router]);

  useEffect(() => {
    if (center) {
      mapRef.current?.easeTo({ center: [center.lng, center.lat] });
    }
  }, [center]);

  useEffect(() => {
    mapInstance?.setStyle(theme === "dark" ? DARK_STYLE : LIGHT_STYLE);
  }, [mapInstance, theme]);

  return (
    <div className="relative h-screen w-full">
      <div ref={containerRef} className="h-full w-full" />
      {!isLoaded && !mapError && (
        <div className="absolute inset-0 bg-white/70">
          <Loader message="Loading map" />
        </div>
      )}
      {mapError && (
        <div className="absolute left-3 right-3 top-3 z-10">
          <DisplayError message="No se pudo cargar el mapa. Revisa tu conexión a internet." />
        </div>
      )}
    </div>
  );
};

export default Map;
