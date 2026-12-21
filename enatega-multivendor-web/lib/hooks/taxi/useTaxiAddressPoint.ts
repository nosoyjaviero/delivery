"use client";

import { useCallback, useEffect, useState } from "react";
import useGeocoding from "@/lib/hooks/useGeocoding";
import type { TaxiLatLng } from "@/lib/utils/taxi";

export interface TaxiAddressPoint {
  point: TaxiLatLng;
  // null while unresolved, "" when reverse geocoding failed
  label: string | null;
}

export default function useTaxiAddressPoint(initial: TaxiLatLng | null = null) {
  const { getAddress } = useGeocoding();
  const [value, setValue] = useState<TaxiAddressPoint | null>(
    initial ? { point: initial, label: null } : null,
  );

  const set = useCallback(
    (point: TaxiLatLng | null, label: string | null = null) =>
      setValue(point ? { point, label } : null),
    [],
  );

  useEffect(() => {
    if (!value || value.label !== null) return undefined;
    const { point } = value;
    let cancelled = false;

    const timer = setTimeout(async () => {
      let label = "";
      try {
        label = (await getAddress(point.lat, point.lng)).formattedAddress;
      } catch {
        label = "";
      }
      if (cancelled) return;
      setValue((current) =>
        current && current.point === point ? { point, label } : current,
      );
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, getAddress]);

  return [value, set] as const;
}
