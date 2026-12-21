"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { AvailableRider, DispatchPickupLocation } from "@/lib/api";

const vehicleIcons: Record<string, string> = {
  bicycle: "🚲",
  motorbike: "🏍️",
  car: "🚗",
};

function markerElement(className: string, label: string, icon?: string) {
  const element = document.createElement("div");
  element.className = className;
  element.setAttribute("aria-label", label);
  element.setAttribute("title", label);
  if (icon) element.textContent = icon;
  return element;
}

function riderPopup(rider: AvailableRider) {
  const content = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = rider.name;
  const details = document.createElement("p");
  details.textContent = `${rider.distanceKm.toFixed(1)} km · ~${Math.max(1, Math.round(rider.etaMinutes))} min`;
  content.append(name, details);
  return new maplibregl.Popup({ offset: 24 }).setDOMContent(content);
}

export default function AvailableRidersMap({
  riders,
  pickupLocation,
}: {
  riders: AvailableRider[];
  pickupLocation: DispatchPickupLocation;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pickupMarkerRef = useRef<maplibregl.Marker | null>(null);
  const riderMarkersRef = useRef(new Map<string, maplibregl.Marker>());
  const fittedRef = useRef(false);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    maplibregl.setWorkerUrl(
      new URL("/api/maplibre-worker", window.location.origin).href,
    );
    const map = new maplibregl.Map({
      container: container.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [pickupLocation.longitude, pickupLocation.latitude],
      zoom: 12,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.on("load", () => setMapError(false));
    map.on("error", () => setMapError(true));

    pickupMarkerRef.current = new maplibregl.Marker({
      element: markerElement("dispatch-map-pickup", "Punto de recogida", "Tienda"),
    })
      .setLngLat([pickupLocation.longitude, pickupLocation.latitude])
      .setPopup(
        new maplibregl.Popup({ offset: 22 }).setText("Punto de recogida"),
      )
      .addTo(map);

    return () => {
      riderMarkersRef.current.forEach((marker) => marker.remove());
      riderMarkersRef.current.clear();
      pickupMarkerRef.current?.remove();
      pickupMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [pickupLocation.latitude, pickupLocation.longitude]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentIds = new Set(riders.map((rider) => rider.id));
    riderMarkersRef.current.forEach((marker, id) => {
      if (!currentIds.has(id)) {
        marker.remove();
        riderMarkersRef.current.delete(id);
      }
    });

    for (const rider of riders) {
      let marker = riderMarkersRef.current.get(rider.id);
      if (!marker) {
        const element = markerElement(
          `dispatch-map-rider ${rider.vehicleType}`,
          rider.name,
          vehicleIcons[rider.vehicleType] ?? "•",
        );
        marker = new maplibregl.Marker({ element })
          .setLngLat([rider.longitude, rider.latitude])
          .setPopup(riderPopup(rider))
          .addTo(map);
        riderMarkersRef.current.set(rider.id, marker);
      } else {
        marker.setLngLat([rider.longitude, rider.latitude]);
      }
    }

    if (riders.length && !fittedRef.current) {
      const bounds = new maplibregl.LngLatBounds([
        pickupLocation.longitude,
        pickupLocation.latitude,
      ], [
        pickupLocation.longitude,
        pickupLocation.latitude,
      ]);
      riders.forEach((rider) => {
        bounds.extend([rider.longitude, rider.latitude]);
      });
      map.fitBounds(bounds, { padding: 64, maxZoom: 14, duration: 0 });
      fittedRef.current = true;
    }
  }, [pickupLocation.latitude, pickupLocation.longitude, riders]);

  return (
    <div className="dispatch-map-wrap">
      <div
        aria-label="Mapa de repartidores disponibles y punto de recogida"
        className="dispatch-map"
        ref={container}
      />
      {mapError && (
        <p className="riders-message error" role="status">
          No se pudo cargar el mapa. Comprueba tu conexión a Internet.
        </p>
      )}
      <div aria-label="Leyenda del mapa" className="dispatch-map-legend">
        <span><i className="pickup-legend-dot" /> Recogida</span>
        <span>🚲 Bicicleta</span>
        <span>🏍️ Moto</span>
        <span>🚗 Carro</span>
      </div>
    </div>
  );
}
