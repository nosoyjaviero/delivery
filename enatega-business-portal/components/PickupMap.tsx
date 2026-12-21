"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export type PickupPoint = { latitude: number; longitude: number };

export default function PickupMap({
  point,
  onChange,
}: {
  point: PickupPoint | null;
  onChange: (point: PickupPoint) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const initialPoint = useRef(point);
  const [error, setError] = useState(false);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!container.current) return;
    maplibregl.setWorkerUrl(new URL("/api/maplibre-worker", window.location.origin).href);
    const initial = initialPoint.current;
    const map = new maplibregl.Map({
      container: container.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: initial ? [initial.longitude, initial.latitude] : [-84.0907, 9.9281],
      zoom: initial ? 16 : 10,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.on("load", () => setError(false));
    map.on("error", () => setError(true));
    map.on("click", (event) => {
      onChangeRef.current({ latitude: event.lngLat.lat, longitude: event.lngLat.lng });
    });
    return () => {
      marker.current?.remove();
      marker.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!point) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      marker.current = new maplibregl.Marker()
        .setLngLat([point.longitude, point.latitude])
        .addTo(map);
    } else {
      marker.current.setLngLat([point.longitude, point.latitude]);
    }
    map.flyTo({ center: [point.longitude, point.latitude], zoom: Math.max(map.getZoom(), 15) });
  }, [point?.latitude, point?.longitude]);

  return (
    <div>
      <div ref={container} style={{ height: 320, width: "100%", borderRadius: 12 }} aria-label="Mapa para seleccionar la ubicación de recogida" />
      {error && <p className="error" role="status">No se pudo cargar el mapa. Comprueba tu conexión o introduce las coordenadas manualmente.</p>}
    </div>
  );
}
