"use client";

import { useEffect, useRef, useState } from "react";
import {
  haversineKm,
  measureTaxiSpeedKmh,
  type TaxiLocationSample,
  type TaxiTrip,
} from "@/lib/utils/taxi";

interface Motion {
  speedKmh: number;
  timestamp: number;
}

export function useTaxiMotion(trip: TaxiTrip | null) {
  const previous = useRef<{ tripId: string; sample: TaxiLocationSample } | null>(null);
  const [motion, setMotion] = useState<(Motion & { tripId: string }) | null>(null);
  const tripId = trip?.id;
  const latitude = trip?.driver?.latitude;
  const longitude = trip?.driver?.longitude;
  const updatedAt = trip?.driver?.locationUpdatedAt;

  useEffect(() => {
    if (!tripId || latitude == null || longitude == null || !updatedAt) return;
    const timestamp = Date.parse(updatedAt);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(timestamp)) return;
    const sample = { position: { lat: latitude, lng: longitude }, timestamp };
    const last = previous.current;
    if (!last || last.tripId !== tripId) {
      previous.current = { tripId, sample };
      setMotion(null);
      return;
    }
    if (timestamp <= last.sample.timestamp) return;
    const elapsed = timestamp - last.sample.timestamp;
    if (elapsed < 8_000) return;
    const speedKmh = measureTaxiSpeedKmh(last.sample, sample);
    if (speedKmh !== null) {
      setMotion({ tripId, speedKmh, timestamp });
      previous.current = { tripId, sample };
    } else if (elapsed >= 30_000 || haversineKm(last.sample.position, sample.position) >= 0.02) {
      previous.current = { tripId, sample };
      setMotion(null);
    }
  }, [tripId, latitude, longitude, updatedAt]);

  return motion?.tripId === tripId ? motion : null;
}
