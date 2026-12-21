"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TaxiLatLng } from "@/lib/utils/taxi";

export type TaxiGeolocationStatus =
  "locating" | "granted" | "denied" | "unavailable" | "insecure";

export default function useTaxiGeolocation() {
  const [position, setPosition] = useState<TaxiLatLng | null>(null);
  const [status, setStatus] = useState<TaxiGeolocationStatus>("locating");
  const isMounted = useRef(true);

  const locate = useCallback(() => {
    if (typeof window === "undefined") return;
    if (!window.isSecureContext) {
      setStatus("insecure");
      return;
    }
    if (!navigator.geolocation) {
      setStatus("unavailable");
      return;
    }
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!isMounted.current) return;
        setPosition({ lat: coords.latitude, lng: coords.longitude });
        setStatus("granted");
      },
      (error) => {
        if (!isMounted.current) return;
        setStatus(
          error.code === error.PERMISSION_DENIED ? "denied" : "unavailable",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }, []);

  useEffect(() => {
    isMounted.current = true;
    locate();
    return () => {
      isMounted.current = false;
    };
  }, [locate]);

  return { position, status, locate };
}
